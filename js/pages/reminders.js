/**
 * Reminders: time-based nudges with optional browser alerts.
 */

import { html, render as paint, cx, debounce, matches, sortBy } from "../core/utils.js";
import { todayISO, toISODate, relativeDay, daysUntil, formatTime, formatDateShort, toTimestamp, addDaysISO, nextRepeatFrom, dayOfMonth } from "../core/format.js";
import * as store from "../core/store.js";
import { membersByIds } from "../core/selectors.js";
import { setParams } from "../core/router.js";
import { formModal } from "../ui/form.js";
import { openModal } from "../ui/modal.js";
import { toast } from "../ui/toast.js";
import { pageHeader, emptyState, filterChips, searchInput, avatarStack, memberOptions, focusRecord, badge, ic } from "../ui/components.js";
import { delegate, combine, actorName, currentMemberId, deleteWithUndo, iconButton, REPEAT_OPTIONS, repeatLabel, toolbarSelect } from "../ui/kit.js";
import { resolveLink } from "../core/links.js";
import { linkNote } from "../ui/connections.js";
import { browserAlertStatus, enableBrowserAlerts, disableBrowserAlerts, sendTestAlert } from "../core/reminder-scheduler.js";

export const REMINDER_CATEGORIES = ["General", "Bills", "School", "Health", "Home", "Errands", "Family"];

const pad = (n) => String(n).padStart(2, "0");

export function openReminderForm(record = null, defaults = {}) {
  // A reminder created from another record ("Remind me" on an appointment,
  // document, event…) keeps a link back to it.
  const link = record ? null : resolveLink(store.getState(), defaults.linkType, defaults.linkId);
  formModal({
    title: record ? "Edit reminder" : "New reminder",
    submitLabel: record ? "Save changes" : "Set reminder",
    intro: link ? html`<p class="form-intro">${ic(link.icon, "icon--sm")}<span>Linked to <strong>${link.title}</strong> in ${link.module}.</span></p>` : null,
    values: record ?? { date: todayISO(), time: "", category: "General", notify: true, repeat: "none", memberIds: currentMemberId() ? [currentMemberId()] : [], ...defaults },
    fields: [
      { name: "title", label: "Remind us to…", required: true, maxLength: 100, placeholder: "e.g. Pay the electricity bill", autofocus: true, span: "full" },
      { name: "date", label: "Date", type: "date", required: true },
      { name: "time", label: "Time", type: "time", hint: "Without a time, the alert comes at 9:00 AM." },
      { name: "category", label: "Category", type: "combo", options: REMINDER_CATEGORIES, maxLength: 30 },
      { name: "repeat", label: "Repeats", type: "select", options: REPEAT_OPTIONS },
      { name: "memberIds", label: "For", type: "members", options: memberOptions(store.all("members")) },
      { name: "notify", label: "Alert", type: "switch", switchLabel: "Alert me when it's due", span: "full" },
      { name: "notes", label: "Notes", type: "textarea", rows: 2, maxLength: 300 },
    ],
    onSubmit: (v) => {
      v.category = v.category || "General";
      if (!record || record.date !== v.date) v.repeatDay = dayOfMonth(v.date);
      const changedWhen = !record || record.date !== v.date || record.time !== v.time;
      if (changedWhen) v.notifiedAt = null; // re-arm the alert for the new time
      if (record) {
        store.update("reminders", record.id, v);
        toast.success("Reminder updated.");
      } else {
        store.add("reminders", { ...v, linkType: link ? defaults.linkType : "", linkId: link ? defaults.linkId : "" }, { activity: `${actorName()} set a reminder: ${v.title}`, icon: "reminders" });
        toast.success(`${relativeDay(v.date)}${v.time ? ` at ${formatTime(v.time)}` : ""}`, { title: "Reminder set" });
      }
    },
  });
}

/** Complete a reminder; repeating ones roll forward to their next date instead. */
export function completeReminder(r) {
  // A repeating reminder rolls forward; one without a usable date just completes.
  const next = r.repeat !== "none" ? nextRepeatFrom(r.date, r.repeat, r.repeatDay || dayOfMonth(r.date)) : "";
  if (next) {
    const before = { date: r.date, notifiedAt: r.notifiedAt };
    store.update("reminders", r.id, { date: next, notifiedAt: null }, { activity: `${actorName()} completed “${r.title}”`, icon: "reminders" });
    toast({ tone: "success", title: "Done", message: `Next reminder: ${formatDateShort(next)}${r.time ? ` at ${formatTime(r.time)}` : ""}.`, action: { label: "Undo", onClick: () => store.update("reminders", r.id, before) } });
    return;
  }
  store.update("reminders", r.id, { completed: true }, { activity: `${actorName()} completed “${r.title}”`, icon: "reminders" });
  toast({ tone: "success", title: "Done", message: r.title, action: { label: "Undo", onClick: () => store.update("reminders", r.id, { completed: false }) } });
}

function openSnooze(r) {
  const now = new Date();
  const inHour = new Date(now.getTime() + 60 * 60 * 1000);
  inHour.setMinutes(Math.ceil(inHour.getMinutes() / 5) * 5, 0, 0);
  const options = [
    { id: "hour", label: "In 1 hour", detail: formatTime(`${pad(inHour.getHours())}:${pad(inHour.getMinutes())}`), date: toISODate(inHour), time: `${pad(inHour.getHours())}:${pad(inHour.getMinutes())}` },
    ...(now.getHours() < 17 ? [{ id: "evening", label: "This evening", detail: formatTime("18:00"), date: todayISO(), time: "18:00" }] : []),
    { id: "tomorrow", label: "Tomorrow morning", detail: `${formatDateShort(addDaysISO(todayISO(), 1))}, ${formatTime("09:00")}`, date: addDaysISO(todayISO(), 1), time: "09:00" },
    { id: "week", label: "Next week", detail: formatDateShort(addDaysISO(todayISO(), 7)), date: addDaysISO(todayISO(), 7), time: r.time || "09:00" },
  ];
  const modal = openModal({
    title: "Snooze reminder",
    description: r.title,
    size: "sm",
    body: html`<div class="option-list" role="list">${options.map((o) => html`
      <button type="button" class="option-list__item" data-snooze="${o.id}" role="listitem">
        ${ic("clock")}<span class="option-list__label">${o.label}</span><span class="option-list__detail">${o.detail}</span>
      </button>`)}</div>`,
    footer: html`<button type="button" class="btn btn--secondary" data-close>Cancel</button>`,
  });
  modal.dialog.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-snooze]");
    if (!btn) return;
    const o = options.find((x) => x.id === btn.dataset.snooze);
    const before = { date: r.date, time: r.time, notifiedAt: r.notifiedAt };
    store.update("reminders", r.id, { date: o.date, time: o.time, notifiedAt: null });
    modal.close();
    toast({ tone: "info", title: "Snoozed", message: `${r.title} · ${o.label.toLowerCase()}`, action: { label: "Undo", onClick: () => store.update("reminders", r.id, before) } });
  });
}

function alertBanner() {
  const status = browserAlertStatus();
  if (status === "on") {
    return html`<div class="notice notice--quiet" role="status">${ic("bell")}<div class="notice__body">
      <p><strong>Browser alerts are on.</strong> You'll get a system notification when a reminder is due while Kinnest is open in a tab.</p>
      <div class="notice__actions">
        <button type="button" class="btn btn--ghost btn--sm" data-action="test-alert">Send a test alert</button>
        <button type="button" class="btn btn--ghost btn--sm" data-action="alerts-off">Turn off</button>
      </div></div></div>`;
  }
  if (status === "denied") {
    return html`<div class="notice notice--warning" role="status">${ic("alert")}<div class="notice__body">
      <p class="notice__title">Browser alerts are blocked</p>
      <p>Your browser is blocking notifications for this site. To allow them, use the site settings next to the address bar. Reminders still appear inside Kinnest.</p></div></div>`;
  }
  if (status === "unsupported") {
    return html`<div class="notice" role="status">${ic("info")}<div class="notice__body"><p>This browser doesn't support system notifications. Reminders will still pop up inside Kinnest when they're due.</p></div></div>`;
  }
  return html`<div class="notice" role="status">${ic("bell")}<div class="notice__body">
    <p class="notice__title">Get an alert when a reminder is due</p>
    <p>Kinnest can show a system notification at the reminder's time while it's open in a browser tab. It can't alert you when all Kinnest tabs are closed.</p>
    <div class="notice__actions"><button type="button" class="btn btn--primary btn--sm" data-action="alerts-on">${ic("bell", "icon--sm")}Turn on browser alerts</button></div>
  </div></div>`;
}

const GROUPS = [
  { id: "missed", label: "Missed", test: (n) => n < 0 },
  { id: "today", label: "Today", test: (n) => n === 0 },
  { id: "tomorrow", label: "Tomorrow", test: (n) => n === 1 },
  { id: "week", label: "This week", test: (n) => n > 1 && n <= 7 },
  { id: "later", label: "Later", test: (n) => n > 7 },
  // Only possible with imported data (the form requires a date): still shown, so it can be fixed.
  { id: "nodate", label: "No date set", test: (n) => n === null },
];

export function render({ el, params }) {
  const ui = { q: "", filter: params.filter === "done" ? "done" : params.filter === "all" ? "all" : "active", category: "all" };

  paint(el, html`
    ${pageHeader({
      title: "Reminders",
      description: "Bills, school things, calls to make: nudges at the right time so nothing slips.",
      actions: html`<button type="button" class="btn btn--primary" data-action="add">${ic("plus")}New reminder</button>`,
    })}
    <div data-region="banner"></div>
    <div class="toolbar">
      ${searchInput("Search reminders…")}
      <div data-region="chips"></div>
      <span class="toolbar__spacer"></span>
      <div data-region="category"></div>
    </div>
    <div data-region="list"></div>`);

  const $ = (r) => el.querySelector(`[data-region="${r}"]`);

  function row(r) {
    const people = membersByIds(store.getState(), r.memberIds);
    const n = daysUntil(r.date);
    const late = !r.completed && (n < 0 || (n === 0 && r.time && toTimestamp(r.date, r.time) < Date.now()));
    return html`<li class="${cx("list-item", r.completed && "is-done", late && "is-overdue")}" data-id="${r.id}">
      <label class="checkbox list-item__check"><input type="checkbox" data-action="toggle" ${r.completed ? html`checked` : ""} aria-label="${r.completed ? "Mark as not done" : "Mark as done"}: ${r.title}"></label>
      <div class="list-item__main">
        <p class="list-item__title">${r.title}</p>
        <p class="list-item__meta">
          <span class="${late ? "text-danger" : ""}">${ic("clock")}${r.date ? relativeDay(r.date) : "No date"}${r.time ? `, ${formatTime(r.time)}` : ""}</span>
          ${r.repeat !== "none" ? html`<span class="meta-sep"></span><span>${ic("repeat")}${repeatLabel(r.repeat)}</span>` : ""}
          ${r.notify && !r.completed ? html`<span class="meta-sep"></span><span title="Alert on">${ic("bell")}Alert</span>` : ""}
          ${r.notes ? html`<span class="meta-sep"></span><span>${r.notes}</span>` : ""}
        </p>
        ${r.linkType ? html`<p class="list-item__meta">${linkNote(store.getState(), r.linkType, r.linkId, "For")}</p>` : ""}
      </div>
      <div class="list-item__side">
        ${badge(r.category)}
        ${people.length ? avatarStack(people, 3, "sm") : ""}
      </div>
      <div class="list-item__actions">
        ${!r.completed ? iconButton("clock", `Snooze ${r.title}`, 'data-action="snooze"') : ""}
        ${iconButton("edit", `Edit ${r.title}`, 'data-action="edit"')}
        ${iconButton("trash", `Delete ${r.title}`, 'data-action="delete"')}
      </div>
    </li>`;
  }

  function draw() {
    const state = store.getState();
    paint($("banner"), alertBanner());
    const all = state.reminders;
    const active = all.filter((r) => !r.completed);
    paint($("chips"), filterChips([
      { value: "active", label: "Active", count: active.length },
      { value: "done", label: "Done", count: all.length - active.length },
      { value: "all", label: "All", count: all.length },
    ], ui.filter));
    const cats = [...new Set([...REMINDER_CATEGORIES, ...all.map((r) => r.category)])];
    paint($("category"), toolbarSelect("category", "Category", [{ value: "all", label: "All categories" }, ...cats.map((c) => ({ value: c, label: c }))], ui.category));

    let items = all;
    if (ui.filter === "active") items = active;
    if (ui.filter === "done") items = all.filter((r) => r.completed);
    if (ui.category !== "all") items = items.filter((r) => r.category === ui.category);
    if (ui.q) items = items.filter((r) => matches(`${r.title} ${r.notes} ${r.category}`, ui.q));
    items = sortBy(items, (r) => toTimestamp(r.date, r.time || "09:00"));

    if (!all.length) {
      paint($("list"), html`<div class="card">${emptyState({ icon: "reminders", title: "No reminders yet", message: "Set a reminder for bills, appointments, school forms or anything else the family shouldn't forget.", action: { id: "add", label: "Set a reminder", icon: "plus" } })}</div>`);
      return;
    }
    if (!items.length) {
      const clear = ui.filter === "active" && !ui.q && ui.category === "all";
      paint($("list"), html`<div class="card">${emptyState({ icon: clear ? "check" : "search", title: clear ? "You're all caught up" : "No matching reminders", message: clear ? "No active reminders right now." : "Try a different search or filter.", action: clear ? { id: "add", label: "New reminder", icon: "plus" } : { id: "reset", label: "Clear filters", variant: "btn--secondary" }, compact: true })}</div>`);
      return;
    }

    if (ui.filter === "done") {
      paint($("list"), html`<div class="card card--list"><ul class="list" role="list">${sortBy(items, (r) => r.updatedAt, "desc").map(row)}</ul></div>`);
      return;
    }
    const sections = GROUPS.map((g) => ({ ...g, items: items.filter((r) => !r.completed && g.test(daysUntil(r.date))) })).filter((g) => g.items.length);
    const done = items.filter((r) => r.completed);
    paint($("list"), html`<div class="stack">
      ${sections.map((g) => html`<section class="${cx("card card--list", g.id === "missed" && "card--alert")}" aria-labelledby="rg-${g.id}">
        <header class="list-group__header"><h2 class="list-group__title" id="rg-${g.id}">${g.label}</h2><span class="text-sm text-muted">${g.items.length}</span></header>
        <ul class="list" role="list">${g.items.map(row)}</ul>
      </section>`)}
      ${done.length ? html`<section class="card card--list" aria-labelledby="rg-done">
        <header class="list-group__header"><h2 class="list-group__title" id="rg-done">Done</h2><span class="text-sm text-muted">${done.length}</span></header>
        <ul class="list" role="list">${done.map(row)}</ul></section>` : ""}
    </div>`);
  }

  const setSearch = debounce((v) => { ui.q = v.trim(); draw(); }, 120);

  const off = combine(
    delegate(el, "input", "[data-search]", (e, t) => setSearch(t.value)),
    delegate(el, "change", "[data-control]", (e, t) => { ui[t.dataset.control] = t.value; draw(); }),
    delegate(el, "click", "[data-filter]", (e, t) => { ui.filter = t.dataset.filter; setParams({ filter: ui.filter === "active" ? "" : ui.filter }); draw(); }),
    delegate(el, "change", '[data-action="toggle"]', (e, t) => {
      const r = store.find("reminders", t.closest("[data-id]").dataset.id);
      if (!r) return;
      if (t.checked) completeReminder(r);
      else store.update("reminders", r.id, { completed: false, notifiedAt: null });
    }),
    delegate(el, "click", "[data-action]", async (e, t) => {
      const id = t.closest("[data-id]")?.dataset.id;
      const rec = id ? store.find("reminders", id) : null;
      switch (t.dataset.action) {
        case "add": openReminderForm(null, ui.category !== "all" ? { category: ui.category } : {}); break;
        case "edit": if (rec) openReminderForm(rec); break;
        case "snooze": if (rec) openSnooze(rec); break;
        case "delete": if (rec) deleteWithUndo({ collection: "reminders", record: rec, label: rec.title, noun: "Reminder", icon: "reminders", skipConfirm: true }); break;
        case "reset": ui.q = ""; ui.filter = "active"; ui.category = "all"; el.querySelector("[data-search]").value = ""; setParams({ filter: "" }); draw(); break;
        case "alerts-on": {
          const status = await enableBrowserAlerts();
          if (status === "on") toast.success("You'll get a browser alert when a reminder is due.", { title: "Alerts on" });
          else if (status === "denied") toast.warning("Notifications were blocked, so Kinnest will remind you inside the app instead.");
          draw();
          break;
        }
        case "alerts-off": disableBrowserAlerts(); toast.info("Browser alerts turned off. Reminders still appear inside Kinnest."); break;
        case "test-alert": sendTestAlert(); break;
      }
    }),
    store.subscribe((ev) => { if (store.touches(ev, "reminders", "members", "settings")) draw(); }),
  );

  if (params.focus) {
    const rec = store.find("reminders", params.focus);
    if (rec?.completed) ui.filter = "all";
  }
  draw();
  focusRecord(el, params.focus);
  return off;
}
