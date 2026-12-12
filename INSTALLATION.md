# Installation

Kinnest is a static website: HTML, CSS and JavaScript files with no build step. You only need something that serves those files over HTTP.

## Requirements

| To | You need |
|---|---|
| Run the app | A current browser (Chrome, Edge, Firefox or Safari) and a local web server, for example **Python 3** |
| Run the tests | **Node.js 18** or newer (no packages to install) |

## Run it locally

```bash
git clone https://github.com/kashmalafarooq/kinnest.git
cd kinnest
python tools/serve.py
```

Open **http://localhost:5173** (to use another port, add it: `python tools/serve.py 8080`). Stop the server with <kbd>Ctrl</kbd>+<kbd>C</kbd>.

`tools/serve.py` is a small wrapper around Python's built-in server that turns off caching, so edits show up on a normal reload. On some systems the command is `python3` or `py`. With Node installed, `npm start` runs the same script.

> **Why not just open `index.html`?** Browsers block ES modules loaded from `file://` pages, so the app would stay blank. It has to be served over `http://`.

### Other servers

Any static server works from the project folder, for example:

```bash
python -m http.server 5173
npx serve .
```

or the **Live Server** extension in VS Code. These may cache files, so use a hard reload (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd>) after editing.

## Run the tests

```bash
npm test
```

This runs `node --test tests/`. All suites should pass; there's nothing to install first.

## First run

Kinnest opens with a sample family so every page has something to show. When you're ready to use it for real:

1. Go to **Settings → Data & storage** and choose **Clear data**. Your preferences are kept.
2. Add your family in **Family members**, then set your name and which member you are in **Settings → Profile & family**.
3. Set your currency, date format and monthly budget in **Settings → Preferences**.

**Load demo** in the same place brings the sample family back at any time (it replaces current data, so export a backup first).

## Hosting

Because all paths are relative and routing uses the URL hash, Kinnest runs from any static host with no configuration, including a sub-folder.

**GitHub Pages:** in the repository, open **Settings → Pages**, choose **Deploy from a branch**, select `main` and `/ (root)`, and save. The site appears at `https://<username>.github.io/<repository>/`.

Netlify, Vercel, Cloudflare Pages and similar services work the same way: no build command, publish directory `/`.

Remember that each visitor's data stays in **their own browser**. Hosting the app doesn't create a shared family database.

## Your data

- Records are saved in the browser's `localStorage` under `kinnest.data.v1`; document files are in IndexedDB (`kinnest-files`).
- Data belongs to the browser and the address you open Kinnest from: `localhost:5173` and a hosted copy keep separate data.
- **Back up:** Settings → Data & storage → **Export** downloads a JSON file. **Import** restores it (document files aren't included).
- **Reset:** Settings → **Clear data**, or clear the site's data in the browser's settings.
- Data saved by the earlier HomeHub prototype in the same browser is migrated automatically on first launch.

## Troubleshooting

| Problem | Fix |
|---|---|
| Blank page | You're probably opening the file directly. Serve the folder and open `http://localhost:5173`. |
| "Address already in use" | Something else is on port 5173. Stop it, or pass another port: `python tools/serve.py 8080`. |
| Changes don't appear | Hard reload (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd>), or use `tools/serve.py`, which disables caching. |
| Fonts look plain | The web fonts load from Google Fonts. Offline or blocked, Kinnest falls back to system fonts and still works. |
| "Browser storage is full" or "Your changes could not be saved" | Browser storage is full or blocked (some private-browsing modes). Export a backup, then free space by removing member photos or old records you no longer need. Document files are stored separately and don't count towards this. |
| Data missing | Check you're on the same browser and address as before. Private windows don't keep data after closing. |
| Browser notifications don't appear | Allow notifications for the site when asked, keep a Kinnest tab open, and check the operating system isn't silencing the browser. |
| `npm test` fails to start | Check `node --version` is 18 or newer. |
