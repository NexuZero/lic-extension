# LinkedIn Intelligence Collector

Chrome Manifest V3 extension for collecting visible LinkedIn information into local IndexedDB records.

## Features

- Manual collection states: start, stop, pause, resume
- Visible profile, company, job, and post extraction on LinkedIn pages
- Local IndexedDB persistence
- Duplicate updates by LinkedIn URL, website, or name/company-style fallback keys
- Popup statistics, search, dashboard launch, and CSV export
- Dashboard KPIs, simple charts, searchable table, notes, tags, delete, and reset

## Load in Chrome

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Click Load unpacked.
4. Select this `lic-extension` directory.
5. Open LinkedIn, open the extension popup, and click Start Collection.

The extension only stores data locally and only collects while the state is `Collecting`.
