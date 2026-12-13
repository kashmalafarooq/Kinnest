<p align="center">
  <img src="assets/brand/kinnest-logo.svg" alt="Kinnest" width="220">
</p>

<p align="center"><strong>Where your family comes together.</strong><br>
A calm, private home organiser for families: groceries, money, plans, chores, health and the papers that matter, in one place.</p>

<p align="center"><a href="https://kashmalafarooq.github.io/Kinnest/"><strong>Open Kinnest →</strong></a></p>

<p align="center">
  <img alt="Vanilla JavaScript" src="https://img.shields.io/badge/JavaScript-ES%20modules-B86F52">
  <img alt="No build step" src="https://img.shields.io/badge/build%20step-none-5E7A5B">
  <img alt="Tests" src="https://img.shields.io/badge/tests-60%20passing-5E7A5B">
  <img alt="License: all rights reserved" src="https://img.shields.io/badge/license-all%20rights%20reserved-6C8A9B">
</p>

![The Kinnest dashboard: this month's spending, the shopping list, open tasks, today's agenda and things that need attention](docs/screenshots/dashboard.png)

## What it is

Running a household means juggling a shopping list, a budget, everyone's plans, chores, medicines, renewal dates and a drawer of important papers, usually across a dozen apps, group chats and sticky notes. **Kinnest** brings all of it into one warm, organised workspace that the whole family can understand at a glance.

It is a complete front-end application: 14 connected pages, a shared data layer, light and dark themes, a responsive layout from phone to desktop, and an automated test suite. It runs in the browser with **no framework, no build step and nothing to install**. Optional **family accounts** (sign-up, invites and live sync between everyone's devices) run on [Supabase](https://supabase.com) once you connect a project.

> **Try it in seconds.** Kinnest opens with a sample family (the Rahmans) so every feature has something to show. With accounts connected, choose **Explore the demo family** on the sign-in screen.

## Highlights

- **Everything connected.** A low household item goes onto the shopping list in one click, and ticking it off as bought restocks the inventory. Bought groceries become an expense with one button. Appointments, birthdays, due tasks and reminders all appear on the family calendar, read live from their own modules.
- **One schedule, many views.** The dashboard, calendar and each person's profile are built from the same agenda, so they can never disagree.
- **Made for the whole family.** Assign chores, see who's overloaded, open any member's profile to see their week, tasks, medicines and documents.
- **One family, every device.** Create a family account, invite everyone with a link or code, and changes show up on each person's phone within a second or two. Owners and admins manage who has access; it keeps working offline and catches up when you reconnect.
- **Private by design.** No ads and no tracking. Each family's records and files are locked to its members by database rules, and without an account everything stays in your browser.
- **Accessible.** WCAG AA contrast in both themes, full keyboard use, screen-reader labels, 40 px touch targets, reduced-motion and Windows High Contrast support.
- **Robust.** Imported or corrupted data is repaired safely instead of crashing the app, and nearly every delete can be undone.

## Screenshots

| Family calendar | Member profile |
|---|---|
| ![Month view with events, appointments, birthdays, due tasks and reminders, each in its own colour](docs/screenshots/calendar.png) | ![Zara's profile: her next two weeks, open tasks, medicines and documents](docs/screenshots/member-profile.png) |
| **Groceries** | **Expenses** |
| ![Shopping list grouped by aisle with progress and estimated total](docs/screenshots/groceries.png) | ![Monthly spending against budget with a breakdown by category](docs/screenshots/expenses.png) |

<p align="center"><img src="docs/screenshots/mobile-dashboard.png" alt="The dashboard on a phone, with summary cards two to a row" width="300"></p>

### Family accounts

| Create an account | Start or join a family |
|---|---|
| ![Sign-up form with name, email and password, plus a button to explore the demo family without an account](docs/screenshots/sign-up.png) | ![Welcome screen after signing up: start a new family space or join one with an invite code](docs/screenshots/family-setup.png) |
| **Invite your family** | **Join from an invite link** |
| ![Invite dialog with a member or admin choice, a link to copy and buttons to share by WhatsApp or email](docs/screenshots/invite.png) | ![An invited person, after signing up, sees a card offering to join The Rahman Family](docs/screenshots/join-invite.png) |

![Settings, Family & account: the owner and a member with their roles, an open invite that can be revoked, and the sync status](docs/screenshots/family-account.png)

<p align="center"><img src="docs/screenshots/mobile-sign-in.png" alt="The sign-in screen on a phone" width="300"></p>

<sub>Account screenshots use made-up people (Sara and Omar Rahman) and <code>example.com</code> addresses.</sub>

## Features

| Area | What you can do |
|---|---|
| **Dashboard** | Greeting, quick add, this month's spending, shopping list, open tasks, today's agenda, things that need attention, spending charts and the family at a glance |
| **Groceries** | Shared list grouped by aisle, estimated cost, tick-off progress, log bought items as one expense |
| **Expenses** | Monthly budget, spending by category, month-by-month history, search and filters, CSV export |
| **Household inventory** | Quantities, locations and condition, low-stock warnings, one-click restock via the shopping list |
| **Family calendar** | Month, week and day views, filter by person, show or hide appointments, birthdays, due tasks and reminders |
| **Chores & tasks** | Assign to people, priorities, due dates, daily, weekly or monthly repeats, per-person workload |
| **Reminders** | Grouped by when they're due, snooze, repeats, alerts while Kinnest is open |
| **Important dates** | Birthdays (from member profiles), anniversaries and occasions with countdowns |
| **Medicine & appointments** | Doses, stock and refill warnings, doctor visits with status |
| **Documents** | Store files (PDF, images, Office) in the browser, preview them, track expiry dates |
| **Emergency contacts** | Grouped, favourites, tap to call on a phone |
| **Family members** | Profiles with photo, colour and birthday, plus a profile view across every module |
| **Family updates** | A noticeboard with pinned and important posts, and a feed of recent activity |
| **Family accounts** | Sign up, sign in, password reset, start a family or join one by invite link or code, owner / admin / member roles, live sync, offline changes, switch between families |
| **Everywhere** | Global search (<kbd>Ctrl</kbd>+<kbd>K</kbd>), notification centre, dark mode, backup and restore |

See **[FEATURES.md](FEATURES.md)** for the full list.

## Quick start

You need **Python 3** (for the small local server) and a recent browser. Node.js 18+ is only needed to run the tests.

```bash
git clone https://github.com/kashmalafarooq/Kinnest.git
cd kinnest
python tools/serve.py
```

Then open **http://localhost:5173**. ES modules don't load from `file://`, so opening `index.html` directly won't work. Any static server does the job; see **[INSTALLATION.md](INSTALLATION.md)** for alternatives and hosting.

Out of the box Kinnest runs **without accounts**, saving to the browser. To turn on family accounts, create a free Supabase project and paste its URL and public key into `js/config/backend.js`: **[INSTALLATION.md → Family accounts](INSTALLATION.md#family-accounts-optional)** walks through it. To try accounts locally without Supabase, open **http://localhost:5173/?mock-backend=on**, which uses a pretend server inside the browser (two tabs act as two people).

Run the tests:

```bash
npm test
```

## How it's built

| | |
|---|---|
| **Language** | Vanilla JavaScript (ES modules), HTML, CSS |
| **Architecture** | Hash router with lazily loaded pages, a single store with subscriptions, pure "selector" functions for derived data |
| **Storage** | `localStorage` for records, IndexedDB for document files; with accounts, Supabase (Postgres with row-level security, Auth, Storage, Realtime) and the local copy as an offline cache |
| **Styling** | Design tokens in CSS custom properties, one component library, light and dark themes |
| **Testing** | 60 tests on Node's built-in test runner, no packages to install |

```
index.html            App shell
css/                  tokens → components → layout → ui → pages
js/app.js             Boot: load data, apply theme, start router
js/core/              Store, sync, backends, formatting, selectors, agenda, links, search, notifications, files
js/account/           Sign-in screens, family set-up, invites and account settings
js/config/backend.js  Supabase project URL and public key (empty = no accounts)
js/dev/               Pretend backend for trying accounts on localhost
supabase/schema.sql   Database tables, security rules and functions
js/ui/                Modal, forms, toasts, charts, shared components
js/pages/             One module per page
tests/                Unit tests for the core logic
assets/brand/         Logo, icons and the live brand guide
```

Read **[TECHNICAL_DOCUMENTATION.md](TECHNICAL_DOCUMENTATION.md)** for the data model, store API and design decisions, and **[BRANDING.md](BRANDING.md)** for the identity and design system.

## Privacy and limitations

Read the full **[privacy notice](https://kashmalafarooq.github.io/Kinnest/privacy.html)**. In short:

**Privacy**

- **No ads, no analytics, no tracking.** Kinnest doesn't sell or share anyone's data.
- **Without an account** (including the demo family), data lives in this browser on this device only and is never sent anywhere. Clearing the browser's site data deletes it.
- **With a family account**, records and document files are stored in the Kinnest Supabase project. Only signed-in people in that family can read or change them, and this is enforced by the database's row-level security, not just by the app. The key in [`js/config/backend.js`](js/config/backend.js) is Supabase's public "publishable" key, which is meant to be in the page; it gives no access on its own.
- **Invite links are keys to your family.** Anyone with a link can join for 7 days (up to 20 people), so share them privately and revoke any you sent by mistake.
- **Deleting** an item wipes its contents from the server straight away (only an empty marker is kept so other devices learn it's gone). Deleting a family removes all its records and files; deleting your account removes your login too.
- **Outside services:** the app is served by GitHub Pages, fonts come from Google Fonts, and the Supabase client from jsDelivr. Like any website, these see your IP address when they deliver files.

**Limitations**

- **Without an account, one browser on one device.** Use **Settings → Data & storage → Export** and **Import** to move data, or create a family account.
- **Email addresses aren't verified on the live site yet**, and password-reset emails only reach a few addresses. Supabase's built-in email sender is for testing; real families need a custom email (SMTP) service ([how](INSTALLATION.md#family-accounts-optional)).
- **Everyone in a family can edit everything.** Roles control who manages access, not who can edit which records.
- **Last save wins.** If two people edit the same item at the same moment, the later save replaces the earlier one.
- **Free hosting:** the free Supabase plan pauses after a week without use and has no restorable backups, so export a backup now and then.
- **Document files are not included in exported backups.**
- **Reminder alerts only work while a Kinnest tab is open**; there are no push notifications.
- **Sign-in is email and password only**; there is no Google or Apple sign-in.
- Kinnest is an organiser, not medical, legal or financial advice.

## Documentation

| Document | Contents |
|---|---|
| [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md) | The problem, who it's for, goals and design principles |
| [FEATURES.md](FEATURES.md) | Every feature, module by module |
| [TECHNICAL_DOCUMENTATION.md](TECHNICAL_DOCUMENTATION.md) | Architecture, data model, APIs, testing |
| [INSTALLATION.md](INSTALLATION.md) | Running, testing and hosting |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Reporting issues and development guidelines |
| [BRANDING.md](BRANDING.md) | Name, logo, colour, type and components |
| [privacy.html](privacy.html) | Privacy notice for people using family accounts |

## License

© 2026 Kashmala Farooq. **All rights reserved.**

The source code is public so it can be read and the app evaluated, but it is not open source: you may not copy, modify, redistribute or use it commercially without written permission. See [LICENSE](LICENSE).

Fonts: [DM Sans](https://fonts.google.com/specimen/DM+Sans) and [Fraunces](https://fonts.google.com/specimen/Fraunces), both under the SIL Open Font License. The logo and icons are original to this project.
