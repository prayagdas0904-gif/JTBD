const $ = id => document.getElementById(id);
let activeTab = null;
let pageRecord = null;
let queueDB = null;
let isDashboardTab = false;
let editingCaptureId = null;

function domainOf(value) {
  try { return new URL(value).hostname.toLowerCase().replace(/^www\./, ''); }
  catch { return ''; }
}
function platformOf(host) {
  if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) return 'LinkedIn';
  if (host === 'naukri.com' || host.endsWith('.naukri.com')) return 'Naukri';
  return 'Company website';
}
function isRestricted(host) {
  return ['linkedin.com', 'naukri.com'].some(root => host === root || host.endsWith(`.${root}`));
}
function show(id) {
  ['loadingView', 'captureView', 'dashboardView', 'queueView', 'doneView', 'errorView'].forEach(view => {
    $(view).hidden = view !== id;
  });
}
function setError(title, message) {
  $('errorTitle').textContent = title;
  $('errorText').textContent = message;
  show('errorView');
}
function validHttpUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

function openQueueDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('jtbd-extension-captures', 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('captures')) {
        request.result.createObjectStore('captures', { keyPath: 'captureId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function queueAll() {
  return new Promise((resolve, reject) => {
    const request = queueDB.transaction('captures').objectStore('captures').getAll();
    request.onsuccess = () => resolve(request.result.sort((a, b) => (a.queuedAt || '').localeCompare(b.queuedAt || '')));
    request.onerror = () => reject(request.error);
  });
}
function queuePut(record) {
  return new Promise((resolve, reject) => {
    const request = queueDB.transaction('captures', 'readwrite').objectStore('captures').put(record);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
function queueDelete(id) {
  return new Promise((resolve, reject) => {
    const request = queueDB.transaction('captures', 'readwrite').objectStore('captures').delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

// This function is injected only after the user clicks the extension action.
// It reads the visible public page on permitted, non-restricted domains only.
function extractVisibleJobData(pageUrl) {
  const clean = value => String(value || '').replace(/\s+/g, ' ').trim();
  const htmlToText = value => {
    const node = document.createElement('div');
    node.innerHTML = String(value || '');
    node.querySelectorAll('script,style,noscript,svg,iframe').forEach(el => el.remove());
    return String(node.innerText || node.textContent || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  };
  const collectJsonLd = value => {
    const found = [];
    const visit = node => {
      if (!node) return;
      if (Array.isArray(node)) return node.forEach(visit);
      if (typeof node !== 'object') return;
      const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
      if (types.some(type => String(type).toLowerCase() === 'jobposting')) found.push(node);
      if (node['@graph']) visit(node['@graph']);
      if (node.itemListElement) visit(node.itemListElement);
    };
    document.querySelectorAll('script[type="application/ld+json"]').forEach(script => {
      try { visit(JSON.parse(script.textContent || 'null')); } catch { /* ignore malformed structured data */ }
    });
    return found[0] || null;
  };
  const getText = (node, max = 22000) => String(node?.innerText || node?.textContent || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
  const job = collectJsonLd();
  const first = value => Array.isArray(value) ? value[0] : value;
  const org = job?.hiringOrganization?.name || '';
  const role = job?.title || document.querySelector('main h1, article h1, h1')?.innerText || document.title || '';
  const locations = first(job?.jobLocation);
  const address = locations?.address;
  const location = typeof address === 'string'
    ? address
    : [address?.addressLocality, address?.addressRegion, address?.addressCountry?.name || address?.addressCountry].filter(Boolean).join(', ');
  const deadline = String(job?.validThrough || '').slice(0, 10);
  const jdFromSchema = job?.description ? htmlToText(job.description) : '';

  const headingElements = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"]')];
  const findSection = patterns => {
    const heading = headingElements.find(node => patterns.some(pattern => pattern.test(clean(node.innerText))));
    if (!heading) return '';
    let container = heading.parentElement;
    for (let i = 0; i < 3 && container && getText(container, 26000).length < 180; i++) container = container.parentElement;
    if (!container) return '';
    let text = getText(container, 24000);
    const headingText = clean(heading.innerText);
    const index = text.toLowerCase().indexOf(headingText.toLowerCase());
    if (index >= 0) text = text.slice(index + headingText.length).trim();
    // When the container includes multiple sections, keep a bounded role-specific excerpt.
    const stop = text.search(/\n\s*(?:about (?:us|the company)|company overview|benefits|perks|equal opportunity|privacy policy|terms and conditions)\s*\n/i);
    if (stop > 250) text = text.slice(0, stop);
    return text.slice(0, 22000);
  };
  const jd = findSection([
    /^job description$/i, /^role description$/i, /^about the role$/i,
    /^responsibilities$/i, /^what you(?:'|’)ll do$/i, /^what you will do$/i,
    /^requirements$/i, /^qualifications$/i
  ]) || jdFromSchema;
  const companyDescription = findSection([
    /^about (?:us|the company|our company)$/i, /^company overview$/i, /^who we are$/i
  ]).slice(0, 5000);
  const applyAnchor = [...document.querySelectorAll('a[href]')].find(anchor =>
    /\bapply(?: now| for this job)?\b|submit application/i.test(clean(anchor.innerText))
  );
  const host = new URL(pageUrl).hostname.toLowerCase().replace(/^www\./, '');
  const atsDomains = ['lever.co', 'greenhouse.io', 'myworkdayjobs.com', 'workday.com', 'smartrecruiters.com', 'bamboohr.com', 'jobvite.com', 'icims.com', 'ashbyhq.com', 'successfactors.com', 'oraclecloud.com'];
  const isKnownAts = atsDomains.some(domain => host === domain || host.endsWith(`.${domain}`));
  const labels = host.split('.').filter(Boolean);
  while (labels.length > 1 && /^(www|careers?|jobs?|job|apply|work|talent)$/i.test(labels[0])) labels.shift();
  const firstLabel = labels[0] || '';
  const companyFallback = isKnownAts ? '' : firstLabel.replace(/[-_]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
  const titleFallback = document.querySelector('main h1, article h1, h1')?.innerText || '';
  const locationFallback = [...document.querySelectorAll('[class*="location" i],[data-testid*="location" i]')]
    .map(node => clean(node.innerText)).find(text => text.length > 1 && text.length < 140) || '';
  const metaDescription = document.querySelector('meta[name="description"],meta[property="og:description"]')?.content || '';
  return {
    company: clean(org || companyFallback).slice(0, 180),
    role: clean(role || titleFallback).replace(/\s+[|–—-]\s+(?:careers?|jobs?|apply now).*$/i, '').slice(0, 240),
    location: clean(location || locationFallback).slice(0, 180),
    deadline: /^\d{4}-\d{2}-\d{2}$/.test(deadline) ? deadline : '',
    apply: applyAnchor?.href || pageUrl,
    description: companyDescription,
    jd: clean(jd).slice(0, 22000),
    metaDescription: clean(metaDescription).slice(0, 500),
    sourcePlatform: host,
    url: pageUrl
  };
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0] || null;
}
function fillForm(record) {
  $('company').value = record.company || '';
  $('role').value = record.role || '';
  $('location').value = record.location || '';
  $('deadline').value = record.deadline || '';
  $('apply').value = record.apply || record.url || '';
  $('jd').value = record.jd || '';
  $('description').value = record.description || '';
}
function readForm() {
  return {
    ...pageRecord,
    company: $('company').value.trim(),
    role: $('role').value.trim(),
    location: $('location').value.trim(),
    deadline: $('deadline').value,
    apply: validHttpUrl($('apply').value) || pageRecord.url,
    jd: $('jd').value.trim(),
    description: $('description').value.trim()
  };
}
function renderCapture(record, notice = '') {
  pageRecord = record;
  $('pageKind').textContent = record.role || 'Review job details';
  $('sourcePill').textContent = record.sourcePlatform || 'Website';
  $('pageUrl').textContent = record.url;
  $('policyNotice').hidden = !record.policyNotice;
  $('policyNotice').textContent = record.policyNotice || '';
  $('policyNotice').classList.toggle('warning', Boolean(record.policyNotice));
  $('captureNotice').hidden = !notice;
  $('captureNotice').textContent = notice;
  fillForm(record);
  $('queueButton').textContent = editingCaptureId ? 'Save changes to queue' : '＋ Add to capture queue';
  $('queueButton').disabled = false;
  show('captureView');
  updateQueueBadge();
}
async function inspectCurrentPage() {
  show('loadingView');
  try {
    activeTab = await getActiveTab();
    if (!activeTab?.url) throw new Error('The current tab URL is unavailable. Try a normal website tab.');
    const url = validHttpUrl(activeTab.url);
    if (!url) throw new Error('JTBD can capture regular http or https pages, not browser settings or extension pages.');
    const host = domainOf(url);
    const platform = platformOf(host);
    // On LinkedIn/Naukri, do not inspect the page title or DOM; preserve URL-only mode.
    if (isRestricted(host)) {
      const record = {
        url, apply: url, company: '', role: '', location: '', deadline: '',
        description: '', jd: '', sourcePlatform: platform, policyNotice: ''
      };
      if (platform === 'LinkedIn') {
        record.policyNotice = 'LinkedIn does not permit third-party extensions to scrape, copy or automate its pages. JTBD saves only the URL here. For automatic capture, open the employer’s own careers page instead.';
      } else {
        record.policyNotice = 'JTBD does not read Naukri page contents. Automatic capture is disabled until an approved integration or written permission is available. You can save the URL and complete the fields manually.';
      }
      renderCapture(record, 'No page content was read. Add the employer and role manually, then queue it for JTBD.');
      return;
    }

    isDashboardTab = /job application tracker/i.test(activeTab.title || '') || ((host === 'localhost' || host.endsWith('.github.io')) && /jtbd/i.test(url));
    if (isDashboardTab) {
      await renderDashboardQueue();
      return;
    }

    const results = await chrome.scripting.executeScript({
      target: { tabId: activeTab.id },
      func: extractVisibleJobData,
      args: [url]
    });
    const record = results?.[0]?.result;
    if (!record) throw new Error('No readable job details were detected on this page.');
    record.policyNotice = '';
    const missing = ['company', 'role', 'jd'].filter(key => !record[key]);
    renderCapture(record, missing.length ? `Some fields were not detected (${missing.join(', ')}). Check the page and fill in any missing details.` : 'Details detected from the current page. Review them before adding to your queue.');
  } catch (error) {
    setError('Capture unavailable', error.message || 'Could not inspect this page. Try the employer’s public careers listing.');
  }
}

async function updateQueueBadge() {
  const queued = await queueAll();
  const count = queued.length;
  $('queueNavCount').textContent = count;
  $('captureQueueCount').textContent = count;
  $('queueCount').textContent = count;
  $('queueCountLabel').textContent = `${count} ${count === 1 ? 'job' : 'jobs'}`;
  return queued;
}

async function renderDashboardQueue() {
  isDashboardTab = true;
  const queued = await updateQueueBadge();
  $('queueSummary').textContent = queued.length
    ? `${queued[0].role || 'Untitled role'}${queued.length > 1 ? ` and ${queued.length - 1} more` : ''}`
    : 'No jobs are waiting to be transferred.';
  $('sendButton').disabled = !queued.length;
  show('dashboardView');
}

function makePreviewField(label, value, options = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'preview-field';
  const title = document.createElement('strong');
  title.textContent = label;
  wrap.append(title);
  if (options.link && value) {
    const anchor = document.createElement('a');
    anchor.href = value;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.textContent = value;
    wrap.append(anchor);
  } else {
    const text = document.createElement('span');
    text.textContent = value || 'Not provided';
    if (options.excerpt) text.className = 'preview-excerpt';
    wrap.append(text);
  }
  return wrap;
}

function queueCard(record) {
  const card = document.createElement('article');
  card.className = 'queue-item';
  card.dataset.captureId = record.captureId;

  const head = document.createElement('div');
  head.className = 'queue-item-head';
  const heading = document.createElement('h2');
  heading.className = 'queue-item-title';
  heading.textContent = record.role || 'Untitled job';
  const source = document.createElement('span');
  source.className = 'queue-source';
  source.textContent = record.sourcePlatform || 'Website';
  head.append(heading, source);
  card.append(head);

  const meta = document.createElement('div');
  meta.className = 'queue-meta';
  const metaParts = [record.company || 'Company not provided', record.location || 'Location not provided'];
  if (record.queuedAt) metaParts.push(`Added ${new Date(record.queuedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`);
  meta.textContent = metaParts.join(' · ');
  card.append(meta);

  const details = document.createElement('details');
  details.className = 'queue-details';
  const summary = document.createElement('summary');
  summary.textContent = 'Preview job details';
  const preview = document.createElement('div');
  preview.className = 'preview-grid';
  preview.append(
    makePreviewField('Company', record.company),
    makePreviewField('Job title', record.role),
    makePreviewField('Location', record.location),
    makePreviewField('Last date to apply', record.deadline),
    makePreviewField('Application link', record.apply || record.url, { link: true }),
    makePreviewField('Job posting URL', record.url, { link: true }),
    makePreviewField('Company description', record.description, { excerpt: true }),
    makePreviewField('Job description', record.jd, { excerpt: true })
  );
  details.append(summary, preview);
  card.append(details);

  const actions = document.createElement('div');
  actions.className = 'queue-actions';
  const edit = document.createElement('button');
  edit.type = 'button'; edit.className = 'tertiary-button'; edit.textContent = 'Edit'; edit.dataset.action = 'edit';
  const remove = document.createElement('button');
  remove.type = 'button'; remove.className = 'tertiary-button danger-button'; remove.textContent = 'Delete'; remove.dataset.action = 'delete';
  const transfer = document.createElement('button');
  transfer.type = 'button'; transfer.className = 'tertiary-button'; transfer.textContent = 'Transfer →'; transfer.dataset.action = 'transfer';
  transfer.disabled = !isDashboardTab;
  if (!isDashboardTab) transfer.title = 'Open your JTBD dashboard in this tab to transfer jobs';
  actions.append(edit, remove, transfer);
  card.append(actions);
  return card;
}

async function renderQueueView() {
  const queued = await updateQueueBadge();
  const list = $('queueList');
  list.replaceChildren();
  $('queueEmpty').hidden = queued.length > 0;
  $('queueTransferNotice').hidden = isDashboardTab || queued.length === 0;
  $('queueTransferNotice').textContent = 'You can review, edit and delete captures here. To transfer a job, open your JTBD dashboard in this browser tab, then open the extension and choose a job from the queue.';
  queued.forEach(record => list.append(queueCard(record)));
  show('queueView');
}

async function sendCaptureToDashboard(record, button = null) {
  if (!isDashboardTab || !activeTab?.id) {
    setError('Open your JTBD dashboard first', 'To transfer a queued job, open your JTBD dashboard in this browser tab, then click the JTBD extension and choose Transfer on the job you want.');
    return;
  }
  if (button) { button.disabled = true; button.textContent = 'Sending…'; }
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: activeTab.id },
      func: (capture) => new Promise(resolve => {
        let settled = false;
        const finish = value => {
          if (settled) return;
          settled = true;
          window.removeEventListener('message', onMessage);
          resolve(value);
        };
        const onMessage = event => {
          if (event.source !== window || event.origin !== window.location.origin) return;
          const data = event.data;
          if (data?.source === 'JTBD_DASHBOARD' && data.captureId === capture.captureId) {
            finish(data.type === 'CAPTURE_RECEIVED' ? true : { rejected: true, reason: data.reason || 'JTBD rejected this capture.' });
          }
        };
        window.addEventListener('message', onMessage);
        window.postMessage({
          source: 'JTBD_EXTENSION', type: 'IMPORT_CAPTURE',
          captureId: capture.captureId, record: capture
        }, window.location.origin);
        setTimeout(() => finish(false), 2600);
      }),
      args: [record]
    });
    const transferResult = results?.[0]?.result;
    if (transferResult !== true) throw new Error(typeof transferResult === 'object' && transferResult?.reason ? transferResult.reason : 'JTBD did not respond. Refresh the dashboard and try again.');
    await queueDelete(record.captureId);
    const remaining = await updateQueueBadge();
    $('doneMessage').textContent = `${record.role || 'The job'} has been transferred to your dashboard review form. Review the details and save it to Your Workspace.${remaining.length ? ` ${remaining.length} capture(s) remain in your queue.` : ' Your capture queue is now empty.'}`;
    show('doneView');
  } catch (error) {
    if (button) { button.disabled = false; button.textContent = 'Transfer →'; }
    setError('Transfer not completed', error.message || 'JTBD could not receive this capture. Refresh the dashboard and try again.');
  }
}

async function sendNextToDashboard() {
  const queued = await queueAll();
  if (!queued.length) return;
  $('sendButton').disabled = true;
  $('sendButton').textContent = 'Sending…';
  await sendCaptureToDashboard(queued[0]);
  $('sendButton').disabled = false;
  $('sendButton').innerHTML = 'Send next job to dashboard <span>→</span>';
}

async function handleQueueAction(event) {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const card = button.closest('.queue-item');
  const id = card?.dataset.captureId;
  if (!id) return;
  const record = (await queueAll()).find(item => item.captureId === id);
  if (!record) return renderQueueView();

  if (button.dataset.action === 'edit') {
    editingCaptureId = id;
    pageRecord = { ...record };
    renderCapture(record, 'Editing a queued capture. Save your changes to update this queue item.');
    return;
  }
  if (button.dataset.action === 'delete') {
    const label = record.role || record.company || 'this job';
    if (!window.confirm(`Delete “${label}” from your capture queue?`)) return;
    await queueDelete(id);
    await renderQueueView();
    return;
  }
  if (button.dataset.action === 'transfer') {
    await sendCaptureToDashboard(record, button);
  }
}

$('captureForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (!pageRecord) return;
  const record = readForm();
  if (!record.url) return setError('Missing job URL', 'Open the job page again and capture it from the extension.');
  const queued = await queueAll();
  const duplicate = queued.find(item => item.url === record.url && item.captureId !== editingCaptureId);
  if (duplicate) {
    $('captureNotice').hidden = false;
    $('captureNotice').textContent = 'This job URL is already in your capture queue. Open the queue to review or edit the existing item.';
    $('queueButton').disabled = false;
    return;
  }

  if (editingCaptureId) {
    record.captureId = editingCaptureId;
    record.queuedAt = pageRecord.queuedAt || new Date().toISOString();
    await queuePut(record);
    editingCaptureId = null;
    await renderQueueView();
    return;
  }

  record.captureId = crypto.randomUUID();
  record.queuedAt = new Date().toISOString();
  await queuePut(record);
  editingCaptureId = null;
  await renderQueueView();
});
$('sendButton').addEventListener('click', sendNextToDashboard);
$('queueNavButton').addEventListener('click', renderQueueView);
$('viewQueueFromCapture').addEventListener('click', renderQueueView);
$('openQueueButton').addEventListener('click', renderQueueView);
$('queueBackButton').addEventListener('click', () => {
  if (isDashboardTab) renderDashboardQueue();
  else if (pageRecord) show('captureView');
  else inspectCurrentPage();
});
$('queueList').addEventListener('click', handleQueueAction);
$('retryButton').addEventListener('click', inspectCurrentPage);
$('doneQueueButton').addEventListener('click', renderQueueView);
$('doneClose').addEventListener('click', () => window.close());
$('errorQueueButton').addEventListener('click', renderQueueView);

(async () => {
  try {
    queueDB = await openQueueDB();
    await updateQueueBadge();
    await inspectCurrentPage();
  } catch (error) {
    setError('JTBD could not start', error.message || 'The extension’s browser database is unavailable.');
  }
})();
