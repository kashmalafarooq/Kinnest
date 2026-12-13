/**
 * Dashboard: today at a glance, what needs attention, money, and what's next.
 * Everything here is derived live from the store, so it is never out of date.
 */

import { html, render as paint, cx, sortBy, sum } from "../core/utils.js";
import { accountsAvailable } from "../core/backend.js";
import { leaveDemo } from "../account/account.js";
import {
  money, moneyCompact, greeting, formatLongDate, todayISO, relativeDay, formatTime, formatDateShort,
  monthName, currentMonthKey, formatMonthKey, toTimestamp, daysUntil, timeAgo,
} from "../core/format.js";
import * as store from "../core/store.js";
import {
  memberById, membersByIds, groceryStats, budgetStats, spendByCategory, monthlyTotals, taskStats, isOverdue,
  upcomingEvents, upcomingAppointments, upcomingDates, needsRefill, isLowStock, sortedUpdates,
} from "../core/selectors.js";
import { href } from "../core/router.js";
import { createPopover } from "../ui/dropdown.js";
import { pageHeader, statCard, avatar, avatarStack, emptyState, badge, ic } from "../ui/components.js";
import { delegate, combine, currentMemberId } from "../ui/kit.js";
import { columnChart, barList, bindCharts, tableToggle } from "../ui/charts.js";
import { openGroceryForm } from "./groceries.js";
import { openExpenseForm } from "./expenses.js";
import { openTaskForm, toggleTask } from "./tasks.js";
import { openEventForm, eventTimeLabel, eventTone } from "./calendar.js";
import { openReminderForm, completeReminder } from "./reminders.js";
import { expiryStatus } from "./documents.js";
import { milestone } from "./dates.js";

const QUICK_ADD = [
  { id: "grocery", label: "Grocery item", icon: "groceries", open: () => openGroceryForm() },
  { id: "expense", label: "Expense", icon: "expenses", open: () => openExpenseForm() },
  { id: "task", label: "Chore or task", icon: "chores", open: () => openTaskForm() },
  { id: "event", label: "Calendar event", icon: "calendar", open: () => openEventForm() },
  { id: "reminder", label: "Reminder", icon: "reminders", open: () => openReminderForm() },
];

export function render({ el }) {
  const settings = store.getSettings();
  const me = memberById(store.getState(), currentMemberId());
  const name = (me?.name ?? settings.profile.name ?? "").split(" ")[0];

  paint(el, html`
    ${pageHeader({
      eyebrow: formatLongDate(),
      title: `${greeting()}${name ? `, ${name}` : ""}`,
      description: "Here's what's happening at home today.",
      actions: html`<div class="dropdown">
        <button type="button" class="btn btn--primary" data-quick-add aria-haspopup="menu">${ic("plus")}Quick add${ic("chevron-down", "icon--sm")}</button>
        <div class="popover menu quick-menu" id="quick-add-menu" role="menu" aria-label="Quick add" hidden>
          ${QUICK_ADD.map((q) => html`<button type="button" class="menu__item" role="menuitem" data-quick="${q.id}">${ic(q.icon)}${q.label}</button>`)}
        </div>
      </div>`,
    })}
    <div data-region="demo"></div>
    <section class="stats-grid stats-grid--4" data-region="stats" aria-label="Household at a glance"></section>
    <div class="dash-grid">
      <section class="card dash-today" aria-labelledby="today-title" data-region="today"></section>
      <section class="card dash-attention" aria-labelledby="attention-title" data-region="attention"></section>
      <section class="card dash-spending" aria-labelledby="spending-title" id="chart-spending" data-region="spending"></section>
      <section class="card dash-categories" aria-labelledby="categories-title" id="chart-categories" data-region="categories"></section>
      <section class="card dash-upcoming" aria-labelledby="upcoming-title" data-region="upcoming"></section>
      <section class="card dash-updates" aria-labelledby="updates-title" data-region="updates"></section>
      <section class="card dash-family" aria-labelledby="family-title" data-region="family"></section>
    </div>`);

  const $ = (r) => el.querySelector(`[data-region="${r}"]`);
  const quick = createPopover(el.querySelector("[data-quick-add]"), el.querySelector("#quick-add-menu"));

  /* ------------------------------------------------------------------ */

  function drawStats(state) {
    const b = budgetStats(state);
    const g = groceryStats(state);
    const t = taskStats(state);
    const week = upcomingEvents(state, 6);
    paint($("stats"), html`
      ${statCard({
        label: "Spent this month", value: money(b.spent), iconName: "expenses", href: href("expenses"),
        tone: b.level === "over" ? "brick" : b.level === "warning" ? "ochre" : "",
        progress: b.budget > 0 ? Math.min(1, b.ratio) : null, progressTone: b.level === "over" ? "danger" : b.level === "warning" ? "warning" : "",
        meta: b.budget > 0 ? (b.remaining >= 0 ? `${money(b.remaining)} left of ${money(b.budget)}` : `${money(-b.remaining)} over budget`) : "No budget set",
      })}
      ${statCard({ label: "Shopping list", value: g.pending, iconName: "groceries", tone: "sage", href: href("groceries", { filter: "pending" }), meta: g.pending ? `items to buy · ~${money(g.remainingCost)}` : "Nothing to buy" })}
      ${statCard({ label: "Open tasks", value: t.pending, iconName: "chores", tone: t.overdue ? "brick" : "slate", href: href("tasks"), meta: t.overdue ? `${t.overdue} overdue · ${t.dueToday} due today` : t.dueToday ? `${t.dueToday} due today` : "Nothing overdue" })}
      ${statCard({ label: "Coming up this week", value: week.length, iconName: "calendar", tone: "ochre", href: href("calendar", { view: "week" }), meta: week[0] ? `Next: ${week[0].title}` : "A quiet week" })}`);
  }

  function drawToday(state) {
    const today = todayISO();
    const items = [];
    for (const e of state.events.filter((x) => x.date === today)) {
      items.push({ sort: e.allDay || !e.startTime ? "00:00" : e.startTime, kind: "event", icon: "calendar", title: e.title, meta: eventTimeLabel(e), people: membersByIds(state, e.memberIds), link: href("calendar", { focus: e.id }), tone: eventTone(e.category) });
    }
    for (const a of state.appointments.filter((x) => x.status === "upcoming" && x.date === today)) {
      items.push({ sort: a.time || "00:00", kind: "appt", icon: "medicine", title: a.title, meta: `${a.time ? formatTime(a.time) : "Today"}${a.doctor ? ` · ${a.doctor}` : ""}`, people: membersByIds(state, [a.memberId]), link: href("health", { tab: "appointments", focus: a.id }) });
    }
    for (const r of state.reminders.filter((x) => !x.completed && x.date && daysUntil(x.date) <= 0)) {
      const late = daysUntil(r.date) < 0 || (r.time && toTimestamp(r.date, r.time) < Date.now());
      items.push({ sort: daysUntil(r.date) < 0 ? "-1" : r.time || "09:00", kind: "reminder", id: r.id, icon: "reminders", title: r.title, meta: daysUntil(r.date) < 0 ? `Missed · ${relativeDay(r.date)}` : r.time ? formatTime(r.time) : "Today", late, people: membersByIds(state, r.memberIds) });
    }
    for (const t of state.tasks.filter((x) => !x.completed && x.dueDate && daysUntil(x.dueDate) <= 0)) {
      items.push({ sort: isOverdue(t) ? "-2" : "23:59", kind: "task", id: t.id, icon: "chores", title: t.title, meta: isOverdue(t) ? `Overdue · ${relativeDay(t.dueDate)}` : "Due today", late: isOverdue(t), people: membersByIds(state, t.memberIds) });
    }
    const list = sortBy(items, (i) => i.sort);
    paint($("today"), html`
      <header class="card__header"><div><h2 class="card__title" id="today-title">Today</h2><p class="card__subtitle">${list.length ? `${list.length} ${list.length === 1 ? "thing" : "things"} on the agenda` : "Nothing scheduled"}</p></div>
        <a class="btn btn--ghost btn--sm" href="${href("calendar", { view: "day" })}">Open day${ic("arrow-right", "icon--sm")}</a></header>
      ${list.length ? html`<ul class="agenda" role="list">${list.map((i) => html`<li class="${cx("agenda__item", i.late && "is-late")}">
        ${i.kind === "task" || i.kind === "reminder"
          ? html`<label class="checkbox"><input type="checkbox" data-complete="${i.kind}:${i.id}" aria-label="Mark “${i.title}” as done"></label>`
          : html`<span class="agenda__icon ${i.tone ? `ev-dot--${i.tone}` : ""}">${ic(i.icon, "icon--sm")}</span>`}
        <div class="agenda__main">
          ${i.link ? html`<a class="agenda__title" href="${i.link}">${i.title}</a>` : html`<span class="agenda__title">${i.title}</span>`}
          <span class="${cx("agenda__meta", i.late && "text-danger")}">${i.meta}</span>
        </div>
        ${i.people.length ? avatarStack(i.people, 3, "xs") : ""}
      </li>`)}</ul>`
      : emptyState({ icon: "sun", title: "A clear day", message: "No events, reminders or tasks due today.", compact: true })}`);
  }

  function drawAttention(state) {
    const items = [];
    const b = budgetStats(state);
    if (b.level === "over" || b.level === "warning") items.push({ tone: b.level === "over" ? "danger" : "warning", icon: "expenses", title: b.level === "over" ? "Over this month's budget" : `${Math.round(b.ratio * 100)}% of the budget used`, meta: b.level === "over" ? `${money(-b.remaining)} over` : `${money(b.remaining)} left`, link: href("expenses") });
    for (const m of state.medicines.filter(needsRefill)) items.push({ tone: "danger", icon: "medicine", title: `Refill ${m.name}`, meta: `${memberById(state, m.memberId)?.name.split(" ")[0] ?? ""} · ${m.stock} left`, link: href("health", { focus: m.id }) });
    const low = state.inventory.filter(isLowStock);
    if (low.length) items.push({ tone: "warning", icon: "inventory", title: `${low.length} household ${low.length === 1 ? "item is" : "items are"} running low`, meta: low.slice(0, 3).map((i) => i.name).join(", "), link: href("inventory", { filter: "low" }) });
    for (const d of state.documents.filter((x) => expiryStatus(x)?.tone)) items.push({ tone: expiryStatus(d).tone, icon: "documents", title: d.title, meta: expiryStatus(d).label, link: href("documents", { focus: d.id }) });
    const staleAppts = state.appointments.filter((a) => a.status === "upcoming" && daysUntil(a.date) < 0);
    if (staleAppts.length) items.push({ tone: "warning", icon: "medicine", title: `${staleAppts.length} past ${staleAppts.length === 1 ? "appointment needs" : "appointments need"} updating`, meta: "Mark as done or cancelled", link: href("health", { tab: "appointments" }) });
    const sorted = sortBy(items, (i) => (i.tone === "danger" ? 0 : 1));
    paint($("attention"), html`
      <header class="card__header"><div><h2 class="card__title" id="attention-title">Needs attention</h2><p class="card__subtitle">${sorted.length ? "Things to sort out soon" : "Nothing urgent"}</p></div></header>
      ${sorted.length ? html`<ul class="attention" role="list">${sorted.slice(0, 6).map((i) => html`<li>
        <a class="${cx("attention__item", `attention__item--${i.tone}`)}" href="${i.link}">
          <span class="attention__icon">${ic(i.icon, "icon--sm")}</span>
          <span class="attention__text"><strong>${i.title}</strong><span>${i.meta}</span></span>
          <span class="sr-only">(${i.tone === "danger" ? "urgent" : "warning"})</span>
          ${ic("chevron-right", "icon--sm attention__chev")}
        </a></li>`)}</ul>
        ${sorted.length > 6 ? html`<p class="text-sm text-muted dash-more">+${sorted.length - 6} more in the notification centre</p>` : ""}`
      : emptyState({ icon: "check", title: "All good", message: "No low stock, refills, expiring documents or budget warnings.", compact: true })}`);
  }

  function drawSpending(state) {
    const months = monthlyTotals(state, 6);
    const b = budgetStats(state);
    const avg = sum(months.slice(0, -1), (m) => m.total) / Math.max(1, months.length - 1);
    const data = months.map((m) => ({ key: m.key, label: monthName(m.month, false), longLabel: formatMonthKey(m.key), value: m.total, current: m.key === currentMonthKey() }));
    paint($("spending"), html`
      <header class="card__header"><div><h2 class="card__title" id="spending-title">Monthly spending</h2>
        <p class="card__subtitle">Last 6 months${avg ? ` · average ${money(Math.round(avg))} before this month` : ""}</p></div>
        ${tableToggle("chart-spending")}</header>
      ${months.some((m) => m.total > 0)
        ? columnChart({ data, format: money, formatAxis: moneyCompact, reference: b.budget > 0 ? { value: b.budget, label: "Monthly budget" } : null, caption: "Household spending per month for the last six months" })
        : emptyState({ icon: "expenses", title: "No spending recorded yet", message: "Add expenses to see the monthly trend.", compact: true })}`);
  }

  function drawCategories(state) {
    const cats = spendByCategory(state);
    const top = cats.slice(0, 5);
    const rest = sum(cats.slice(5), (c) => c.total);
    const data = [...top.map((c) => ({ label: c.category, value: c.total })), ...(rest > 0 ? [{ label: "Everything else", value: rest }] : [])];
    paint($("categories"), html`
      <header class="card__header"><div><h2 class="card__title" id="categories-title">Where it went</h2><p class="card__subtitle">${formatMonthKey(currentMonthKey())}</p></div>
        ${data.length ? tableToggle("chart-categories") : ""}</header>
      ${data.length ? barList({ data, format: money, caption: `Spending by category in ${formatMonthKey(currentMonthKey())}` })
        : emptyState({ icon: "expenses", title: "No expenses this month", compact: true })}
      <a class="btn btn--ghost btn--sm dash-link" href="${href("expenses")}">All expenses${ic("arrow-right", "icon--sm")}</a>`);
  }

  function drawUpcoming(state) {
    const items = [
      ...upcomingEvents(state, 14).filter((e) => e.date !== todayISO()).map((e) => ({ ts: toTimestamp(e.date, e.startTime), date: e.date, title: e.title, meta: `${relativeDay(e.date)} · ${eventTimeLabel(e)}`, icon: "calendar", link: href("calendar", { focus: e.id }), people: membersByIds(state, e.memberIds) })),
      ...upcomingAppointments(state, 14).filter((a) => a.date !== todayISO()).map((a) => ({ ts: toTimestamp(a.date, a.time), date: a.date, title: a.title, meta: `${relativeDay(a.date)}${a.time ? ` · ${formatTime(a.time)}` : ""}${a.doctor ? ` · ${a.doctor}` : ""}`, icon: "medicine", link: href("health", { tab: "appointments", focus: a.id }), people: membersByIds(state, [a.memberId]) })),
    ];
    const list = sortBy(items, (i) => i.ts).slice(0, 6);
    const dates = upcomingDates(state, 45).slice(0, 3);
    paint($("upcoming"), html`
      <header class="card__header"><div><h2 class="card__title" id="upcoming-title">Coming up</h2><p class="card__subtitle">Next two weeks</p></div>
        <a class="btn btn--ghost btn--sm" href="${href("calendar")}">Calendar${ic("arrow-right", "icon--sm")}</a></header>
      ${dates.length ? html`<div class="dash-dates">${dates.map((d) => html`<a class="dash-date" href="${href("dates", { focus: d.id })}">
        <span class="dash-date__count numeric">${d.daysLeft === 0 ? "Today" : d.daysLeft}</span>
        <span class="dash-date__unit">${d.daysLeft === 0 ? "" : d.daysLeft === 1 ? "day" : "days"}</span>
        <span class="dash-date__title">${d.title}</span>
        <span class="dash-date__meta">${milestone(d) || formatDateShort(d.next)}</span>
      </a>`)}</div>` : ""}
      ${list.length ? html`<ul class="agenda" role="list">${list.map((i) => html`<li class="agenda__item">
        <span class="agenda__icon">${ic(i.icon, "icon--sm")}</span>
        <div class="agenda__main"><a class="agenda__title" href="${i.link}">${i.title}</a><span class="agenda__meta">${i.meta}</span></div>
        ${i.people.length ? avatarStack(i.people, 3, "xs") : ""}
      </li>`)}</ul>` : html`<p class="text-sm text-muted">No events or appointments in the next two weeks.</p>`}`);
  }

  function drawUpdates(state) {
    const posts = sortedUpdates(state).slice(0, 3);
    paint($("updates"), html`
      <header class="card__header"><div><h2 class="card__title" id="updates-title">Family updates</h2><p class="card__subtitle">Latest from the noticeboard</p></div>
        <a class="btn btn--ghost btn--sm" href="${href("updates")}">All updates${ic("arrow-right", "icon--sm")}</a></header>
      ${posts.length ? html`<ul class="dash-posts" role="list">${posts.map((u) => {
        const author = memberById(state, u.authorId);
        return html`<li><a class="dash-post" href="${href("updates", { focus: u.id })}">
          ${avatar(author, "sm")}
          <span class="dash-post__body">
            <span class="dash-post__title">${u.pinned ? html`${ic("pushpin", "icon--sm")} ` : ""}${u.title}${u.important ? html` ${badge("Important", "danger")}` : ""}</span>
            <span class="dash-post__meta">${author ? author.name.split(" ")[0] : "Someone"} · ${timeAgo(u.createdAt)}</span>
          </span>
        </a></li>`;
      })}</ul>` : emptyState({ icon: "updates", title: "No updates yet", message: "Share news with the family on the noticeboard.", compact: true })}`);
  }

  function drawFamily(state) {
    const open = state.tasks.filter((t) => !t.completed);
    paint($("family"), html`
      <header class="card__header"><div><h2 class="card__title" id="family-title">${state.settings.familyName}</h2><p class="card__subtitle">${state.members.length} ${state.members.length === 1 ? "member" : "members"}</p></div>
        <a class="btn btn--ghost btn--sm" href="${href("members")}">Manage${ic("arrow-right", "icon--sm")}</a></header>
      ${state.members.length ? html`<ul class="dash-members" role="list">${state.members.map((m) => {
        const mine = open.filter((t) => t.memberIds.includes(m.id)).length;
        return html`<li><a class="dash-member" href="${href("members", { profile: m.id })}" aria-label="${m.name}: ${mine} open ${mine === 1 ? "task" : "tasks"}. Open profile">
          ${avatar(m)}<span class="dash-member__name">${m.name.split(" ")[0]}</span><span class="dash-member__meta">${mine} ${mine === 1 ? "task" : "tasks"}</span>
        </a></li>`;
      })}</ul>` : emptyState({ icon: "members", title: "Add your family", action: { id: "members", label: "Add members", icon: "plus" }, compact: true })}`);
  }

  function drawDemo(state) {
    const accounts = accountsAvailable();
    paint($("demo"), state.meta.demo ? html`<div class="notice notice--brand" role="note">${ic("sparkle")}<div class="notice__body">
      <p><strong>You're exploring the demo family.</strong> Everything works, so try it out. ${accounts ? "When you're ready, create a free account to start your own family and invite them." : "When you're ready, clear the sample data in Settings and add your own family."}</p>
      <div class="notice__actions">${accounts
        ? html`<button type="button" class="btn btn--secondary btn--sm" data-demo-signup>Start with my family</button>`
        : html`<a class="btn btn--secondary btn--sm" href="${href("settings", { tab: "data" })}">Start with my family</a>`}</div>
    </div></div>` : "");
    $("demo").querySelector("[data-demo-signup]")?.addEventListener("click", () => leaveDemo("signup"));
  }

  function draw() {
    const state = store.getState();
    drawDemo(state);
    drawStats(state);
    drawToday(state);
    drawAttention(state);
    drawSpending(state);
    drawCategories(state);
    drawUpcoming(state);
    drawUpdates(state);
    drawFamily(state);
  }

  const off = combine(
    () => quick.destroy(),
    bindCharts(el),
    delegate(el, "click", "[data-quick]", (e, t) => { quick.close({ restoreFocus: false }); QUICK_ADD.find((q) => q.id === t.dataset.quick)?.open(); }),
    delegate(el, "click", '[data-action="members"]', () => { location.hash = href("members"); }),
    delegate(el, "change", "[data-complete]", (e, t) => {
      const [kind, id] = t.dataset.complete.split(":");
      if (kind === "task") { const task = store.find("tasks", id); if (task) toggleTask(task, true); }
      else { const r = store.find("reminders", id); if (r) completeReminder(r); }
    }),
    store.subscribe(() => draw()),
  );

  draw();
  return off;
}
