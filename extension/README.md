# JTBD — Job Capture Extension v1.8

This Manifest V3 extension works in current Chromium-based Google Chrome and Microsoft Edge builds.

## Install
- Chrome: `chrome://extensions` → Developer mode → Load unpacked → select this `extension` folder.
- Edge: `edge://extensions` → Developer mode → Load unpacked → select this `extension` folder.
- Pin JTBD to the browser toolbar.

## Capture and queue workflow
1. Visit a permitted public job listing on an employer/career website and click JTBD.
2. Review the extracted fields and select **Add to capture queue**. On LinkedIn and Naukri, JTBD stores the URL and lets you enter the fields manually; it does not inspect those pages.
3. The popup switches to **Your capture queue** after a new job is added. You can also open the queue at any time using the Queue button in the header.
4. Each queued job has **Preview job details**, **Edit**, **Delete**, and **Transfer** actions.
5. To transfer a job, open your JTBD dashboard in the current browser tab, click the extension, open the queue, and choose **Transfer** on the specific job. Transfer controls stay disabled when the active tab is not your JTBD dashboard.
6. The dashboard receives that record and opens its existing review form. Review and click **Save job** to add it to Your Workspace.
7. The transferred item is removed from the extension queue only after the dashboard acknowledges receipt. Other queued jobs remain available.

## Queue management
- Queue list shows every pending capture, including role, company, location, source and date added.
- Expand **Preview job details** to inspect the job link, application link, deadline, company description and full job description.
- **Edit** opens the capture form with the selected queue item populated. Saving updates that queue item without creating a duplicate.
- **Delete** removes only the selected queue item after confirmation.
- Duplicate job URLs are prevented within the queue.
- The Queue counter is shown in the popup header and is updated after adding, editing, deleting and transferring captures.

## Platform restrictions applied

### LinkedIn
JTBD does **not** read LinkedIn page content. The extension only captures the current URL and allows you to fill fields manually. LinkedIn says it does not permit third-party software or browser extensions that scrape, copy, modify or automate its site, and warns that use can result in account restrictions. Use the employer's own careers page for automatic capture where permitted.

Reference: https://www.linkedin.com/help/linkedin/answer/a1340567

### Naukri
JTBD uses URL-only/manual capture on Naukri. Automatic page-reading is disabled unless an approved integration or written permission is established. This is a conservative product decision: JTBD does not call undocumented/private endpoints, use session cookies, or try to bypass access controls or CAPTCHAs.

### Other job websites
The generic page reader runs only after you click the toolbar icon and only on the current tab. Use it only on websites where this kind of user-initiated page extraction is permitted. It does not run in the background or crawl other pages. If a page is blocked, incomplete or not structured as a job listing, fill the fields manually or use the employer's official job page.

## Data storage and backup
- Captures waiting to be transferred are kept in the extension's IndexedDB database `jtbd-extension-captures`.
- The dashboard uses its own IndexedDB database `jtbd-browser-db` and a `drafts` object store for unsaved handoffs.
- These databases are separate browser-origin stores. The extension queue item is removed only after the dashboard acknowledges receipt; the dashboard draft remains until the user saves it.
- No account, login, cloud sync, `localStorage`, extension `storage` permission, persistent all-sites host permission, API key or remote LLM endpoint is used.
- Clearing browser profile/site data or removing extension data can remove unsynced captures. Save transferred jobs in the dashboard and export CSV regularly for backup.

## Run and deploy the dashboard
1. Open `JTBD/index.html` locally or serve the folder using a local HTTP server.
2. For PWA installation and service-worker caching, use HTTPS or localhost.
3. To deploy, upload the contents of the `JTBD` folder to a GitHub repository and enable GitHub Pages.
4. Keep the `extension` folder in the repository for local unpacked installation. GitHub Pages does not install the extension automatically.

## Technical notes
- Dashboard: HTML, CSS, vanilla JavaScript and IndexedDB. The v1.6 dashboard layout and job-tracking flow are preserved.
- Extension: Manifest V3, popup HTML/CSS/JavaScript, `activeTab` and `scripting` permissions.
- The extension asks for no persistent host permissions and does not declare `<all_urls>`.
- Queue management is local to the current browser profile. Chrome and Edge maintain separate extension databases and queues.
- Dashboard transfer is user-triggered and targets the currently active JTBD dashboard tab through a short-lived same-origin `window.postMessage` handoff.
