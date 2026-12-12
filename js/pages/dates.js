/**
 * Important dates: birthdays, anniversaries and occasions with countdowns.
 * Family members' birthdays come from their profiles automatically.
 */

import { html, render as paint, cx, debounce, matches } from "../core/utils.js";
import { formatDate, formatDateShort, relativeDay, todayISO } from "../core/format.js";
import * as store from "../core/store.js";
import { allImportantDates, membersByIds } from "../core/selectors.js";
import { navigate, setParams } from "../core/router.js";
import { formModal } from "../ui/form.js";
import { toast } from "../ui/toast.js";
import { pageHeader, emptyState, filterChips, searchInput, avatarStack, memberOptions, focusRecord, badge, ic } from "../ui/components.js";
import { delegate, combine, actorName, deleteWithUndo, iconButton } from "../ui/kit.js";
import { remindAbout } from "../ui/connections.js";

export const DATE_TYPES = [
  { value: "birthday", label: "Birthday", icon: "dates" },
  { value: "anniversary", label: "Anniversary", icon: "heart" },
  { value: "occasion", label: "Occasion", icon: "star" },
  { value: "event", label: "One-time event", icon: "calendar" },
  { value: "holiday", label: "Holiday", icon: "sparkle" },
];
const typeInfo = (t) => DATE_TYPES.find((d) => d.value === t) ?? DATE_TYPES[2];

const ordinal = (n) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

/** "Turns 39", "17th anniversary", "6 years", or "". */
export function milestone(d) {
  if (!d.recurring || !d.turning || d.turning <= 0) return "";
  if (d.type === "birthday") return `Turns ${d.turning}`;
  if (d.type === "anniversary") return `${ordinal(d.turning)} anniversary`;
  return `${d.turning} ${d.turning === 1 ? "year" : "years"}`;
}

export const countdownText = (n) => (n === 0 ? "Today" : n === 1 ? "Tomorrow" : n < 0 ? `${-n} days ago` : `${n} days`);

export function openDateForm(record = null, defaults = {}) {
  formModal({
    title: record ? "Edit date" : "Add an important date",
    submitLabel: record ? "Save changes" : "Add date",
    values: record ?? { type: "birthday", recurring: true, memberIds: [], ...defaults },
    fields: [
      { name: "title", label: "What's the occasion?", required: true, maxLength: 80, placeholder: "e.g. Grandparents' anniversary", autofocus: true, span: "full" },
      { name: "type", label: "Type", type: "select", options: DATE_TYPES },
      { name: "date", label: "Date", type: "date", required: true, hint: "For yearly dates, use the original date (birth or wedding year) to see ages and milestones." },
      { name: "recurring", label: "Repeats", type: "switch", switchLabel: "Every year", span: "full" },
      { name: "memberIds", label: "Who it's about", type: "members", options: memberOptions(store.all("members")) },
      { name: "notes", label: "Notes", type: "textarea", rows: 2, maxLength: 300, placeholder: "Gift ideas, plans…" },
    ],
    onChange: (v, form, e) => {
      // Sensible default: one-time events don't repeat.
      if (e?.target?.name === "type") {
        const sw = form.querySelector('[name="recurring"]');
        if (sw) sw.checked = v.type !== "event";
      }
    },
    onSubmit: (v) => {
      if (!v.recurring && v.date < todayISO() && (!record || record.date !== v.date)) {
        toast.info("That one-time date has already passed, so it will show under past dates.");
      }
      if (record) {
        store.update("dates", record.id, v);
        toast.success(`${v.title} updated.`);
      } else {
        store.add("dates", v, { activity: `${actorName()} added ${v.title} to important dates`, icon: "dates" });
        toast.success(`${v.title} added.`, { title: "Saved" });
      }
    },
  });
}

export function render({ el, params }) {
  const ui = { q: "", filter: ["all", "birthday", "anniversary", "other"].includes(params.filter) ? params.filter : "all" };

  paint(el, html`
    ${pageHeader({
      title: "Important dates",
      description: "Birthdays, anniversaries and occasions worth remembering, with a countdown to each.",
      actions: html`<button type="button" class="btn btn--primary" data-action="add">${ic("plus")}Add date</button>`,
    })}
    <h2 class="sr-only" id="dates-next">Next up</h2>
    <section class="countdowns" data-region="featured" aria-labelledby="dates-next"></section>
    <div class="toolbar">
      ${searchInput("Search dates…")}
      <div data-region="chips"></div>
    </div>
    <div data-region="list"></div>`);

  const $ = (r) => el.querySelector(`[data-region="${r}"]`);

  function featuredCard(d) {
    const people = membersByIds(store.getState(), d.memberIds);
    const t = typeInfo(d.type);
    return html`<article class="${cx("countdown card", d.daysLeft === 0 && "is-today")}" data-id="${d.id}">
      <div class="countdown__top">
        <span class="icon-badge">${ic(t.icon)}</span>
        ${people.length ? avatarStack(people, 3, "sm") : ""}
      </div>
      <p class="countdown__number"><span class="numeric">${d.daysLeft === 0 ? "Today" : d.daysLeft}</span>${d.daysLeft > 0 ? html`<small>${d.daysLeft === 1 ? "day" : "days"}</small>` : ""}</p>
      <h3 class="countdown__title">${d.title}</h3>
      <p class="countdown__meta">${formatDateShort(d.next)}${milestone(d) ? ` · ${milestone(d)}` : ""}</p>
    </article>`;
  }

  function row(d) {
    const people = membersByIds(store.getState(), d.memberIds);
    const t = typeInfo(d.type);
    const past = d.daysLeft < 0;
    return html`<li class="${cx("list-item", past && "is-done")}" data-id="${d.id}">
      <span class="list-item__lead"><span class="icon-badge">${ic(t.icon, "icon--sm")}</span></span>
      <div class="list-item__main">
        <p class="list-item__title">${d.title}</p>
        <p class="list-item__meta">
          <span>${formatDate(d.next, { withWeekday: true })}</span>
          ${milestone(d) ? html`<span class="meta-sep"></span><span>${milestone(d)}</span>` : ""}
          ${d.recurring ? html`<span class="meta-sep"></span><span>${ic("repeat")}Yearly</span>` : ""}
          ${d.source === "members" ? html`<span class="meta-sep"></span><span>From family profile</span>` : ""}
          ${d.notes ? html`<span class="meta-sep"></span><span>${d.notes}</span>` : ""}
        </p>
      </div>
      <div class="list-item__side">
        ${people.length ? avatarStack(people, 3, "sm") : ""}
        ${badge(countdownText(d.daysLeft), d.daysLeft === 0 ? "brand" : d.daysLeft > 0 && d.daysLeft <= 7 ? "warning" : "")}
      </div>
      <div class="list-item__actions">
        ${!past ? iconButton("reminders", `Remind me before ${d.title}`, 'data-action="remind"') : ""}
        ${iconButton("edit", d.source === "members" ? `Edit birthday in ${d.title.replace("'s birthday", "")}'s profile` : `Edit ${d.title}`, 'data-action="edit"')}
        ${d.source === "members" ? "" : iconButton("trash", `Delete ${d.title}`, 'data-action="delete"')}
      </div>
    </li>`;
  }

  function draw() {
    const state = store.getState();
    const all = allImportantDates(state);
    const upcoming = all.filter((d) => d.daysLeft >= 0);
    paint($("featured"), upcoming.length ? upcoming.slice(0, 3).map(featuredCard) : "");

    const counts = {
      birthday: all.filter((d) => d.type === "birthday").length,
      anniversary: all.filter((d) => d.type === "anniversary").length,
    };
    paint($("chips"), filterChips([
      { value: "all", label: "All", count: all.length },
      { value: "birthday", label: "Birthdays", count: counts.birthday },
      { value: "anniversary", label: "Anniversaries", count: counts.anniversary },
      { value: "other", label: "Other", count: all.length - counts.birthday - counts.anniversary },
    ], ui.filter));

    let items = all;
    if (ui.filter === "birthday" || ui.filter === "anniversary") items = items.filter((d) => d.type === ui.filter);
    if (ui.filter === "other") items = items.filter((d) => d.type !== "birthday" && d.type !== "anniversary");
    if (ui.q) items = items.filter((d) => matches(`${d.title} ${d.notes} ${typeInfo(d.type).label}`, ui.q));

    if (!all.length) {
      paint($("list"), html`<div class="card">${emptyState({ icon: "dates", title: "No dates yet", message: "Add birthdays to family profiles, or add anniversaries and other occasions here.", action: { id: "add", label: "Add a date", icon: "plus" } })}</div>`);
      return;
    }
    if (!items.length) {
      paint($("list"), html`<div class="card">${emptyState({ icon: "search", title: "No matching dates", action: { id: "reset", label: "Clear filters", variant: "btn--secondary" }, compact: true })}</div>`);
      return;
    }
    const soon = items.filter((d) => d.daysLeft >= 0 && d.daysLeft <= 30);
    const later = items.filter((d) => d.daysLeft > 30);
    const past = items.filter((d) => d.daysLeft < 0);
    const section = (id, label, list) => list.length ? html`<section class="card card--list" aria-labelledby="dg-${id}">
      <header class="list-group__header"><h2 class="list-group__title" id="dg-${id}">${label}</h2><span class="text-sm text-muted">${list.length}</span></header>
      <ul class="list" role="list">${list.map(row)}</ul></section>` : "";
    paint($("list"), html`<div class="stack">${section("soon", "Next 30 days", soon)}${section("later", "Later", later)}${section("past", "Past one-time dates", past)}</div>`);
  }

  const setSearch = debounce((v) => { ui.q = v.trim(); draw(); }, 120);

  const off = combine(
    delegate(el, "input", "[data-search]", (e, t) => setSearch(t.value)),
    delegate(el, "click", "[data-filter]", (e, t) => { ui.filter = t.dataset.filter; setParams({ filter: ui.filter === "all" ? "" : ui.filter }); draw(); }),
    delegate(el, "click", ".countdown", (e, card) => { el.querySelector(`.list-item[data-id="${CSS.escape(card.dataset.id)}"]`) && focusRecord(el.querySelector('[data-region="list"]'), card.dataset.id); }),
    delegate(el, "click", "[data-action]", (e, t) => {
      const id = t.closest("[data-id]")?.dataset.id;
      switch (t.dataset.action) {
        case "add": openDateForm(); break;
        case "reset": ui.q = ""; ui.filter = "all"; el.querySelector("[data-search]").value = ""; setParams({ filter: "" }); draw(); break;
        case "edit": {
          if (id?.startsWith("birthday_")) { navigate("members", { focus: id.slice("birthday_".length), edit: "1" }); break; }
          const rec = store.find("dates", id);
          if (rec) openDateForm(rec);
          break;
        }
        case "remind": {
          const item = allImportantDates(store.getState()).find((x) => x.id === id);
          if (!item) break;
          if (item.source === "members") {
            const m = store.find("members", item.memberIds[0]);
            if (m) remindAbout("members", { ...m, next: item.next });
          } else remindAbout("dates", item);
          break;
        }
        case "delete": {
          const rec = store.find("dates", id);
          if (rec) deleteWithUndo({ collection: "dates", record: rec, label: rec.title, noun: "Date", icon: "dates" });
          break;
        }
      }
    }),
    store.subscribe((ev) => { if (store.touches(ev, "dates", "members", "reminders")) draw(); }),
  );

  draw();
  focusRecord($("list"), params.focus);
  return off;
}
