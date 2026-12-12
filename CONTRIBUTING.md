# Contributing to Kinnest

Thanks for your interest in Kinnest. The project is **not open source** at the moment (see [LICENSE](LICENSE)), so code contributions aren't being accepted. Bug reports, accessibility problems and feature ideas are very welcome as issues.

The rest of this guide documents how the project is developed, so the code stays consistent.

## Before you start

- **Bugs:** open an issue with the steps to reproduce, what you expected, what happened, and your browser and screen size. A screenshot helps.
- **Features:** open an issue describing the problem it would solve. Check it fits the project's scope first (see [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md)).
- **Never include real personal data** (names, phone numbers, documents, backups of your family's data) in issues, screenshots or test fixtures.

## Set up

```bash
git clone https://github.com/kashmalafarooq/kinnest.git
cd kinnest
python tools/serve.py     # http://localhost:5173
npm test                  # Node 18+
```

There are no dependencies to install. See [INSTALLATION.md](INSTALLATION.md) for details.

## Development workflow

1. Create a branch from `main`: `git checkout -b fix/grocery-total-rounding`.
2. Keep each change focused: one fix or feature at a time.
3. Run `npm test` and check the change in the browser (see the checklist below).
4. Describe **what** changed, **why**, and **how it was tested**, with before and after screenshots for visual changes.

## Code guidelines

Read [TECHNICAL_DOCUMENTATION.md](TECHNICAL_DOCUMENTATION.md) first; it explains the patterns below.

**JavaScript**
- Vanilla ES modules. **No frameworks, bundlers or runtime dependencies**; that's a deliberate project choice.
- Read and write data only through `js/core/store.js`. Never touch `localStorage` directly from a page.
- Put anything computed from the data (totals, warnings, "is overdue") in `js/core/selectors.js` or `agenda.js` as a pure function, so every screen agrees.
- Render with the `html` tagged template. Use `raw()` only for markup you built yourself, **never** for user-entered text.
- Pages return a cleanup function that removes every listener and subscription they added.
- Link records with `linkType` + `linkId`; don't copy data between modules.
- If you add a field, add its default to `RECORD_DEFAULTS` and, if it's a date, time, option or number, its rule in the store's validation.

**CSS**
- Use the tokens in `css/tokens.css`: no raw colours, font sizes or spacing values in components.
- Check both light and dark themes.
- Follow [BRANDING.md](BRANDING.md): warm neutrals and terracotta; no purple, neon colours or heavy gradients.

**Writing**
- Plain, friendly English in British spelling ("organise", "colour"), sentence case for headings and buttons.
- Say what happened and what to do next in errors: "Add a start time too", not "Invalid input".
- Don't promise what the app doesn't do (sync, sharing, offline install, medical advice).

**Tests**
- Add or update tests in `tests/` for changes to `format.js`, `store.js`, `selectors.js` or `agenda.js`.
- Tests run on Node's built-in runner; please don't add test frameworks.

## Checklist for UI changes

- [ ] Works at phone (375 px), tablet (768 px) and desktop widths, with no horizontal scrolling.
- [ ] Works in light and dark themes, with text contrast of at least 4.5 : 1.
- [ ] Usable with the keyboard alone, with a visible focus ring.
- [ ] Every control has an accessible name; icon-only buttons have a label.
- [ ] Empty, long-text and error states look right.
- [ ] No errors in the browser console.
- [ ] Respects reduced motion.

## Commit messages

Use the imperative mood and keep the first line under about 70 characters:

```
Fix monthly repeats drifting after February
Add CSV export to expenses
Docs: explain backup limits in INSTALLATION
```

Explain the *why* in the body when it isn't obvious.

## License

Kinnest is © 2026 Kashmala Farooq, all rights reserved. Please don't open pull requests unless you've been invited to; if that changes, this guide will say how contributions are licensed.
