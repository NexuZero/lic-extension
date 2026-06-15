# LinkedIn Intelligence Collector

A free Chrome Manifest V3 extension for collecting visible LinkedIn page information into searchable local records.

The extension runs entirely in the browser. It stores records in local IndexedDB, exports CSV files on demand, and does not send collected data to an external server.

> This project is independent and is not affiliated with, endorsed by, or sponsored by LinkedIn.

## Features

- Manual collection states: start, stop, pause, and resume
- Visible profile, company, job, post, and email extraction on LinkedIn pages
- Local IndexedDB persistence with duplicate updates
- Popup statistics, quick search, dashboard launch, and CSV export
- Dashboard KPIs, trend charts, searchable records, notes, tags, delete, and reset

## Install Locally

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Click Load unpacked.
4. Select this `lic-extension` directory.
5. Open LinkedIn, open the extension popup, and click Start Collection.

## Privacy

- Data is stored locally in the browser profile.
- Collection only runs while the extension state is `Collecting`.
- CSV export is created only when the user clicks Export CSV.
- No analytics, tracking scripts, remote APIs, or bundled third-party services are used.

See [PRIVACY.md](PRIVACY.md) for the full privacy note.

## Development

This extension uses plain HTML, CSS, and JavaScript. There is no build step.

```bash
node --check src/background.js
node --check src/contentScript.js
node --check src/popup.js
node --check src/dashboard.js
```

## License

MIT License. See [LICENSE](LICENSE).
