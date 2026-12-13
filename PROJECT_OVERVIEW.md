# Project overview

## The problem

Every household runs on a lot of small, shared information: what to buy, what was spent, who is picking up whom, whose turn it is to do the dishes, when the medicine runs out, when the passport expires, and the plumber's number. In most families this lives in a mix of group chats, notes apps, a paper calendar on the fridge and one person's memory. Things get missed, and the work of remembering falls unevenly.

General productivity tools don't fit well. They are built for individuals or teams at work, with projects, sprints and permissions, not for a family where a nine-year-old and a grandparent both need to understand the screen.

## The idea

**Kinnest** is a single, calm place for the whole household. It brings twelve everyday areas into one workspace and connects them so information flows instead of being copied:

- Running low on detergent → it's on the shopping list → ticking it off restocks the cupboard.
- A doctor's appointment, a birthday, a chore due date and a reminder all appear on one family calendar.
- Open any family member to see their week, their tasks, their medicines and their documents.

The name combines *kin* (family) and *nest* (home): where your family comes together.

## Who it's for

- **The household organiser** who currently keeps everything in their head and wants to share the load.
- **Families with children** who need to divide chores fairly and keep school dates in view.
- **Families caring for an older relative** who need to track medicines, refills and appointments.
- **Anyone who wants privacy**: Kinnest works fully without an account, with nothing leaving the device. Families who want to share can create an account whose data only their members can read.

## Goals

1. **Cover the real household, not a demo of one.** Twelve modules that each do their job properly, not twelve placeholders.
2. **Connect the modules** so each piece of information is entered once and appears wherever it matters.
3. **Be understandable at a glance** by anyone in the family, on a phone or a laptop.
4. **Be trustworthy** with sensitive information: private by default, honest about its limits, and hard to break.
5. **Show professional front-end engineering** without leaning on a framework: architecture, accessibility, testing and design system included.

## Design principles

| Principle | In practice |
|---|---|
| **Warm, not clinical** | Terracotta, cream and soft browns; a serif display face; friendly, plain-English copy. No neon, no purple, no childish illustrations. |
| **Calm over busy** | One primary action per page, generous spacing, and colour used for meaning (status, people) rather than decoration. |
| **Show what needs attention** | The dashboard leads with today and with problems (overdue, running low, over budget), not with vanity numbers. |
| **Never lose work** | Validation explains what to fix, deletes can be undone, and corrupted or imported data is repaired rather than rejected outright. |
| **Accessible by default** | WCAG AA contrast in both themes, keyboard access everywhere, labelled controls, large touch targets, reduced motion respected. |
| **Honest** | Kinnest says plainly where data is kept (this device, or the family's cloud space), shows whether changes have synced, and says it is not medical or financial advice. |

## Scope

**In scope:** a complete web application with demo data, local persistence, backup and restore, responsive light and dark themes, and optional family accounts: sign-up, invites, roles and live sync between family members' devices, secured by database rules.

**Deliberately out of scope (for now):**

- Push notifications when the app is closed (they need a service worker and a server).
- Bank integrations or payments.

## Technical approach

Kinnest is written in vanilla JavaScript with ES modules, with no framework and no build step. Family accounts use Supabase (Postgres with row-level security, Auth, Storage and Realtime) behind a small sync layer, so the pages work the same with or without an account. That keeps it small, fast to load and easy to read, and it demonstrates the fundamentals frameworks usually hide: routing, state management, rendering, accessibility and data integrity. See [TECHNICAL_DOCUMENTATION.md](TECHNICAL_DOCUMENTATION.md).

## How it was built

The project grew from a simple prototype called *HomeHub* and was rebuilt in phases:

| Phase | Focus |
|---|---|
| A | Brand naming: name ideas, screening and the decision to use *Kinnest* ([BRANDING.md](BRANDING.md)) |
| B | Visual identity and design system: logo, palette, typography, icons, components |
| C | Application shell, data layer and the core modules |
| D | Remaining modules, dashboard and charts |
| E | Connecting the modules through shared data |
| F | UI refinement, accessibility and responsive polish |
| G | Functional testing, automated tests and bug fixes |
| H | Documentation and repository preparation |
| I | Family accounts: sign-up and sign-in, families, invites and roles, live sync, offline changes, cloud document storage |

Data saved by the original HomeHub prototype is migrated automatically the first time Kinnest opens in the same browser.

## Status

Feature-complete, with automated tests for the core logic and end-to-end tests of the account flows against a real Supabase project and a development backend. Family accounts need a Supabase project to be connected before they appear (see [INSTALLATION.md](INSTALLATION.md#family-accounts-optional)). Live at **https://kashmalafarooq.github.io/Kinnest/** (GitHub Pages), with family accounts connected.
