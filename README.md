<p align="center">
  <img src="assets/brand/kinnest-logo.svg" alt="Kinnest" width="220">
</p>

<p align="center"><strong>Where your family comes together.</strong><br>
A calm, private home organiser for families: groceries, money, plans, chores, health and the papers that matter, in one place.</p>

<p align="center">
  <img alt="Vanilla JavaScript" src="https://img.shields.io/badge/JavaScript-ES%20modules-B86F52">
  <img alt="No dependencies" src="https://img.shields.io/badge/dependencies-none-5E7A5B">
  <img alt="Tests" src="https://img.shields.io/badge/tests-60%20passing-5E7A5B">
  <img alt="License: all rights reserved" src="https://img.shields.io/badge/license-all%20rights%20reserved-6C8A9B">
</p>

![The Kinnest dashboard: this month's spending, the shopping list, open tasks, today's agenda and things that need attention](docs/screenshots/dashboard.png)

## What it is

Running a household means juggling a shopping list, a budget, everyone's plans, chores, medicines, renewal dates and a drawer of important papers, usually across a dozen apps, group chats and sticky notes. **Kinnest** brings all of it into one warm, organised workspace that the whole family can understand at a glance.

It is a complete front-end application: 14 connected pages, a shared data layer, light and dark themes, a responsive layout from phone to desktop, and an automated test suite. It runs entirely in the browser with **no framework, no build step and no dependencies**.

> **Try it in seconds.** Kinnest opens with a sample family (the Rahmans) so every feature has something to show. Clear it from Settings when you're ready to add your own.

## Highlights

- **Everything connected.** A low household item goes onto the shopping list in one click, and ticking it off as bought restocks the inventory. Bought groceries become an expense with one button. Appointments, birthdays, due tasks and reminders all appear on the family calendar, read live from their own modules.
- **One schedule, many views.** The dashboard, calendar and each person's profile are built from the same agenda, so they can never disagree.
- **Made for the whole family.** Assign chores, see who's overloaded, open any member's profile to see their week, tasks, medicines and documents.
- **Private by design.** Your data stays in your browser. There is no account, no server and no tracking.
- **Accessible.** WCAG AA contrast in both themes, full keyboard use, screen-reader labels, 40 px touch targets, reduced-motion and Windows High Contrast support.
- **Robust.** Imported or corrupted data is repaired safely instead of crashing the app, and nearly every delete can be undone.

## Screenshots

| Family calendar | Member profile |
|---|---|
| ![Month view with events, appointments, birthdays, due tasks and reminders, each in its own colour](docs/screenshots/calendar.png) | ![Zara's profile: her next two weeks, open tasks, medicines and documents](docs/screenshots/member-profile.png) |
| **Groceries** | **Expenses** |
| ![Shopping list grouped by aisle with progress and estimated total](docs/screenshots/groceries.png) | ![Monthly spending against budget with a breakdown by category](docs/screenshots/expenses.png) |

<p align="center"><img src="docs/screenshots/mobile-dashboard.png" alt="The dashboard on a phone, with summary cards two to a row" width="300"></p>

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
| **Everywhere** | Global search (<kbd>Ctrl</kbd>+<kbd>K</kbd>), notification centre, dark mode, backup and restore |

See **[FEATURES.md](FEATURES.md)** for the full list.

## Quick start

You need **Python 3** (for the small local server) and a recent browser. Node.js 18+ is only needed to run the tests.

```bash
git clone https://github.com/kashmalafarooq/kinnest.git
cd kinnest
python tools/serve.py
```

Then open **http://localhost:5173**. ES modules don't load from `file://`, so opening `index.html` directly won't work. Any static server does the job; see **[INSTALLATION.md](INSTALLATION.md)** for alternatives and hosting.

Run the tests:

```bash
npm test
```

## How it's built

| | |
|---|---|
| **Language** | Vanilla JavaScript (ES modules), HTML, CSS |
| **Architecture** | Hash router with lazily loaded pages, a single store with subscriptions, pure "selector" functions for derived data |
| **Storage** | `localStorage` for records, IndexedDB for document files |
| **Styling** | Design tokens in CSS custom properties, one component library, light and dark themes |
| **Testing** | 60 tests on Node's built-in test runner, no packages to install |

```
index.html            App shell
css/                  tokens → components → layout → ui → pages
js/app.js             Boot: load data, apply theme, start router
js/core/              Store, formatting, selectors, agenda, links, search, notifications, files
js/ui/                Modal, forms, toasts, charts, shared components
js/pages/             One module per page
tests/                Unit tests for the core logic
assets/brand/         Logo, icons and the live brand guide
```

Read **[TECHNICAL_DOCUMENTATION.md](TECHNICAL_DOCUMENTATION.md)** for the data model, store API and design decisions, and **[BRANDING.md](BRANDING.md)** for the identity and design system.

## Privacy and limitations

- **Your data lives in this browser on this device.** Kinnest has no server, no sign-in and no sync. Other devices, and other people's phones, don't see your data. Use **Settings → Data & storage → Export** to save a backup file, and **Import** it on another browser or device.
- Clearing the browser's site data deletes everything, including stored documents. Document files are **not** included in backups.
- Reminder alerts only work while a Kinnest tab is open.
- The only outside request is for the two web fonts (DM Sans and Fraunces, from Google Fonts).
- Kinnest is an organiser, not medical or financial advice.

## Documentation

| Document | Contents |
|---|---|
| [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md) | The problem, who it's for, goals and design principles |
| [FEATURES.md](FEATURES.md) | Every feature, module by module |
| [TECHNICAL_DOCUMENTATION.md](TECHNICAL_DOCUMENTATION.md) | Architecture, data model, APIs, testing |
| [INSTALLATION.md](INSTALLATION.md) | Running, testing and hosting |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Reporting issues and development guidelines |
| [BRANDING.md](BRANDING.md) | Name, logo, colour, type and components |

## License

© 2026 Kashmala Farooq. **All rights reserved.**

The source code is public so it can be read and the app evaluated, but it is not open source: you may not copy, modify, redistribute or use it commercially without written permission. See [LICENSE](LICENSE).

Fonts: [DM Sans](https://fonts.google.com/specimen/DM+Sans) and [Fraunces](https://fonts.google.com/specimen/Fraunces), both under the SIL Open Font License. The logo and icons are original to this project.
