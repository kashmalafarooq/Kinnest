# Installation

Kinnest is a static website: HTML, CSS and JavaScript files with no build step. You only need something that serves those files over HTTP.

## Requirements

| To | You need |
|---|---|
| Run the app | A current browser (Chrome, Edge, Firefox or Safari) and a local web server, for example **Python 3** |
| Run the tests | **Node.js 18** or newer (no packages to install) |
| Share a family between devices (optional) | A free [Supabase](https://supabase.com) project, see [Family accounts](#family-accounts-optional) |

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

## Family accounts (optional)

Without this, Kinnest saves everything in the browser and shows no sign-in. Turning accounts on lets every family member sign in on their own device and share one live copy of the family's data. It uses a free [Supabase](https://supabase.com) project, which you create and own.

### Try it first without Supabase

On your own computer, open **http://localhost:5173/?mock-backend=on**. Kinnest then uses a pretend server that lives inside the browser: sign up, create a family, copy the invite link into a second tab, and join as someone else to watch changes appear live. Password reset links are printed in the browser console. Turn it off with `?mock-backend=off`. It only works on `localhost` and is not secure; it's for trying things out.

### 1. Create the project

1. Sign up at [supabase.com](https://supabase.com) and choose **New project**. Pick a region near your family and set a database password (keep it to yourself; Kinnest never needs it).
2. When the project is ready, open **SQL Editor → New query**, paste the whole of [`supabase/schema.sql`](supabase/schema.sql) and press **Run**. It creates the tables, the security rules, the invite functions and a private `documents` file bucket. Running it again is safe.

### 2. Tell Supabase where Kinnest lives

In **Authentication → URL Configuration**:

- **Site URL**: the address people will use, for example your GitHub Pages address `https://<username>.github.io/kinnest/`.
- **Redirect URLs**: add that address and `http://localhost:5173/` so confirmation and password-reset links can come back to Kinnest.

### 3. Decide how emails are sent

Supabase's built-in email sender is for testing only: it **only delivers to the email addresses of your Supabase team** and sends about **2 emails an hour**. Family members signing up with their own addresses would never get the confirmation email. Choose one:

- **For a demo or class project:** in **Authentication → Sign In / Providers → Email**, turn off **Confirm email**. People are signed in straight after signing up. Password-reset emails still need the next option to reach anyone outside your team.
- **For real families:** in **Authentication → Emails → SMTP Settings**, connect an email service (Resend, Brevo, SendGrid and others have free plans). Keep **Confirm email** on.

### 4. Connect Kinnest

In **Project Settings → API** (or **Data API**), copy the **Project URL** and the **anon public** key into [`js/config/backend.js`](js/config/backend.js):

```js
export const SUPABASE_URL = "https://abcdefghijklm.supabase.co";
export const SUPABASE_ANON_KEY = "eyJhbGciOi...";
```

The anon key is meant to be public: it's safe in the browser and on GitHub, because the database's row-level security decides what each signed-in person can read. **Never** put the `service_role` key (or the database password) in Kinnest.

Reload Kinnest: you'll see the sign-in screen, with **Explore the demo family** for visitors who don't want an account.

### Good to know

- Free Supabase projects **pause after a week without activity**. Open the Supabase dashboard and press **Restore** to wake it.
- The free plan's database (500 MB) and file storage (1 GB) are plenty for a family; Kinnest caps each file at 10 MB.
- Each person can belong to up to 5 families. Invite links last 7 days and work for up to 20 people; admins can revoke them in **Settings → Family & account**.
- Anything a person had saved in their browser before signing up can be brought into a new family when they create it.

## Hosting

Because all paths are relative and routing uses the URL hash, Kinnest runs from any static host with no configuration, including a sub-folder.

**GitHub Pages:** in the repository, open **Settings → Pages**, choose **Deploy from a branch**, select `main` and `/ (root)`, and save. The site appears at `https://<username>.github.io/<repository>/`.

Netlify, Vercel, Cloudflare Pages and similar services work the same way: no build command, publish directory `/`.

Without accounts, each visitor's data stays in **their own browser**; hosting the app doesn't create a shared family database. With [family accounts](#family-accounts-optional) connected, everyone who signs in to the same family shares it. Add the hosted address to Supabase's redirect URLs.

## Your data

- Without an account, records are saved in the browser's `localStorage` under `kinnest.data.v1`; document files are in IndexedDB (`kinnest-files`).
- With an account, the family's records live in Supabase. This browser keeps a cached copy under `kinnest.cloud.<user>.<family>` and unsent offline changes under `kinnest.outbox.…`; both are removed on sign-out.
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
| "Can't reach Kinnest" on start | The Supabase client couldn't load or the project is paused. Check the connection, and restore the project in the Supabase dashboard. |
| No confirmation or reset email | Supabase's built-in sender only mails your Supabase team. Set up custom SMTP, or turn off **Confirm email** (see [step 3](#3-decide-how-emails-are-sent)). Also check spam. |
| "Invalid login credentials" right after signing up | The address isn't confirmed yet. Open the confirmation email first. |
| Email link opens a "localhost refused to connect" page | The Site URL or redirect URLs in Supabase don't match where Kinnest is running. |
| "You don't have permission to do that" | The action needs an admin (inviting, roles, removing people), or `schema.sql` wasn't run completely. Run it again. |
