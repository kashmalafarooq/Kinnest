# Features

Everything below is implemented and working in the current version. Kinnest opens with a sample family so each feature can be tried straight away.

**Contents:** [Everywhere](#everywhere) · [Dashboard](#dashboard) · [Groceries](#groceries) · [Expenses](#expenses) · [Household inventory](#household-inventory) · [Family calendar](#family-calendar) · [Chores & tasks](#chores--tasks) · [Reminders](#reminders) · [Important dates](#important-dates) · [Medicine & appointments](#medicine--appointments) · [Documents](#documents) · [Emergency contacts](#emergency-contacts) · [Family members](#family-members) · [Family updates](#family-updates) · [Settings](#settings) · [Family accounts](#family-accounts) · [How the modules connect](#how-the-modules-connect) · [Accessibility](#accessibility)

---

## Everywhere

- **Global search** (<kbd>Ctrl</kbd>+<kbd>K</kbd> or <kbd>⌘</kbd>+<kbd>K</kbd>) across every module, grouped by type; arrow keys and <kbd>Enter</kbd> open the result and highlight it on its page.
- **Notification centre** under the bell: overdue chores, missed reminders, upcoming appointments, refills, low stock, budget warnings, birthdays and expiring documents, most urgent first. Items can be dismissed; each type can be turned off in Settings.
- **Sidebar** grouped into Home, Plan, Care and Family, with live counts (items to buy, refills, overdue chores). It collapses on desktop and becomes a drawer on phones.
- **Light, dark or match-device theme.** Dark mode uses its own tuned colours, not an inverted palette.
- **Undo** on deletes and completions, via the confirmation toast.
- **Forms** that validate as you go, explain what to fix and move focus to the first problem.
- **Responsive** from a 375 px phone to a wide desktop.

## Dashboard

- Time-of-day greeting for the signed-in family member.
- **Quick add** menu: grocery item, expense, task, event or reminder from anywhere on the dashboard.
- Summary cards: spending against this month's budget, the shopping list, open tasks, and what's coming up this week.
- **Today:** the day's tasks, reminders, events, appointments and birthdays in time order. Tasks and reminders can be ticked off right there.
- **Needs attention:** refills, budget warnings, low stock and expiring documents, each linking to the place to fix it.
- **Monthly spending** chart (last six months against the budget line) and **Where it went** by category. Both charts have hover/focus tooltips and a data-table view.
- **Coming up** (next 14 days), recent **family updates**, and the **family strip**, which opens each member's profile.

## Groceries

- Add items with quantity, unit, aisle, estimated price and notes; record who added them.
- List grouped by aisle (or sorted by name, price or recently added), filtered by To buy / Bought, aisle, and search.
- Tick items off as they go in the basket; progress and the remaining estimated cost update live.
- **Log as expense:** turns the bought items into one pre-filled expense (title, total, category, item names). Logged items are marked and link to that expense.
- **Clear purchased**, with a warning if some bought items haven't been logged as an expense yet.
- Items added from Inventory or Medicine show where they came from ("Restocks Laundry detergent", "Refill for Amlodipine").

## Expenses

- Record title, amount, category, date, payment method, who paid and notes.
- Browse month by month: spent this month, change versus last month, what's left of the budget, and the biggest category.
- **Where it went:** spending per category; select a category to filter the list.
- Search, filter by category, sort (newest, oldest, highest, lowest).
- Set the **monthly budget**; warnings at 80 % and when it's exceeded.
- **Export CSV** of the month's expenses (opens in Excel or Google Sheets).
- Custom categories are remembered for next time.

## Household inventory

- Track supplies, appliances and tools with category, quantity, unit, minimum quantity, location, purchase date, condition and notes.
- Adjust quantities with − / + steppers.
- **Low-stock** warnings when an item reaches its minimum, and a **Needs attention** filter for low or worn items.
- **Add to list** puts a low item on the shopping list with a sensible quantity and aisle (never twice); the item then shows "On the list".
- Group by category or location, or sort by name or lowest stock.

## Family calendar

- **Month, week and day** views with Today / previous / next navigation.
- Events with date, all-day or start/end time, category (Family, School, Work, Health, Sports, Errands, Social, Other), location, people and description.
- **Also show** toggles for **appointments, birthdays & dates, tasks due and reminders**, read live from their own modules and shown in their own colours. The choice is remembered.
- **Filter by person** to see one family member's schedule.
- Event details dialog with edit, delete and **Remind me**; linked items open in their own module.
- Add an event on any day straight from the grid.

## Chores & tasks

- Chores (recurring housework) and one-off tasks, with priority, due date, details and one or more people.
- **Repeats** daily, weekly or monthly. Completing a repeating task schedules the next one; a task due on the 31st stays on the last day of shorter months and returns to the 31st afterwards.
- **Workload strip:** open and overdue counts per person; select someone to see only their tasks.
- Filters for To do / Overdue / Done / All, chores or tasks, and sorting by due date, priority or recently added.
- Overdue and due-today states are highlighted; completed tasks can be reopened.

## Reminders

- Reminders with date, optional time, category, people, notes and repeat.
- Grouped into **Missed, Today, Tomorrow, This week and Later**, plus **No date set** for undated ones.
- **Snooze** (in an hour, this evening, tomorrow morning, next week).
- **Alerts:** an in-app toast when a reminder is due, plus an optional browser notification while Kinnest is open in a tab, with a test button.
- Reminders created with **Remind me** elsewhere link back to what they're for.

## Important dates

- Birthdays, anniversaries, occasions, holidays and one-time events, yearly or once.
- **Member birthdays appear automatically** from their profiles (never duplicated).
- Countdown cards for what's next; age turning or anniversary number shown ("Turns 15", "18th anniversary").
- 29 February dates fall on 28 February in other years.
- **Remind me** sets a reminder a few days before.

## Medicine & appointments

**Medicines**
- Name, dosage, frequency, who it's for, start and end dates, stock, refill threshold, refill date and notes.
- **Dose taken** lowers the stock; **Restock** adds to it; a medicine can be marked as not currently taken and resumed later.
- **Refill warnings** when stock reaches the threshold or the refill date is near, with **Add to list** to put a refill on the shopping list.

**Appointments**
- Title, doctor, specialty, hospital, address, phone, date, time, who it's for and notes.
- Status: upcoming, done or cancelled; appointments in the past prompt you to mark them done.
- **Remind me** before an upcoming visit.

A visible note reminds users that Kinnest is an organiser, not medical advice.

## Documents

- Save details of important papers (title, category, who it belongs to, notes, expiry date) and optionally **attach the file**: PDF, images, text, Word or Excel, up to 10 MB each.
- Files are stored privately in the browser (IndexedDB); **preview** PDFs and images in the app, or download them.
- **Expiring** filter and warnings 30 days before expiry, with **Remind me** to set a renewal reminder.
- Filter by category, person or "no file", search, and sort.
- Shows how much browser storage the files use.

## Emergency contacts

- Name, relationship, group (Emergency services, Medical, Family, Neighbours, School, Work, Utilities & repairs, Other, or your own), two phone numbers, address and notes.
- **Tap to call** on a phone or **copy the number**, and a **quick-call bar** for the people you ring most (emergency services first).
- Group filters and search.

## Family members

- Profiles with name, relation, colour, optional photo (resized in the browser), phone, email, birthday and notes.
- Cards show age, the next birthday and quick links to the person's tasks, week and medicines.
- **Profile view:** their next two weeks, open tasks, medicines, documents and what they paid this month, each linking to the module filtered to them.
- Removing a member explains exactly what will be unassigned, then detaches them everywhere in one step; their records are kept.

## Family updates

- A family noticeboard: post a title and message, mark it **important**, **pin** it to the top, edit or delete.
- Filter by all, important or pinned.
- **Recent activity** feed of changes across Kinnest; each entry links to its module.

## Settings

- **Profile & family:** your name, which family member you are, family name.
- **Preferences:** currency (9 options), date format (5), 12- or 24-hour clock, week starting Monday or Sunday, monthly budget, appearance.
- **Notifications:** browser alerts on/off with a test, and which types appear in the notification centre; restore dismissed notifications.
- **Data & storage:** how much space Kinnest uses; **export** a JSON backup and **import** one (validated first, with a summary before replacing); **clear data** to start your own family; **load demo** to bring the sample family back. Signed in, import and clear are for admins and apply to the whole family.
- **Family & account** (when accounts are on): see below.

## Family accounts

Available once a Supabase project is connected ([how](INSTALLATION.md#family-accounts-optional)). Without one, Kinnest works as before, saving to the browser.

- **Sign up and sign in** with email and password, with show-password, clear error messages and email confirmation. **Forgot password** sends a reset link; the link opens a "choose a new password" screen.
- **Explore the demo family** without an account; a **Sign up** button and the dashboard banner lead to a real account when you're ready.
- **Start a family space** (you become its owner) and optionally **bring along what you'd saved in this browser**. You're added as the family's first member.
- **Invite people** with a link or a code: copy it, or share it through the device's share sheet, WhatsApp or email. Invites can be for a member or an admin, last 7 days, work for up to 20 people and can be revoked.
- **Join a family** from an invite link (it survives signing up) or by typing the code. After joining, Kinnest asks **"Which one is you?"** to link your login to a member profile, or adds you.
- **Live sync:** everyone's changes appear on every device within a second or two, including shared settings such as the family name, currency and budget. Theme, date format and notification choices stay personal.
- **Works offline:** changes are kept on the device, shown as *Offline* in the top bar, and sent when you reconnect, even after closing the tab.
- **Roles:** the owner and admins invite people, change roles and remove people; everyone can see and edit the family's records. A person who is removed is told straight away and their copy is wiped from the device.
- **Document files** are stored in the family's private cloud folder, so a file uploaded on one phone opens on another.
- **Several families:** belong to up to five (for example your own household and your parents'), and switch from the profile menu.
- **Your account:** change password, sign out (removes the family's copy from the device), leave a family, delete a family (owner) or delete your account.

| Create an account | Invite your family |
|---|---|
| ![Sign-up form with name, email and password](docs/screenshots/sign-up.png) | ![Invite dialog with a link, a code and share buttons](docs/screenshots/invite.png) |
| **Join from an invite link** | **"Which one is you?" after joining** |
| ![Card offering to join The Rahman Family](docs/screenshots/join-invite.png) | ![Dialog asking the new person to pick their member profile or add themselves](docs/screenshots/who-are-you.png) |

![Settings, Family & account, with people, roles and open invites](docs/screenshots/family-account.png)

## How the modules connect

| From | To | What happens |
|---|---|---|
| Inventory (low stock) | Groceries | Add to list once; buying it adds the quantity back to stock, unticking takes it away again |
| Medicine (refill) | Groceries | Add a refill to the list; buying it offers to update the medicine's stock |
| Groceries (bought) | Expenses | Log all bought items as one pre-filled expense |
| Events, appointments, dates, documents | Reminders | **Remind me** pre-fills a sensible date and links back to the source |
| Appointments, birthdays & dates, tasks, reminders | Calendar | Shown as layers you can toggle and filter by person |
| Every module | Member profile | One person's schedule, tasks, medicines, documents and spending |
| Every module | Dashboard, search, notifications | Built from the same shared data, so numbers always agree |
| Activity feed | Every module | Each entry opens the page it came from |

Links are looked up live, never copied: renaming the source updates every link, and deleting it hides the link instead of leaving a broken one.

## Accessibility

- WCAG 2.1 AA text contrast in light and dark themes (checked automatically on every page).
- Every action works with the keyboard; dialogs trap focus, close with <kbd>Esc</kbd> and return focus to where you were.
- Skip link, landmarks, a logical heading outline and labelled controls for screen readers; live regions announce results and toasts.
- Touch targets of about 40 px for small controls on phones.
- Respects **reduce motion**, and stays usable in **Windows High Contrast** mode.
- Charts have text alternatives and a data-table view; colour is never the only signal.
