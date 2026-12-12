/**
 * Expenses: household spending, tracked month by month against a budget.
 */

import { html, render as paint, debounce, matches, sortBy, sum } from "../core/utils.js";
import { money, todayISO, formatDateShort, currentMonthKey, formatMonthKey, monthKey } from "../core/format.js";
import * as store from "../core/store.js";
import { budgetStats, expensesInMonth, spendByCategory, memberById } from "../core/selectors.js";
import { setParams } from "../core/router.js";
import { formModal } from "../ui/form.js";
import { toast } from "../ui/toast.js";
import { pageHeader, emptyState, statCard, searchInput, avatar, memberOptions, focusRecord, ic } from "../ui/components.js";
import { delegate, combine, actorName, currentMemberId, deleteWithUndo, rememberCategory, toolbarSelect, iconButton, resultCount, downloadCSV } from "../ui/kit.js";

export const PAYMENT_METHODS = ["Cash", "Debit card", "Credit card", "Bank transfer", "Mobile wallet", "Other"];

export function openExpenseForm(record = null, defaults = {}, { onSaved, intro = null } = {}) {
  const settings = store.getSettings();
  formModal({
    title: record ? "Edit expense" : "Add expense",
    submitLabel: record ? "Save changes" : "Add expense",
    intro,
    values: record ?? { date: todayISO(), paymentMethod: "Cash", memberId: currentMemberId(), category: settings.expenseCategories[0], ...defaults },
    fields: [
      { name: "title", label: "What was it for?", required: true, maxLength: 80, placeholder: "e.g. Electricity bill", autofocus: true, span: "full" },
      { name: "amount", label: "Amount", type: "money", required: true, min: 0.01, blankZero: true, placeholder: "0" },
      { name: "date", label: "Date", type: "date", required: true, validate: (v) => (v > todayISO() ? "Expenses can't be in the future. Use Reminders for upcoming bills." : "") },
      { name: "category", label: "Category", type: "combo", options: settings.expenseCategories, required: true, maxLength: 40 },
      { name: "paymentMethod", label: "Paid with", type: "select", options: PAYMENT_METHODS },
      { name: "memberId", label: "Paid by", type: "member", options: memberOptions(store.all("members")) },
      { name: "description", label: "Notes", type: "textarea", rows: 2, maxLength: 300, placeholder: "Optional details" },
    ],
    onSubmit: (v) => {
      rememberCategory("expenseCategories", v.category);
      if (record) {
        store.update("expenses", record.id, v);
        toast.success("Expense updated.");
      } else {
        const saved = store.add("expenses", v, { activity: `${actorName()} logged ${v.title} · ${money(v.amount)}`, icon: "expenses" });
        onSaved?.(saved);
        const b = budgetStats(store.getState(), monthKey(v.date));
        const note = monthKey(v.date) === currentMonthKey() && b.level === "over" ? " You're now over this month's budget."
          : monthKey(v.date) === currentMonthKey() && b.level === "warning" ? ` ${Math.round(b.ratio * 100)}% of this month's budget is used.` : "";
        toast[b.level === "over" ? "warning" : "success"](`${money(v.amount)} for ${v.title} saved.${note}`, { title: "Expense added" });
      }
    },
  });
}

export function openBudgetForm() {
  formModal({
    title: "Monthly budget",
    description: "Kinnest warns you at 80% and when spending goes over. Set 0 to turn budget tracking off.",
    size: "sm",
    values: { monthlyBudget: store.getSettings().monthlyBudget },
    fields: [{ name: "monthlyBudget", label: "Budget per month", type: "money", min: 0, required: true, span: "full" }],
    onSubmit: (v) => {
      store.updateSettings({ monthlyBudget: v.monthlyBudget });
      toast.success(v.monthlyBudget ? `Budget set to ${money(v.monthlyBudget)} a month.` : "Budget tracking turned off.");
    },
  });
}

const shiftMonth = (key, delta) => {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export function render({ el, params }) {
  const ui = {
    month: /^\d{4}-\d{2}$/.test(params.month ?? "") ? params.month : currentMonthKey(),
    q: "",
    category: "all",
    sort: "newest",
  };

  paint(el, html`
    ${pageHeader({
      title: "Household expenses",
      description: "Track spending against your monthly budget and see where the money goes.",
      actions: html`
        <button type="button" class="btn btn--secondary" data-action="budget">${ic("settings")}Budget</button>
        <button type="button" class="btn btn--primary" data-action="add">${ic("plus")}Add expense</button>`,
    })}
    <div class="month-nav" data-region="month"></div>
    <section class="stats-grid" data-region="stats" aria-label="Spending summary"></section>
    <div class="page-columns">
      <div>
        <div class="toolbar">
          ${searchInput("Search expenses…")}
          <div data-region="category"></div>
          ${toolbarSelect("sort", "Sort by", [
            { value: "newest", label: "Newest first" },
            { value: "oldest", label: "Oldest first" },
            { value: "highest", label: "Highest amount" },
            { value: "lowest", label: "Lowest amount" },
          ], ui.sort)}
          <span class="toolbar__spacer"></span>
          <button type="button" class="btn btn--ghost btn--sm" data-action="csv">${ic("download", "icon--sm")}Export CSV</button>
        </div>
        <div data-region="list"></div>
      </div>
      <aside class="card" data-region="breakdown" aria-label="Spending by category"></aside>
    </div>`);

  const $ = (r) => el.querySelector(`[data-region="${r}"]`);

  const monthItems = () => expensesInMonth(store.getState(), ui.month);
  function filtered() {
    let items = monthItems();
    if (ui.category !== "all") items = items.filter((e) => e.category === ui.category);
    if (ui.q) items = items.filter((e) => matches(`${e.title} ${e.category} ${e.description} ${e.paymentMethod}`, ui.q));
    const key = { newest: [(e) => `${e.date}${e.createdAt}`, "desc"], oldest: [(e) => `${e.date}${e.createdAt}`, "asc"], highest: [(e) => e.amount, "desc"], lowest: [(e) => e.amount, "asc"] }[ui.sort];
    return sortBy(items, ...key);
  }

  function draw() {
    const state = store.getState();
    const isCurrent = ui.month === currentMonthKey();
    const b = budgetStats(state, ui.month);
    const items = monthItems();
    const prev = sum(expensesInMonth(state, shiftMonth(ui.month, -1)), (e) => e.amount);
    const cats = spendByCategory(state, ui.month);

    paint($("month"), html`
      <button type="button" class="btn btn--secondary btn--icon btn--sm" data-action="prev" aria-label="Previous month">${ic("chevron-left", "icon--sm")}</button>
      <h2 class="month-nav__label" aria-live="polite">${formatMonthKey(ui.month)}</h2>
      <button type="button" class="btn btn--secondary btn--icon btn--sm" data-action="next" aria-label="Next month" ${isCurrent ? html`disabled` : ""}>${ic("chevron-right", "icon--sm")}</button>
      ${isCurrent ? "" : html`<button type="button" class="btn btn--ghost btn--sm" data-action="this-month">Back to this month</button>`}`);

    const change = prev ? (b.spent - prev) / prev : null;
    const tone = b.level === "over" ? "danger" : b.level === "warning" ? "warning" : "success";
    paint($("stats"), html`
      ${statCard({ label: isCurrent ? "Spent this month" : "Spent", value: money(b.spent), iconName: "expenses",
        meta: change === null ? `${items.length} ${items.length === 1 ? "expense" : "expenses"}` : `${change >= 0 ? "↑" : "↓"} ${Math.abs(Math.round(change * 100))}% vs ${formatMonthKey(shiftMonth(ui.month, -1)).split(" ")[0]}` })}
      ${b.budget > 0
        ? statCard({ label: b.remaining >= 0 ? "Left in budget" : "Over budget", value: money(Math.abs(b.remaining)), iconName: b.level === "ok" ? "check" : "alert",
            tone: b.level === "ok" ? "sage" : b.level === "warning" ? "ochre" : "brick", progress: Math.min(1, b.ratio), progressTone: tone, meta: `${Math.round(b.ratio * 100)}% of ${money(b.budget)}` })
        : statCard({ label: "Budget", value: "Not set", iconName: "settings", tone: "slate", meta: "Set a monthly budget to get warnings" })}
      ${statCard({ label: "Biggest category", value: cats[0] ? cats[0].category : "—", iconName: "trend", tone: "slate", meta: cats[0] ? `${money(cats[0].total)} · ${Math.round((cats[0].total / (b.spent || 1)) * 100)}% of spending` : "No spending yet" })}`);

    const categories = [...new Set([...state.settings.expenseCategories, ...items.map((e) => e.category)])];
    if (ui.category !== "all" && !categories.includes(ui.category)) ui.category = "all";
    paint($("category"), toolbarSelect("category", "Filter by category", [{ value: "all", label: "All categories" }, ...categories.map((c) => ({ value: c, label: c }))], ui.category));

    // Category breakdown
    paint($("breakdown"), html`
      <header class="card__header"><div><h2 class="card__title">Where it went</h2><p class="card__subtitle">${formatMonthKey(ui.month)}</p></div></header>
      ${cats.length ? html`<div class="bars">
        ${cats.map((c) => html`
          <button type="button" class="bar-row bar-row--button ${ui.category === c.category ? "is-active" : ""}" data-cat="${c.category}" aria-pressed="${String(ui.category === c.category)}">
            <span class="bar-row__top">
              <span class="bar-row__label">${c.category}</span>
              <span class="bar-row__value">${money(c.total)} · ${Math.round((c.total / b.spent) * 100)}%</span>
            </span>
            <span class="bar-row__track"><span class="bar-row__fill" style="width:${Math.max(2, (c.total / cats[0].total) * 100)}%"></span></span>
          </button>`)}
      </div>
      <p class="text-xs text-muted breakdown__hint">Select a category to filter the list.</p>`
      : html`<p class="text-sm text-muted">No expenses recorded for this month.</p>`}`);

    // List
    const list = filtered();
    if (!items.length) {
      paint($("list"), html`<div class="card">${emptyState({ icon: "expenses", title: `No expenses in ${formatMonthKey(ui.month)}`, message: isCurrent ? "Log bills, shopping and other spending to see where the money goes." : "Nothing was recorded for this month.", action: isCurrent ? { id: "add", label: "Add an expense", icon: "plus" } : null })}</div>`);
      return;
    }
    if (!list.length) {
      paint($("list"), html`<div class="card">${emptyState({ icon: "search", title: "No matching expenses", message: "Try a different search or category.", action: { id: "reset", label: "Clear filters", variant: "btn--secondary" }, compact: true })}</div>`);
      return;
    }
    paint($("list"), html`
      ${resultCount(list.length, items.length, "expenses")}
      <div class="card card--list">
        <ul class="list" role="list">
          ${list.map((e) => {
            const who = memberById(state, e.memberId);
            return html`<li class="list-item" data-id="${e.id}">
              <span class="list-item__lead">${who ? avatar(who, "sm") : html`<span class="icon-badge">${ic("expenses", "icon--sm")}</span>`}</span>
              <div class="list-item__main">
                <p class="list-item__title">${e.title}</p>
                <p class="list-item__meta"><span>${formatDateShort(e.date)}</span><span class="meta-sep"></span><span>${e.category}</span><span class="meta-sep"></span><span>${e.paymentMethod}</span>${e.description ? html`<span class="meta-sep"></span><span>${e.description}</span>` : ""}</p>
              </div>
              <span class="list-item__amount numeric">${money(e.amount)}</span>
              <div class="list-item__actions">
                ${iconButton("edit", `Edit ${e.title}`, 'data-action="edit"')}
                ${iconButton("trash", `Delete ${e.title}`, 'data-action="delete"')}
              </div>
            </li>`;
          })}
        </ul>
        <footer class="list-total"><span>Total${list.length !== items.length ? " (filtered)" : ""}</span><strong class="numeric">${money(sum(list, (e) => e.amount))}</strong></footer>
      </div>`);
  }

  const setSearch = debounce((v) => { ui.q = v.trim(); draw(); }, 120);
  const goMonth = (key) => { ui.month = key; ui.category = "all"; setParams({ month: key === currentMonthKey() ? "" : key }); draw(); };

  const off = combine(
    delegate(el, "input", "[data-search]", (e, t) => setSearch(t.value)),
    delegate(el, "change", "[data-control]", (e, t) => { ui[t.dataset.control] = t.value; draw(); }),
    delegate(el, "click", "[data-cat]", (e, t) => { ui.category = ui.category === t.dataset.cat ? "all" : t.dataset.cat; draw(); }),
    delegate(el, "click", "[data-action]", (e, t) => {
      const id = t.closest("[data-id]")?.dataset.id;
      const rec = id ? store.find("expenses", id) : null;
      switch (t.dataset.action) {
        case "add": openExpenseForm(null, ui.month !== currentMonthKey() ? { date: `${ui.month}-01` } : {}); break;
        case "budget": openBudgetForm(); break;
        case "prev": goMonth(shiftMonth(ui.month, -1)); break;
        case "next": goMonth(shiftMonth(ui.month, 1)); break;
        case "this-month": goMonth(currentMonthKey()); break;
        case "edit": if (rec) openExpenseForm(rec); break;
        case "delete": if (rec) deleteWithUndo({ collection: "expenses", record: rec, label: rec.title, noun: "Expense", icon: "expenses" }); break;
        case "reset": ui.q = ""; ui.category = "all"; el.querySelector("[data-search]").value = ""; draw(); break;
        case "csv": exportCSV(filtered(), ui.month); break;
      }
    }),
    store.subscribe((ev) => { if (store.touches(ev, "expenses", "members", "settings")) draw(); }),
  );

  // Arriving from search: jump to the expense's month first.
  if (params.focus) {
    const rec = store.find("expenses", params.focus);
    if (rec && monthKey(rec.date) !== ui.month) ui.month = monthKey(rec.date);
  }
  draw();
  focusRecord(el, params.focus);
  return off;
}

function exportCSV(items, month) {
  if (!items.length) {
    toast.info("There are no expenses to export for this view.");
    return;
  }
  const state = store.getState();
  downloadCSV(`kinnest-expenses-${month}.csv`, ["Date", "Title", "Category", "Amount", "Paid with", "Paid by", "Notes"],
    items.map((e) => [e.date, e.title, e.category, e.amount, e.paymentMethod, memberById(state, e.memberId)?.name ?? "", e.description]));
  toast.success(`${items.length} ${items.length === 1 ? "expense" : "expenses"} exported for ${formatMonthKey(month)}.`, { title: "CSV downloaded" });
}
