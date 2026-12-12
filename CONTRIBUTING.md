# Contributing to Kinnest

Thanks for your interest in improving Kinnest. Bug reports, accessibility fixes, documentation and focused feature ideas are all welcome.

## Before you start

- **Bugs:** open an issue with the steps to reproduce, what you expected, what happened, and your browser and screen size. A screenshot helps.
- **Features:** open an issue to discuss the idea before writing code, so effort isn't wasted on something that doesn't fit the project's scope (see [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md)).
- **Never include real personal data** (names, phone numbers, documents, backups of your family's data) in issues, screenshots or test fixtures.

## Set up

```bash
git clone https://github.com/kashmalafarooq/kinnest.git
cd kinnest
python tools/serve.py     # http://localhost:5173
npm test                  # Node 18+
```

There are no dependencies to install. See [INSTALLATION.md](INSTALLATION.md) for details.

## Making a change

1. Create a branch from `main`: `git checkout -b fix/grocery-total-rounding`.
2. Keep the change focused: one fix or feature per pull request.
3. Run `npm test` and check the change in the browser (see the checklist below).
4. Open a pull request describing **what** changed, **why**, and **how you tested it**, with before and after screenshots for visual changes.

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

By contributing, you agree that your contributions are licensed under the project's [MIT License](LICENSE).
