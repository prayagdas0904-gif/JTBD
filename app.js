const DB = 'jtbd-browser-db';
const STORE = 'jobs';
const DRAFT_STORE = 'drafts';
const READER_BASE = 'https://r.jina.ai/';
let db;
let jobs = [];
const $ = id => document.getElementById(id);
const statuses = ['To apply', 'Applied', 'Assessment', 'Interview', 'Offer', 'Rejected'];
const collapsedCompanies = new Set();
const statusPresentation = {
  'To apply': { label: 'Saved', className: 'saved' },
  'Assessment': { label: 'In Progress', className: 'in-progress' },
  'Applied': { label: 'Applied', className: 'applied' },
  'Interview': { label: 'Interview', className: 'interview' },
  'Offer': { label: 'Offer', className: 'offer' },
  'Rejected': { label: 'Rejected', className: 'rejected' }
};

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 2);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'id' });
      if (!request.result.objectStoreNames.contains(DRAFT_STORE)) request.result.createObjectStore(DRAFT_STORE, { keyPath: 'captureId' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function all() {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function put(value) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, 'readwrite').objectStore(STORE).put(value);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
function del(id) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, 'readwrite').objectStore(STORE).delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
function getDrafts() {
  return new Promise((resolve, reject) => {
    const request = db.transaction(DRAFT_STORE).objectStore(DRAFT_STORE).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function putDraft(value) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(DRAFT_STORE, 'readwrite').objectStore(DRAFT_STORE).put(value);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
function deleteDraft(id) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(DRAFT_STORE, 'readwrite').objectStore(DRAFT_STORE).delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
function toast(message) {
  $('toast').textContent = message;
  $('toast').classList.add('show');
  setTimeout(() => $('toast').classList.remove('show'), 2600);
}
function safeExternalUrl(value) {
  try { const parsed = new URL(value); return ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password ? parsed.href : ''; }
  catch { return ''; }
}
function esc(value = '') {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}
function date(value) {
  if (!value) return '—';
  const parsed = new Date(value + 'T00:00:00');
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' });
}
function tableDate(value) {
  if (!value) return '—';
  const parsed = new Date(value + 'T00:00:00');
  return Number.isNaN(parsed.getTime()) ? esc(value) : parsed.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
}
function statusInfo(value) { return statusPresentation[value] || { label: value || 'Saved', className: 'saved' }; }
function normaliseImportedStatus(value) {
  if (value === 'Saved') return 'To apply';
  if (value === 'In Progress') return 'Assessment';
  return statuses.includes(value) ? value : 'To apply';
}

function render() {
  const query = $('search').value.trim().toLowerCase();
  const status = $('statusFilter').value;
  const sort = $('sortBy').value;
  const list = jobs.filter(job => (!status || job.status === status) &&
    [job.company, job.role, job.location, job.jd, job.sourcePlatform].join(' ').toLowerCase().includes(query));

  const companyMap = new Map();
  list.forEach(job => {
    const company = job.company || 'Unknown company';
    if (!companyMap.has(company)) companyMap.set(company, []);
    companyMap.get(company).push(job);
  });
  const companyGroups = [...companyMap.entries()];
  companyGroups.forEach(([, records]) => records.sort((a, b) => {
    if (sort === 'deadline') return (a.deadline || '9999').localeCompare(b.deadline || '9999');
    if (sort === 'applied') return (b.appliedOn || '').localeCompare(a.appliedOn || '');
    return (b.updated || '').localeCompare(a.updated || '');
  }));
  companyGroups.sort((a, b) => sort === 'company'
    ? a[0].localeCompare(b[0])
    : sort === 'deadline'
      ? (a[1][0]?.deadline || '9999').localeCompare(b[1][0]?.deadline || '9999')
      : sort === 'applied'
        ? (b[1][0]?.appliedOn || '').localeCompare(a[1][0]?.appliedOn || '')
        : (b[1][0]?.updated || '').localeCompare(a[1][0]?.updated || ''));

  $('totalCount').textContent = jobs.length;
  $('inProgressCount').textContent = jobs.filter(job => ['Applied', 'Assessment'].includes(job.status)).length;
  $('interviewCount').textContent = jobs.filter(job => ['Interview', 'Offer'].includes(job.status)).length;
  $('empty').style.display = list.length ? 'none' : 'block';
  $('jobsBody').innerHTML = '';

  companyGroups.forEach(([companyKey, records]) => {
    const collapsed = collapsedCompanies.has(companyKey);
    const safeCompany = esc(companyKey);
    records.forEach((job, index) => {
      const row = document.createElement('tr');
      row.className = 'job-row';
      row.tabIndex = 0;
      row.setAttribute('aria-label', `View ${job.role || 'job'} at ${companyKey}`);
      if (collapsed && index > 0) row.hidden = true;
      const companyCell = index === 0
        ? `<td class="company-cell" rowspan="${collapsed ? 1 : records.length}"><button class="company-toggle" type="button" aria-expanded="${!collapsed}" aria-label="${collapsed ? 'Expand' : 'Collapse'} ${safeCompany}"><span class="company-chevron ${collapsed ? 'is-collapsed' : ''}" aria-hidden="true">⌄</span><strong>${safeCompany} <small>(${records.length})</small></strong></button></td>`
        : '';
      const statusView = statusInfo(job.status);
      row.innerHTML = `${companyCell}
        <td class="job-title-cell">${esc(job.role || 'Untitled role')}</td>
        <td><span class="location-cell"><svg class="location-pin" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.2"/></svg>${esc(job.location || '—')}</span></td>
        <td><span class="pill ${statusView.className}">${esc(statusView.label)}</span></td>
        <td class="date-cell">${tableDate(job.appliedOn)}</td>
        <td class="date-cell deadline">${tableDate(job.deadline)}</td>
        <td class="row-menu-cell"><div class="row-actions"><button class="menu-button" type="button" aria-label="More actions" aria-haspopup="true" aria-expanded="false">•••</button><div class="row-menu-popover" role="menu"><button type="button" role="menuitem" data-action="edit">Edit listing</button><button type="button" role="menuitem" class="delete-action" data-action="delete">Delete listing</button></div></div></td>`;

      row.addEventListener('click', event => {
        if (event.target.closest('.row-actions') || event.target.closest('.company-toggle')) return;
        openDetail(job);
      });
      row.addEventListener('keydown', event => {
        if ((event.key === 'Enter' || event.key === ' ') && !event.target.closest('.row-actions') && !event.target.closest('.company-toggle')) {
          event.preventDefault();
          openDetail(job);
        }
      });
      const companyToggle = row.querySelector('.company-toggle');
      if (companyToggle) companyToggle.addEventListener('click', event => {
        event.stopPropagation();
        if (collapsedCompanies.has(companyKey)) collapsedCompanies.delete(companyKey);
        else collapsedCompanies.add(companyKey);
        render();
      });

      const menuButton = row.querySelector('.menu-button');
      const menu = row.querySelector('.row-menu-popover');
      menuButton.addEventListener('click', event => {
        event.stopPropagation();
        document.querySelectorAll('.row-menu-popover.open').forEach(openMenu => {
          if (openMenu !== menu) {
            openMenu.classList.remove('open');
            openMenu.parentElement.querySelector('.menu-button')?.setAttribute('aria-expanded', 'false');
          }
        });
        const isOpen = menu.classList.toggle('open');
        menuButton.setAttribute('aria-expanded', String(isOpen));
        if (isOpen) {
          const rect = menuButton.getBoundingClientRect();
          const menuWidth = 155;
          const menuHeight = 88;
          menu.style.top = `${Math.min(rect.bottom + 5, window.innerHeight - menuHeight - 8)}px`;
          menu.style.left = `${Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8))}px`;
        }
      });
      menu.addEventListener('click', async event => {
        const action = event.target.closest('[data-action]')?.dataset.action;
        if (!action) return;
        event.stopPropagation();
        menu.classList.remove('open');
        menuButton.setAttribute('aria-expanded', 'false');
        if (action === 'edit') openForm(job);
        if (action === 'delete') {
          const confirmed = window.confirm(`Delete “${job.role || 'Untitled role'}” at ${companyKey}? This cannot be undone.`);
          if (!confirmed) return;
          await del(job.id);
          jobs = await all();
          render();
          toast('Listing deleted');
        }
      });
      $('jobsBody').append(row);
    });
  });
}
function openDetail(job) {
  $('detailInitial').textContent = (job.company || '?').charAt(0).toUpperCase();
  $('detailCompany').textContent = job.company || 'Unknown company';
  $('detailTitle').textContent = job.role || 'Untitled role';
  $('detailSubline').textContent = [job.location, statusInfo(job.status).label].filter(Boolean).join(' · ');
  $('detailMeta').innerHTML = `
    <div><span>LOCATION</span><strong>${esc(job.location || 'Not specified')}</strong></div>
    <div><span>APPLICATION DEADLINE</span><strong>${esc(date(job.deadline))}</strong></div>
    <div><span>STATUS</span><strong>${esc(statusInfo(job.status).label)}</strong></div>`;
  const applyUrl = safeExternalUrl(job.apply || '');
  const applicationLinkValue = applyUrl
    ? `<a class="detail-application-link" href="${esc(applyUrl)}" target="_blank" rel="noopener noreferrer">Open application page ↗</a>`
    : '<span class="detail-missing-value">Not provided</span>';
  const details = [
    ['Company', job.company || 'Not specified'],
    ['Role', job.role || 'Not specified'],
    ['Location', job.location || 'Not specified'],
    ['Applied on', date(job.appliedOn)],
    ['Last date to apply', date(job.deadline)],
    ['Application link', applicationLinkValue, true],
    ['Added on', date(job.created?.slice(0, 10))],
    ...(job.sourcePlatform ? [['Source platform', job.sourcePlatform]] : [])
  ];
  $('detailFields').innerHTML = details.map(([label, value, isHtml]) =>
    `<div class="detail-field${label === 'Application link' ? ' application-link-field' : ''}"><span>${esc(label)}</span><strong>${isHtml ? value : esc(value)}</strong></div>`
  ).join('');
  $('detailJdText').textContent = job.jd || 'No job description was saved for this listing.';
  $('detailCompanyText').textContent = job.description || 'No company description was saved for this listing.';
  $('detailEdit').onclick = () => { closeDetail(); openForm(job); };
  setDetailTab('overview');
  $('detailOverlay').classList.add('open');
  $('detailOverlay').setAttribute('aria-hidden', 'false');
  document.body.classList.add('overlay-open');
}
function closeDetail() {
  $('detailOverlay').classList.remove('open');
  $('detailOverlay').setAttribute('aria-hidden', 'true');
  document.body.classList.remove('overlay-open');
}
function setDetailTab(tab) {
  document.querySelectorAll('[data-detail-tab]').forEach(button => {
    const active = button.dataset.detailTab === tab;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('[data-detail-panel]').forEach(panel => {
    panel.classList.toggle('active', panel.dataset.detailPanel === tab);
  });
}

function openForm(job = {}, extracted = false) {
  $('jobForm').reset();
  $('jobId').value = job.id || '';
  $('fDraftId').value = job.draftId || '';
  $('modalTitle').textContent = job.id ? 'Edit job' : 'Add a job';
  $('fUrl').value = job.url || '';
  $('fSourcePlatform').value = job.sourcePlatform || '';
  $('fCompany').value = job.company || '';
  $('fRole').value = job.role || '';
  $('fLocation').value = job.location || '';
  $('fDeadline').value = job.deadline || '';
  $('fStatus').value = job.status || 'To apply';
  $('fAppliedOn').value = job.appliedOn || '';
  $('fApply').value = job.apply || job.url || '';
  $('fDescription').value = job.description || '';
  $('fJd').value = job.jd || '';
  $('extractNote').hidden = !extracted;
  if (extracted) {
    $('extractNote').textContent = job.captureMethod === 'extension'
      ? 'Captured by the JTBD browser extension from the current page. Review the company, role, description and application link before saving.'
      : job.jd
      ? 'Company name is taken from the URL domain. The JD is copied from the detected job-description or related role section. Review everything before saving.'
      : 'Company name is taken from the URL domain. No clear job-description heading was found, so the JD field is blank. Review the other details before saving.';
  }
  $('modal').classList.add('open');
}
// Optional one-record handoff from the JTBD browser extension.
// The extension only sends data after an explicit user click on the dashboard tab.
window.addEventListener('message', async event => {
  if (event.source !== window || event.origin !== window.location.origin) return;
  const message = event.data;
  if (!message || message.source !== 'JTBD_EXTENSION' || message.type !== 'IMPORT_CAPTURE' || !message.record) return;
  const record = message.record;
  const captureId = String(message.captureId || record.captureId || '');
  const clean = value => String(value || '').slice(0, 24000);
  const incoming = {
    url: safeExternalUrl(record.url) || '',
    apply: safeExternalUrl(record.apply) || safeExternalUrl(record.url) || '',
    company: clean(record.company).slice(0, 180),
    role: clean(record.role).slice(0, 240),
    location: clean(record.location).slice(0, 180),
    deadline: /^\d{4}-\d{2}-\d{2}$/.test(record.deadline || '') ? record.deadline : '',
    description: clean(record.description).slice(0, 5000),
    jd: clean(record.jd).slice(0, 22000),
    sourcePlatform: clean(record.sourcePlatform).slice(0, 100),
    status: 'To apply',
    captureMethod: 'extension'
  };
  const reply = (type, reason = '') => window.postMessage({ source: 'JTBD_DASHBOARD', type, captureId, reason }, window.location.origin);
  if (!incoming.url) {
    reply('CAPTURE_REJECTED', 'Missing or invalid job URL');
    return;
  }
  const existing = jobs.find(job => job.url && job.url === incoming.url);
  if (existing) {
    openForm({ ...existing, captureMethod: 'extension' }, true);
    toast('This job URL is already in your workspace. Opened the existing record.');
    reply('CAPTURE_RECEIVED');
    return;
  }
  try {
    const drafts = await getDrafts();
    if (drafts.length) {
      reply('CAPTURE_REJECTED', 'Save or close the pending JTBD capture before transferring another job.');
      return;
    }
    await putDraft({ ...incoming, captureId, draftId: captureId, queuedAt: new Date().toISOString() });
    openForm({ ...incoming, draftId: captureId }, true);
    toast('Job capture received. Review and save the details.');
    reply('CAPTURE_RECEIVED');
  } catch (error) {
    reply('CAPTURE_REJECTED', 'JTBD could not store this draft in IndexedDB.');
  }
});

function closeForm() {
  const hasExtensionDraft = Boolean($('fDraftId')?.value);
  $('modal').classList.remove('open');
  if (hasExtensionDraft) toast('Your extension capture is saved as a draft. Refresh JTBD to reopen it.');
}

// --- Job page extraction ---------------------------------------------------
// Jina Reader fetches public pages and turns them into readable text/Markdown.
// The field mapping below is local JavaScript; no account, login or API key is used.
function safeHttpUrl(value) {
  const parsed = new URL(value);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error('Please use a public http or https job link.');
  }
  return parsed.href;
}
function normaliseText(value) {
  return String(value || '')
    .replace(/\r/g, '')
    .replace(/[\u00a0\t]+/g, ' ')
    .replace(/[ ]{2,}/g, ' ')
    .trim();
}
function markdownToText(value) {
  return normaliseText(value
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1 ($2)')
    .replace(/^\s{0,3}#{1,6}\s*/gm, '')
    .replace(/[`*_~]/g, '')
    .replace(/^\s*[-*+]\s+/gm, '• '));
}
function firstHeading(markdown) {
  const match = markdown.match(/^\s{0,3}#\s+(.+)$/m);
  return match ? normaliseText(match[1]) : '';
}
function choosePageTitle(title, markdown) {
  const heading = firstHeading(markdown);
  if (heading && !/^(job details|job description|careers|open positions|job openings|opportunities)$/i.test(heading)) return heading;
  return title || heading;
}
function labelledValue(text, labels) {
  const label = labels.join('|');
  const pattern = new RegExp(`(?:^|\\n)\\s*(?:${label})\\s*[:：–-]\\s*([^\\n]{2,180})`, 'i');
  const match = text.match(pattern);
  return match ? normaliseText(match[1].replace(/\s+\(.*$/, '')) : '';
}
function extractDate(text) {
  const lines = text.split('\n');
  const deadlineLine = lines.find(line => /apply\s+(?:by|before)|application\s+deadline|last\s+date|closing\s+date|deadline|applications?\s+close/i.test(line));
  if (!deadlineLine) return '';
  const candidates = deadlineLine.match(/\b(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?[,]?\s+\d{4}|\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[,]?\s+\d{4})\b/i);
  if (!candidates) return '';
  const raw = candidates[0].replace(/(\d)(st|nd|rd|th)\b/i, '$1').replace(/,/g, '');
  let parsed;
  // Slash dates on Indian job listings are interpreted as DD/MM/YYYY.
  const slash = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (slash) {
    let year = Number(slash[3]);
    if (year < 100) year += 2000;
    parsed = new Date(year, Number(slash[2]) - 1, Number(slash[1]));
  } else {
    parsed = new Date(raw);
  }
  if (!parsed || Number.isNaN(parsed.getTime())) return '';
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
}
function extractSection(markdown, patterns, maxChars = 1100) {
  const lines = markdown.split('\n');
  const start = lines.findIndex(line => {
    const heading = line.replace(/^\s{0,3}#{1,6}\s*/, '').replace(/[*_`]/g, '').trim();
    return patterns.some(pattern => pattern.test(heading));
  });
  if (start < 0) return '';
  const collected = [];
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (/^#{1,4}\s+/.test(line) && collected.join('\n').length > 160) break;
    if (/^#{1,4}\s+(?:equal opportunity|privacy|terms|cookie|other information)/i.test(line)) break;
    collected.push(lines[i]);
    if (collected.join('\n').length >= maxChars) break;
  }
  return markdownToText(collected.join('\n')).slice(0, maxChars).trim();
}
function companyFromUrl(sourceUrl) {
  // Take the hostname label immediately after https://, excluding a
  // conventional leading www., and stop at the first dot.
  const hostname = new URL(sourceUrl).hostname.toLowerCase();
  const labels = hostname.split('.');
  const firstLabel = labels[0] === 'www' ? labels[1] : labels[0];
  return (firstLabel || '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, character => character.toUpperCase());
}

const JD_PRIMARY_HEADINGS = [
  /^job description$/i, /^role description$/i, /^position description$/i,
  /^about the role$/i, /^about this role$/i, /^the role$/i,
  /^role overview$/i, /^job overview$/i, /^job summary$/i, /^position overview$/i,
  /^role and responsibilities$/i, /^your role$/i, /^the position$/i,
  /^what the role involves$/i, /^what you(?:'|’)ll do$/i, /^what you will do$/i,
  /^the opportunity$/i, /^your mission$/i
];
const JD_RELATED_HEADINGS = [
  /^responsibilities$/i, /^key responsibilities$/i, /^your responsibilities$/i,
  /^duties and responsibilities$/i, /^role responsibilities$/i, /^key duties$/i,
  /^requirements$/i, /^qualifications$/i, /^required qualifications$/i,
  /^preferred qualifications$/i, /^skills(?: and| &)? experience$/i,
  /^skills and qualifications$/i, /^technical skills$/i, /^experience$/i,
  /^what you(?:'|’)ll be doing$/i, /^what you will be doing$/i, /^your impact$/i,
  /^what we(?:'|’)re looking for$/i, /^what we are looking for$/i,
  /^what we(?:'|’)re seeking$/i, /^what we are seeking$/i,
  /^what you(?:'|’)ll bring$/i, /^what you will bring$/i,
  /^what you(?:'|’)ll need$/i, /^what you will need$/i,
  /^experience and skills$/i, /^who you are$/i, /^about you$/i
];
const JD_STOP_HEADINGS = [
  /^about (?:us|the company|our company|the organisation|the organization)$/i,
  /^company overview$/i, /^who we are$/i, /^benefits(?: and perks)?$/i,
  /^perks and benefits$/i, /^what we offer$/i, /^our culture$/i,
  /^equal opportunity(?: employer)?$/i, /^privacy(?: policy)?$/i,
  /^terms(?: and conditions)?$/i, /^cookie policy$/i
];
function parseMarkdownHeading(line) {
  const markdown = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
  if (markdown) return { level: markdown[1].length, title: markdown[2] };
  const bold = line.match(/^\s*(?:\*\*|__)(.{2,100}?)(?:\*\*|__)\s*:?\s*$/);
  if (bold) return { level: 2, title: bold[1] };
  const plainTitle = line.trim().replace(/[:：]\s*$/, '');
  if (plainTitle.length >= 2 && plainTitle.length <= 100 && headingType(plainTitle) !== 'other') {
    return { level: 2, title: plainTitle };
  }
  return null;
}
function cleanHeading(value) {
  return normaliseText(String(value || '').replace(/[*_`]/g, '').replace(/\s*[:：]\s*$/, ''));
}
function headingType(title) {
  const value = cleanHeading(title);
  if (JD_STOP_HEADINGS.some(pattern => pattern.test(value))) return 'stop';
  if (JD_PRIMARY_HEADINGS.some(pattern => pattern.test(value))) return 'primary';
  if (JD_RELATED_HEADINGS.some(pattern => pattern.test(value))) return 'related';
  return 'other';
}
function extractJobDescription(markdown) {
  const lines = String(markdown || '').replace(/\r/g, '').split('\n');
  const headings = [];
  lines.forEach((line, index) => {
    const heading = parseMarkdownHeading(line);
    if (!heading) return;
    headings.push({ index, level: heading.level, title: cleanHeading(heading.title), type: headingType(heading.title) });
  });

  // Prefer explicit role-description headings; fall back to a responsibility
  // or qualification heading when the page does not use a single JD heading.
  const start = headings.find(item => item.type === 'primary') || headings.find(item => item.type === 'related');
  if (!start) return '';

  const collected = [start.title, ''];
  for (let index = start.index + 1; index < lines.length; index++) {
    const heading = headings.find(item => item.index === index);
    if (heading) {
      if (heading.type === 'stop') break;
      if (heading.level <= start.level) {
        if (heading.type === 'related' || heading.type === 'primary') {
          collected.push('', heading.title, '');
          continue;
        }
        break;
      }
    }
    collected.push(lines[index]);
  }
  return markdownToText(collected.join('\n')).replace(/\n{3,}/g, '\n\n').trim().slice(0, 22000);
}

function inferRole(title, markdown) {
  const labelled = labelledValue(markdown, ['job title', 'role', 'position', 'job role', 'designation']);
  let value = labelled || choosePageTitle(title, markdown) || title || firstHeading(markdown);
  value = value.replace(/^job opening\s*[:–-]?\s*/i, '').replace(/\s+[|–—-]\s+(?:careers?|jobs?|job openings?|apply now).*$/i, '').trim();
  const at = value.match(/^(.+?)\s+(?:at|@)\s+(.+)$/i);
  if (at) value = at[1].trim();
  return value;
}
function inferLocation(markdown) {
  const labelled = labelledValue(markdown, ['location', 'job location', 'work location', 'locations', 'workplace']);
  if (labelled) return labelled.replace(/[|•].*$/, '').trim();
  const known = markdown.match(/\b(Bengaluru|Bangalore|Mumbai|Pune|Hyderabad|Chennai|Delhi NCR|New Delhi|Gurugram|Gurgaon|Noida|Kolkata|Ahmedabad|Remote|Hybrid)\b(?:[^\n]{0,45})/i);
  return known ? normaliseText(known[0]) : '';
}
function extractApplyLink(markdown, fallbackUrl) {
  const links = [...markdown.matchAll(/\[(?:apply(?:\s+now)?|apply\s+for\s+this\s+job|submit\s+application)\]\((https?:\/\/[^)]+)\)/gi)];
  return links.length ? links[0][1] : fallbackUrl;
}
function restrictedJobPlatform(url) {
  const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) return 'LinkedIn';
  if (host === 'naukri.com' || host.endsWith('.naukri.com')) return 'Naukri';
  return '';
}

async function readJobPage(url) {
  const readerUrl = READER_BASE + url;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(readerUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`The page reader returned ${response.status}.`);
    const responseText = await response.text();
    let payload;
    try { payload = JSON.parse(responseText); }
    catch { payload = { data: { content: responseText } }; }
    const data = payload.data || payload;
    const markdown = String(data.content || data.text || payload.content || '');
    const title = normaliseText(data.title || payload.title || firstHeading(markdown));
    if (markdown.length < 120) throw new Error('The page did not contain enough readable job information.');

    const companyDescription = extractSection(markdown, [
      /^about (?:us|the company|our company|the organisation|the organization)$/i,
      /^company overview$/i, /^who we are$/i
    ], 1200);
    const jobDescription = extractJobDescription(markdown);
    const company = companyFromUrl(url);
    const role = inferRole(title, markdown);
    const location = inferLocation(markdown);
    const deadline = extractDate(markdown);
    const apply = extractApplyLink(markdown, url);

    return {
      url,
      apply,
      company,
      role,
      location,
      deadline,
      description: companyDescription,
      jd: jobDescription,
      status: 'To apply'
    };
  } finally {
    clearTimeout(timeout);
  }
}

$('jobForm').onsubmit = async event => {
  event.preventDefault();
  const id = $('jobId').value || crypto.randomUUID();
  const old = jobs.find(item => item.id === id);
  const job = {
    id,
    url: $('fUrl').value.trim(),
    sourcePlatform: $('fSourcePlatform').value.trim(),
    company: $('fCompany').value.trim(),
    role: $('fRole').value.trim(),
    location: $('fLocation').value.trim(),
    deadline: $('fDeadline').value,
    status: $('fStatus').value,
    appliedOn: $('fAppliedOn').value,
    apply: $('fApply').value.trim(),
    description: $('fDescription').value,
    jd: $('fJd').value,
    created: old?.created || new Date().toISOString(),
    updated: new Date().toISOString()
  };
  await put(job);
  if ($('fDraftId').value) { await deleteDraft($('fDraftId').value); $('fDraftId').value = ''; }
  jobs = await all();
  render();
  closeForm();
  toast('Job saved');
};
$('closeModal').onclick = $('cancelModal').onclick = closeForm;
$('closeDetail').onclick = closeDetail;
$('detailOverlay').addEventListener('click', event => { if (event.target === $('detailOverlay')) closeDetail(); });
document.querySelectorAll('[data-detail-tab]').forEach(button => button.addEventListener('click', () => setDetailTab(button.dataset.detailTab)));
document.addEventListener('click', event => {
  if (event.target.closest('.row-actions')) return;
  document.querySelectorAll('.row-menu-popover.open').forEach(menu => {
    menu.classList.remove('open');
    menu.parentElement.querySelector('.menu-button')?.setAttribute('aria-expanded', 'false');
  });
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') { closeForm(); closeDetail(); document.querySelectorAll('.row-menu-popover.open').forEach(menu => menu.classList.remove('open')); $('headerMenu').classList.remove('open'); $('headerMenuButton').setAttribute('aria-expanded', 'false'); }
});
$('emptyAdd').onclick = () => openForm();
$('search').oninput = render;
$('statusFilter').onchange = render;
$('sortBy').onchange = render;
$('fStatus').addEventListener('change', () => {
  if ($('fStatus').value === 'Applied' && !$('fAppliedOn').value) {
    $('fAppliedOn').value = new Date().toISOString().slice(0, 10);
  }
});

$('headerMenuButton').addEventListener('click', event => {
  event.stopPropagation();
  const menu = $('headerMenu');
  const open = menu.classList.toggle('open');
  $('headerMenuButton').setAttribute('aria-expanded', String(open));
});
$('headerMenu').addEventListener('click', async event => {
  const action = event.target.closest('[data-header-action]')?.dataset.headerAction;
  if (!action) return;
  $('headerMenu').classList.remove('open');
  $('headerMenuButton').setAttribute('aria-expanded', 'false');
  if (action === 'manual') openForm();
  if (action === 'clear') {
    if (!jobs.length) { toast('Your workspace is already empty'); return; }
    if (!window.confirm(`Delete all ${jobs.length} saved job records from this browser? Export a CSV backup first if you may need them later.`)) return;
    for (const job of jobs) await del(job.id);
    jobs = await all();
    collapsedCompanies.clear();
    render();
    toast('Workspace cleared');
  }
});
document.addEventListener('click', event => {
  if (!event.target.closest('.header-more')) {
    $('headerMenu').classList.remove('open');
    $('headerMenuButton').setAttribute('aria-expanded', 'false');
  }
});

$('urlForm').onsubmit = async event => {
  event.preventDefault();
  let url;
  try { url = safeHttpUrl($('jobUrl').value.trim()); }
  catch (error) { $('urlHint').textContent = error.message || 'Enter a valid job URL.'; $('urlHint').className = 'hint error'; return; }

  const button = $('addJobBtn');
  button.disabled = true;
  button.classList.add('loading');
  button.innerHTML = 'Reading job page…';
  $('urlHint').className = 'hint';
  $('urlHint').textContent = 'Connecting to the page reader and identifying job details. This can take a few seconds.';
  try {
    const restrictedSource = restrictedJobPlatform(url);
    if (restrictedSource) {
      openForm({ url, apply: url, sourcePlatform: restrictedSource, status: 'To apply' }, false);
      $('urlHint').className = 'hint';
      $('urlHint').textContent = `${restrictedSource} page-reading is disabled in JTBD. Add the employer's official careers-page link or enter the details manually.`;
      $('jobUrl').value = '';
      return;
    }
    const extracted = await readJobPage(url);
    openForm(extracted, true);
    const missing = ['company', 'role', 'location', 'deadline'].filter(key => !extracted[key]).length;
    $('urlHint').className = 'hint success';
    $('urlHint').textContent = missing
      ? 'Page read successfully. Some details were not listed clearly, so please review the highlighted gaps before saving.'
      : 'Page read successfully. Review the pre-filled details and save when ready.';
    $('jobUrl').value = '';
  } catch (error) {
    openForm({ url, apply: url, status: 'To apply' }, false);
    $('urlHint').className = 'hint error';
    $('urlHint').textContent = 'JTBD could not read this page automatically. The link is in the form; you can enter the details manually.';
    toast(error.name === 'AbortError' ? 'The page took too long to respond' : (error.message || 'Could not extract this job page'));
  } finally {
    button.disabled = false;
    button.classList.remove('loading');
    button.innerHTML = 'Add job <b>＋</b>';
  }
};

// CSV export/import remains the portable backup method for the browser database.
function csvCell(value) { return `"${String(value ?? '').replace(/"/g, '""')}"`; }
const columns = ['company', 'role', 'location', 'deadline', 'status', 'applied_on', 'url', 'apply', 'description', 'jd', 'source_platform', 'created', 'updated'];
$('exportBtn').onclick = () => {
  const csv = '\ufeff' + [columns.join(','), ...jobs.map(job => columns.map(column => csvCell(column === 'applied_on' ? job.appliedOn : column === 'source_platform' ? job.sourcePlatform : job[column])).join(','))].join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  link.download = 'JTBD-job-tracker.csv';
  link.click();
  URL.revokeObjectURL(link.href);
  toast('Spreadsheet exported');
};
function parseCSV(text) {
  const rows = []; let row = []; let value = ''; let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { value += '"'; index++; }
      else if (char === '"') quoted = false;
      else value += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(value); value = ''; }
    else if (char === '\n') { row.push(value); rows.push(row); row = []; value = ''; }
    else if (char !== '\r') value += char;
  }
  if (value || row.length) { row.push(value); rows.push(row); }
  return rows;
}
$('importBtn').onclick = () => $('fileInput').click();
$('fileInput').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  if (!file.name.toLowerCase().endsWith('.csv')) { toast('Please export your Excel file as CSV first'); return; }
  const rows = parseCSV((await file.text()).replace(/^\ufeff/, ''));
  if (rows.length < 2) { toast('No job records found'); return; }
  const headers = rows.shift().map(value => value.trim().toLowerCase());
  let count = 0;
  for (const row of rows) {
    const object = {};
    headers.forEach((header, index) => {
      const key = ['applied_on', 'appliedon'].includes(header) ? 'appliedOn' : header === 'source_platform' ? 'sourcePlatform' : header;
      object[key] = row[index] || '';
    });
    if (!object.company && !object.role) continue;
    const job = {
      id: crypto.randomUUID(), ...object,
      company: object.company || 'Unknown company',
      role: object.role || 'Untitled role',
      status: normaliseImportedStatus(object.status),
      appliedOn: object.appliedOn || '',
      created: object.created || new Date().toISOString(),
      updated: new Date().toISOString()
    };
    await put(job); count++;
  }
  jobs = await all(); render(); toast(`${count} record(s) imported`); event.target.value = '';
};

(async () => {
  try { db = await openDB(); jobs = await all(); render(); const drafts = await getDrafts(); if (drafts.length) { openForm({ ...drafts[0], captureMethod: 'extension' }, true); toast('Recovered an unsaved extension capture'); } }
  catch (error) { toast('Browser database unavailable. Please use a current browser.'); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
})();
