# Technical documentation

How Kinnest is put together: architecture, data model, the store API, rendering, cross-module links, theming, accessibility and testing.

**Contents:** [Overview](#overview) · [Project structure](#project-structure) · [Boot sequence](#boot-sequence) · [Routing](#routing) · [The store](#the-store) · [Data model](#data-model) · [Validation and repair](#validation-and-repair) · [Derived data](#derived-data) · [Cross-module links](#cross-module-links) · [Rendering](#rendering) · [Document files](#document-files) · [Notifications and reminder alerts](#notifications-and-reminder-alerts) · [Backup and restore](#backup-and-restore) · [Styling and theming](#styling-and-theming) · [Accessibility](#accessibility) · [Testing](#testing) · [Browser support](#browser-support) · [Known limitations](#known-limitations)

---

## Overview

Kinnest is a single-page application written in **vanilla JavaScript (ES modules), HTML and CSS**. There is no framework, no bundler and nothing to install; the browser loads the source files directly. The one optional dependency, the Supabase client, is loaded from a CDN only when [family accounts](#family-accounts) are turned on.

```
             ┌──────────────┐   subscribe()   ┌──────────────────────────────┐
  user ─────▶│  page module │◀────────────────│            store             │
  action     │  (js/pages)  │────────────────▶│ validate → persist → emit    │
             └──────┬───────┘  add/update/... └──────────────┬───────────────┘
                    │ reads                                  │ localStorage
                    ▼                                        ▼
             ┌──────────────┐                        kinnest.data.v1
             │  selectors,  │
             │  agenda,     │   pure functions over the state
             │  links       │
             └──────────────┘
```

Four ideas shape the code:

1. **One store owns all records.** Pages never touch `localStorage` directly.
2. **Derived data is computed, not stored.** Totals, warnings, the shared agenda and notifications are pure functions of the state, so two screens can't disagree.
3. **Links are resolved when read.** A record points at another with `linkType` + `linkId`; nothing is copied.
4. **Pages own their lifecycle.** Each page renders into an element and returns a cleanup function that removes its listeners and subscriptions.

## Project structure

```
index.html               App shell: sidebar, top bar, <main id="outlet">, toast region, #auth-root
privacy.html             Privacy notice for family accounts
site.webmanifest         Name, icons and colours for "add to home screen"
css/
  tokens.css             Design tokens: colour, type, spacing, radius, shadow (light + dark)
  components.css         Buttons, inputs, cards, badges, avatars, checkboxes, switches
  layout.css             Sidebar, top bar, page grid, responsive breakpoints
  ui.css                 Modals, toasts, dropdowns, charts, reduced-motion & forced-colors
  pages.css              Page-specific layouts
  account.css            Sign-in screens, sync status, invites, account settings
js/
  app.js                 Boot: load data, apply preferences, mount layout, start router
  config/routes.js       The 14 routes: path, label, title, group, icon, lazy loader
  config/backend.js      Supabase project URL + public key (empty = accounts off)
  account/
    account.js           Start-up flow (sign in → pick family) and account actions
    auth-screens.js      Sign in, sign up, reset password, start or join a family
    family-ui.js         Invites, roles, switch family, "which one is you?", account settings
  core/
    store.js             State, validation, persistence, events, import/export
    backend.js           Chooses the backend; shared session state (mode, user, family, sync)
    backend-supabase.js  Supabase: auth, families, records, realtime, storage
    sync.js              Keeps the store in step with the cloud (diff, push, live updates, outbox)
    format.js            Dates, times, money, relative phrases, repeat maths
    selectors.js         Derived data shared by pages, dashboard and notifications
    agenda.js            The combined family schedule
    links.js             Cross-module links and routes for records
    search.js            Global search index
    notifications.js     Notification centre (derived)
    reminder-scheduler.js  In-tab reminder alerts
    files.js             IndexedDB storage for document files
    backup.js            JSON export / import
    theme.js             Light / dark / system
    icons.js             Inline SVG icon set
    seed.js              The demo family
    utils.js             html`` templates, escaping, ids, helpers
  layout/                Sidebar and top bar
  ui/                    Modal, form builder, confirm, toast, dropdown, charts, page kit
  pages/                 One module per page
  dev/mock-backend.js    Pretend server for trying accounts on localhost (?mock-backend=on)
supabase/schema.sql      Tables, row-level security, functions, realtime and storage bucket
tests/                   Node test runner suites + setup shim
tools/
  serve.py               No-cache local server (port 5173)
  build_brand_assets.py  Regenerates PNG/ICO icons from the SVG sources
assets/brand/            Logo, app icon, favicons, brand guide
docs/screenshots/        Images used in the README
```

## Boot sequence

1. An inline script in `index.html` reads the saved theme and sidebar state **before first paint**, so there is no light/dark flash.
2. If family accounts are configured, `account.resolveStart()` runs first: it finishes any email link (confirmation or password reset), then shows the sign-in screens until the person is signed in to a family or chooses the demo. See [Family accounts](#family-accounts).
3. `app.js` calls `store.init()`. Signed in, it opens this device's cached copy of the family (`kinnest.cloud.<user>.<family>`) and sync fetches the cloud copy. Otherwise it loads data in this order:
   1. saved Kinnest data (`kinnest.data.v1`);
   2. otherwise, data from the earlier **HomeHub** prototype (`homehub_data`), migrated once;
   3. otherwise, the demo family from `seed.js`.

   If the saved JSON can't be parsed, a copy is kept under `kinnest.data.v1.corrupt.<timestamp>` (only the latest copy), the demo data is loaded, and a toast offers to download the unreadable copy.
4. Preferences are applied (theme, currency, date and time format, week start).
5. The sidebar and top bar mount; keyboard shortcuts are bound; a one-minute timer keeps "today" fresh across midnight.
6. The router renders the current page, then the reminder scheduler starts. Signed in, sync starts too.

## Routing

`js/core/router.js` is a hash router: URLs look like `#/groceries?filter=pending&focus=gro_123`. Hash routing works on any static host without server rewrites.

- Routes are declared in `js/config/routes.js`; each has a lazy `load: () => import(...)`, so a page's code is fetched only when first visited.
- A page module exports `render({ el, route, params })` and may return a **cleanup** function, which the router calls before leaving the page.
- A render token guards against races: if the user navigates again before a page finishes loading, the stale render is discarded.
- After in-app navigation, focus moves to the new page's heading (`[data-page-title]`) for keyboard and screen-reader users.
- Helpers: `navigate(route, params)`, `href(route, params)` and `setParams(patch)` (updates the query string without re-rendering).
- Common parameters: `focus=<id>` scrolls to and highlights a record (used by search, notifications and links); `member=<id>` filters to a person; `profile=<id>` opens a member profile.
- If a page throws while rendering, the router shows a "Something went wrong" card with a reload button instead of a blank screen.

## The store

`js/core/store.js` is the only module that reads or writes application data. Every write is **validated → persisted → broadcast**, and optionally recorded in the activity feed.

### API

| Function | Purpose |
|---|---|
| `init()` | Load data (see boot sequence). Returns `{ source, storageAvailable }`; source is `saved`, `migrated`, `demo` or `recovered`. |
| `getState()`, `getSettings()` | The current state and settings objects (treat as read-only). |
| `all(collection)`, `find(collection, id)` | Read records. |
| `add(collection, data, opts)` | Create a record; generates `id`, `createdAt`, `updatedAt`. `opts.activity` adds a feed entry. |
| `update(collection, id, patch, opts)` | Shallow-merge and re-validate. |
| `remove(collection, id, opts)` | Delete; returns the removed record for undo. |
| `restore(collection, record)` | Put a removed record back with its original id. |
| `updateSettings(patch)` | Merge preferences (`profile` and `notifications` deep-merge). |
| `batch(fn)` | Run several writes as one save and one event. |
| `removeMember(id)` | Delete a member and detach them from every record, in one batch. |
| `recordActivity(message, icon, collection)` | Add a free-form activity entry. |
| `subscribe(fn)` | Listen for changes; returns an unsubscribe function. |
| `touches(event, ...collections)` | Does this event (or batch) affect these collections? |
| `exportData()`, `validateBackup(payload)`, `importData(payload)` | Backup and restore. |
| `clearAllRecords()`, `loadDemoData()` | Start fresh (keeps preferences) or restore the sample family. |
| `storageUsage()`, `isStorageAvailable()`, `recoveredCopy()` | Storage information. |

### Events

Listeners receive `(event, state)`. Event types: `add`, `update`, `remove`, `settings`, `batch` (with `events: [...]`), `replace` (import, clear, demo), `sync` (another tab saved), `activity` and `error` (for example, storage full). Pages typically do:

```js
const off = store.subscribe((e) => {
  if (store.touches(e, "groceries", "settings")) draw();
});
```

### Persistence

- Everything is saved as one JSON document under `kinnest.data.v1`, with a `version` field (`SCHEMA_VERSION = 1`) for future migrations.
- If the browser refuses to save (storage full or blocked), the change stays in memory and an `error` event lets the UI warn the user.
- A `storage` event listener keeps several open tabs in sync.
- The API is synchronous and small on purpose. That is how family accounts were added without changing the pages: `sync.js` watches the store and talks to the server, and applies other people's changes through `hydrate()`, `applyRemote()` and `applyRemoteSettings()`, whose events carry `remote: true`.
- The theme and sidebar state are also written to `kinnest.ui`, so the pre-paint script works whichever data key is active.

## Data model

Fourteen collections. Every record also has `id`, `createdAt` and `updatedAt` (milliseconds). Dates are `YYYY-MM-DD` strings, times `HH:MM`.

| Collection | Main fields |
|---|---|
| `members` | name, relation, color, avatar (data URL), phone, email, birthday, notes |
| `groceries` | name, category (aisle), quantity, unit, price, purchased, purchasedAt, addedBy, notes, linkType, linkId, expenseId, restocked |
| `expenses` | title, amount, category, date, paymentMethod, description, memberId (paid by) |
| `events` | title, date, startTime, endTime, allDay, category, location, description, memberIds |
| `tasks` | title, description, type (chore/task), dueDate, priority, memberIds, completed, completedAt, repeat, repeatDay |
| `reminders` | title, date, time, category, memberIds, notes, completed, notify, notifiedAt, repeat, repeatDay, linkType, linkId |
| `documents` | title, category, memberId, notes, expiryDate, fileName, fileType, fileSize, hasFile |
| `medicines` | name, dosage, frequency, memberId, startDate, endDate, stock, refillAt, refillDate, notes, active |
| `appointments` | title, doctor, specialty, hospital, address, phone, date, time, memberId, notes, status |
| `inventory` | name, category, quantity, unit, minQuantity, location, purchaseDate, condition, notes |
| `dates` | title, type, date, recurring, memberIds, notes |
| `contacts` | name, relationship, category, phone, phone2, address, notes, favorite |
| `updates` | title, body, authorId, important, pinned |
| `activity` | message, collection, icon, at (kept to the latest 80) |

**Settings** hold the profile (name, email, which member you are), family name, currency, date and time format, week start, theme, monthly budget, notification toggles, category lists, calendar layers, read and dismissed notification ids, and the sidebar state.

Member birthdays are stored on the member only; the Important Dates page and calendar show them alongside `dates` records without duplicating them.

## Validation and repair

Two layers protect the data.

**Forms** (`js/ui/form.js`) validate on input and submit: required fields, lengths, numbers, cross-field rules (an end time after the start time, a repeat needs a due date). Errors set `aria-invalid`, are announced, and focus moves to the first problem.

**The store** normalises every record on load, create, update and import (`normalizeRecord`), so even an edited or imported file can't break the app:

- Missing fields get defaults, and every known field is coerced to its expected type (text, number, true/false or list). Extra fields are left as they are.
- Dates must be real calendar dates (`2026-02-31` is rejected, not rolled over to March); invalid dates and times become empty.
- Options with a fixed set of values (member colours, event categories, task priority and repeat, appointment status, inventory condition, date type, link types) fall back to their default if unknown.
- Quantities, prices, amounts and stock can't be negative; `repeatDay` must be 0–31.
- `memberIds` are de-duplicated; a link with no type has its id cleared.
- An expense with no date takes the day it was created, so it still appears in a month.
- Settings are normalised too: an unknown currency, date format or theme falls back to the default.

## Derived data

`js/core/selectors.js` holds pure functions such as `budgetStats`, `isOverdue`, `needsRefill`, `isLowStock`, `upcomingDates` and `upcomingAppointments`. The dashboard, sidebar badges, notification centre and pages all call the same functions.

`js/core/agenda.js` builds **the family's combined schedule**: `agendaItems(state, { from, to, layers, memberId })` returns events, appointments, birthdays and important dates, due tasks and reminders as one sorted list. Each item points back to its source record. The calendar, the dashboard's Today and Coming up cards, and member profiles all use it.

Repeating tasks and reminders use `nextRepeatFrom()` in `format.js`. Monthly repeats keep their original day (`repeatDay`): a task due on 31 January moves to 28 or 29 February, then back to 31 March, rather than drifting to the 28th forever.

## Cross-module links

`js/core/links.js` resolves `linkType` + `linkId` pairs into a label and a URL when read. Because nothing is copied:

- renaming the source updates every place that mentions it;
- deleting the source (which can be undone) simply hides the link.

`js/ui/connections.js` holds the actions that create links: add a low inventory item or a medicine refill to the shopping list, restock when a linked grocery is ticked off (and undo the restock if it's unticked), log bought groceries as one expense, and **Remind me** from events, appointments, dates and documents.

## Rendering

- `html` is a tagged template (`js/core/utils.js`) that **escapes every interpolated value**. Trusted markup (icons, nested templates) is passed with `raw()`. User text can never become HTML, which closes off script injection through item names, notes or posts.
- Pages follow one pattern (`js/ui/kit.js`): paint a static shell once, then redraw only the data regions (`[data-region]`) when the store changes. The toolbar is not redrawn, so the search box keeps focus while you type.
- Clicks are handled with one delegated listener per page (`data-action` attributes), and every listener is removed by the page's cleanup.
- Forms are declared as field lists and built by `formModal()`; modals trap focus, close on <kbd>Esc</kbd>, and return focus to the control that opened them.
- Charts (`js/ui/charts.js`) are hand-written SVG and HTML with tooltips on hover and focus, and a data-table alternative.

## Document files

Document details live in the store; the **files** live in IndexedDB (`js/core/files.js`, database `kinnest-files`, store `files`, keyed by document id), because `localStorage` only holds about 5 MB of text.

- Accepted: PDF, JPEG, PNG, WebP, GIF, plain text, Word (`.doc`, `.docx`) and Excel (`.xls`, `.xlsx`).
- Maximum size: 10 MB per file. The browser decides the total quota; Settings shows the estimate.
- PDFs and images preview in the app; other types download.
- Files are **not** part of JSON backups; the backup includes a note saying so. **Clear data** deletes them too.
- Signed in to a family, `saveFile`, `getFile` and `deleteFile` keep the same signatures but upload to the family's private Supabase Storage folder (`documents/<family id>/<document id>`). IndexedDB becomes a cache keyed `<family id>/<document id>`, cleared on sign-out.

## Notifications and reminder alerts

- The notification centre (`js/core/notifications.js`) is **derived from the data** each time: overdue tasks, missed or due reminders, upcoming appointments, refills, low stock, budget warnings (80 % and over budget), upcoming birthdays and dates, and documents expiring within 30 days. Only read and dismissed ids are stored, so resolved items disappear on their own.
- `js/core/reminder-scheduler.js` checks every 30 seconds while a tab is open. A due reminder shows an in-app toast and, if the user enabled them, a browser notification. A reminder that became due more than six hours ago isn't re-alerted; it shows as missed.

## Backup and restore

- **Export** downloads `exportData()` as JSON, with `app`, `exportedAt` and a note about files.
- **Import** (`js/core/backup.js`) accepts JSON up to 5 MB, checks it with `validateBackup()` (is it Kinnest data? is it from a newer version?), shows a summary of what will be replaced, and then runs the whole file through the same normalisation as everything else.

## Family accounts

Accounts are optional and off until `js/config/backend.js` holds a Supabase project URL and public (anon) key. Setup steps are in [INSTALLATION.md](INSTALLATION.md#family-accounts-optional).

### Modes

| Mode | When | Data |
|---|---|---|
| `local` | No backend configured | `kinnest.data.v1` in this browser, as before |
| `demo` | Backend configured, visitor chose **Explore the demo family** | Same as local, with sign-up prompts |
| `cloud` | Signed in to a family | Supabase, with a local cache and outbox |

`js/core/backend.js` holds the shared `session` (`mode`, `user`, `family` with `role` and linked `memberId`, people with access, `sync` status) and picks the backend. Both backends implement one interface (`auth`, `families`, `data`, `files`), so the app never calls Supabase directly.

### Database

`supabase/schema.sql` creates:

| Table | Holds |
|---|---|
| `families` | Name and **shared** settings (family name, currency, budget, categories) |
| `family_members` | Which user belongs to which family, `role` (owner, admin, member), linked member profile |
| `family_invites` | 10-character codes, role, expiry (7 days), uses (max 20) |
| `records` | Every record: `(family_id, collection, id)` primary key, the record as `jsonb`, a `deleted` flag, `updated_at`, `updated_by` |

Records are stored as JSON rather than 14 tables, so the browser's normalisation stays the single source of the data model and adding a field needs no migration. Deletions are soft (`deleted = true`) so other devices hear about them through Realtime, whose filtered subscriptions don't deliver `DELETE` events.

**Security** is enforced by Postgres row-level security, not by the app:

- Every table has RLS on. A signed-in user can read and write `records`, and read `families` and `family_members`, only for families they belong to (`is_family_member()`). Anonymous visitors can read nothing.
- Membership changes only happen through `SECURITY DEFINER` functions that check the caller's role: `create_family`, `create_invite` and `revoke` (admins), `preview_invite`, `join_family`, `set_member_role` and `remove_family_member` (admins, never the owner), `leave_family`, `delete_family` (owner), `delete_my_account` (hands owned families to the next admin or member, or deletes them).
- A trigger stamps `updated_at` / `updated_by` and stops a record being moved to another family.
- Storage policies allow a file path only if its first folder is a family the user belongs to.
- Personal preferences (theme, date format, notification choices) are **not** shared; they stay on each device.

### Sync

`js/core/sync.js` keeps the store and the cloud in step without the pages knowing:

1. **Open:** the cached copy renders at once; `data.load()` fetches the family; unsent local changes in the outbox are merged on top; `store.hydrate()` replaces the state.
2. **Local changes:** after any store event that isn't `remote`, sync diffs every record against a *shadow* of what the server last confirmed (object identity first, JSON only when the object changed) and upserts the differences in one request, 400 ms later. This catches every kind of write (add, edit, delete, batch, import, clear) with no changes to the pages.
3. **Shared settings** changes are sent to `families.settings`.
4. **Live updates:** a Realtime channel per family delivers other people's record, settings and membership changes, applied with `applyRemote()`. A save echoing back, or an older version arriving after a newer local edit, is ignored.
5. **Offline:** unsent keys are kept in `kinnest.outbox.<user>.<family>`, so they survive a reload; they're pushed when the browser comes back online, after a full refresh. Conflicts are per record, latest save wins.
6. **Lost access:** if you're removed or the family is deleted, a dialog explains, the cache is deleted and you're taken back to family set-up.

The top bar shows the state (Synced, Saving…, Offline, Not synced). Signing out sends anything pending first (or warns if it can't), then removes the family's cache and cached files from the device.

### Email links

Confirmation and password-reset emails link back to the page Kinnest is served from. `backend-supabase.js` reads the token from the URL hash before the router starts, then replaces the hash with `#/dashboard`. Supabase must list that address under its redirect URLs.

### Mock backend

`js/dev/mock-backend.js` implements the same interface with `localStorage` as the "server" (`kinnest.mock.db`), `sessionStorage` for the signed-in person (so each tab can be someone different), a `BroadcastChannel` for live updates and IndexedDB for files. It applies the same permission rules as the SQL. It only loads on `localhost` with `?mock-backend=on`.

## Styling and theming

- All colours, type sizes, spacing, radii and shadows are CSS custom properties in `css/tokens.css`. Dark mode overrides the tokens under `[data-theme="dark"]`; components never hard-code colours.
- Brand: terracotta primary, warm neutrals, and sage, ochre, slate and rose for status and member colours. Fonts: **Fraunces** for headings and numbers, **DM Sans** for everything else. See [BRANDING.md](BRANDING.md).
- Icons are an inline SVG set in `js/core/icons.js` (stroke icons on a 24 px grid).
- Layout is mobile-first with breakpoints for phone, tablet and desktop; the sidebar becomes a drawer on small screens.

## Accessibility

- Text contrast meets WCAG 2.1 AA in both themes (values are listed in [BRANDING.md](BRANDING.md)).
- Landmarks, a skip link, one `h1` per page and a logical heading outline; hidden headings label sections that are visually obvious.
- Every control has an accessible name; icon-only buttons carry labels; toggles use `aria-pressed`; tabs and menus follow ARIA patterns.
- Toasts and form errors use live regions.
- Small controls get an enlarged hit area on touch screens.
- `prefers-reduced-motion` turns off animation; a `forced-colors` block keeps controls, focus and chart bars visible in Windows High Contrast.
- Colour is never the only signal: status has text and an icon, and calendar items have an icon per type.

## Testing

Tests use **Node's built-in test runner**, so there is nothing to install.

```bash
npm test          # or: node --test tests/
```

| Suite | Covers |
|---|---|
| `tests/format.test.js` | Date parsing and rejection of impossible dates, adding days, repeat maths (including month-end anchoring), next occurrence of yearly dates (including 29 February), money formatting with unknown currencies |
| `tests/store.test.js` | Add, update, remove, restore, batch; normalisation of bad dates, times, options and negative numbers; settings validation; import validation; corrupted-data recovery; HomeHub migration |
| `tests/logic.test.js` | Selectors and the agenda: budget maths, overdue tasks, refills, low stock, upcoming dates, member filtering |

`tests/setup.js` provides an in-memory `localStorage` and a minimal `window`, so the browser modules run unchanged in Node. Node runs each test file in its own process, so suites don't share state.

Family accounts were tested end to end against a **real Supabase project**, with two separate browsers as two people: sign-up, creating a family, records reaching the database, invite links, joining, live sync of adds, edits, deletes and shared settings (about one second), a document uploaded by one person and opened by the other, the database refusing a member's admin actions and another family's data, offline changes sent on reconnect, a role change reaching the other person live, removing someone, and signing out and back in. The test accounts were deleted afterwards. The same flows, plus more edge cases, were tested against the mock backend with two tabs acting as two people: sign-up validation, creating a family, the invite dialog, joining by link, "which one is you?", live add / edit / delete and shared settings in both directions, personal settings staying personal, offline changes and the outbox surviving a reload, role changes, members being refused admin actions, removing someone, document files uploaded by one person and opened by another, sign-out removing the local copy, wrong passwords, password reset, bringing browser data into a new family, deleting a family, demo mode, and the phone layout.

The UI was also tested by hand in the browser at phone, tablet and desktop sizes in both themes: every module's add, edit, validate, delete and undo cycle, repeats, cross-module links, search, notifications, settings, backup validation, storage-full handling, cross-tab sync, very long text and empty states.

## Browser support

A current version of Chrome, Edge, Firefox or Safari. Kinnest relies on ES modules, dynamic `import()`, IndexedDB, CSS custom properties, `:has()` and `color-mix()`.

## Known limitations

- **Without accounts, single device and browser.** Use backup and restore to move data, or connect [family accounts](#family-accounts).
- Accounts use email and password only; there is no social sign-in yet.
- The live project has **Confirm email** turned off and uses Supabase's built-in email sender, which only delivers to the project's team and a few messages an hour. Until a custom SMTP service is added, email addresses aren't verified and password-reset emails don't reach most people.
- Deleted records stay as soft-delete markers (`deleted = true`, `data = {}`) so offline devices learn about the deletion; there is no clean-up job for old markers yet.
- Invite codes are 10 characters and checked by the database; anyone holding a valid code can join until it expires (7 days), is used 20 times or is revoked.
- Everyone in a family can edit everything; roles control who manages access, not who can edit which records.
- Sync conflicts are resolved per record (the latest save wins), not per field.
- Free Supabase projects pause after a week without use and must be restored from the dashboard. The free plan has no restorable backups, so families should export a backup now and then.
- Auth is rate-limited by Supabase (for example sign-ups and password-reset emails per hour), which a busy family on one network could hit.
- Document files are not included in backups.
- Reminder alerts only fire while a Kinnest tab is open; there is no push service.
- No offline install: there is no service worker, and the web fonts come from Google Fonts (the app falls back to system fonts if they can't load).
- `localStorage` holds roughly 5 MB of records, which is years of typical family use; photos are resized before saving to keep this down.
