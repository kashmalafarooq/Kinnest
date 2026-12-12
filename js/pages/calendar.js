/**
 * Family calendar: month, week and day views of family events, plus the
 * appointments, birthdays, due tasks and reminders kept in other modules
 * (shown from the shared agenda, so they stay in sync with their source).
 */

import { html, render as paint, cx } from "../core/utils.js";
import {
  todayISO, toISODate, parseISODate, addDaysISO, startOfWeek, weekdayLabels, monthName, dayName,
  formatTime, formatDate, formatDateShort, relativeDay,
} from "../core/format.js";
import * as store from "../core/store.js";
import { membersByIds, memberById } from "../core/selectors.js";
import { setParams, href } from "../core/router.js";
import { agendaItems, LAYERS, agendaTimeLabel } from "../core/agenda.js";
import { formModal } from "../ui/form.js";
import { openModal } from "../ui/modal.js";
import { toast } from "../ui/toast.js";
import { pageHeader, emptyState, avatarStack, memberOptions, ic } from "../ui/components.js";
import { delegate, combine, actorName, deleteWithUndo, toolbarSelect, iconButton } from "../ui/kit.js";
import { remindAbout } from "../ui/connections.js";

export const EVENT_CATEGORIES = [
  { value: "Family", tone: "terracotta" },
  { value: "School", tone: "slate" },
  { value: "Work", tone: "umber" },
  { value: "Health", tone: "rose" },
  { value: "Sports", tone: "sage" },
  { value: "Errands", tone: "ochre" },
  { value: "Social", tone: "rose" },
  { value: "Other", tone: "umber" },
];
export const eventTone = (category) => EVENT_CATEGORIES.find((c) => c.value === category)?.tone ?? "umber";

const VIEWS = ["month", "week", "day"];

/** "4:30 PM – 6:00 PM", "All day", or "From 9:30 AM". */
export function eventTimeLabel(e) {
  if (e.allDay || !e.startTime) return "All day";
  return e.endTime ? `${formatTime(e.startTime)} – ${formatTime(e.endTime)}` : formatTime(e.startTime);
}

export function openEventForm(record = null, defaults = {}) {
  const values = record ?? { date: todayISO(), startTime: "", endTime: "", category: "Family", allDay: false, memberIds: [], ...defaults };
  const syncTimeFields = (allDay, form) => {
    form.querySelectorAll('[data-field="startTime"], [data-field="endTime"]').forEach((f) => { f.hidden = allDay; });
  };
  const modal = formModal({
    title: record ? "Edit event" : "New event",
    submitLabel: record ? "Save changes" : "Add to calendar",
    values,
    fields: [
      { name: "title", label: "Event", required: true, maxLength: 80, placeholder: "e.g. Parent–teacher meeting", autofocus: true, span: "full" },
      { name: "date", label: "Date", type: "date", required: true },
      { name: "allDay", label: "All day", type: "switch", switchLabel: "All-day event" },
      { name: "startTime", label: "Starts", type: "time" },
      {
        name: "endTime", label: "Ends", type: "time",
        validate: (v, all) => (!all.allDay && v && !all.startTime ? "Add a start time too." : !all.allDay && v && all.startTime && v <= all.startTime ? "The end time must be after the start time." : ""),
      },
      { name: "category", label: "Type", type: "select", options: EVENT_CATEGORIES.map((c) => c.value) },
      { name: "location", label: "Where", maxLength: 80, placeholder: "Optional" },
      { name: "memberIds", label: "Who's going", type: "members", options: memberOptions(store.all("members")) },
      { name: "description", label: "Notes", type: "textarea", rows: 2, maxLength: 400 },
    ],
    onChange: (v, form) => syncTimeFields(v.allDay, form),
    onSubmit: (v) => {
      if (v.allDay) { v.startTime = ""; v.endTime = ""; }
      if (record) {
        store.update("events", record.id, v);
        toast.success(`${v.title} updated.`);
      } else {
        store.add("events", v, { activity: `${actorName()} added ${v.title} to the calendar`, icon: "calendar" });
        toast.success(`${v.title} · ${formatDateShort(v.date)}${v.allDay || !v.startTime ? "" : `, ${formatTime(v.startTime)}`}`, { title: "Added to calendar" });
      }
    },
  });
  syncTimeFields(Boolean(values.allDay), modal.body.querySelector("form") ?? modal.body);
  return modal;
}

/** Read-only details with edit / delete. */
export function openEventDetails(event) {
  const state = store.getState();
  const people = membersByIds(state, event.memberIds);
  const modal = openModal({
    title: event.title,
    description: `${formatDate(event.date, { withWeekday: true })} · ${eventTimeLabel(event)}`,
    size: "sm",
    body: html`<dl class="details">
      <div><dt>Type</dt><dd><span class="ev-dot ev-dot--${eventTone(event.category)}"></span>${event.category}</dd></div>
      ${event.location ? html`<div><dt>Where</dt><dd>${event.location}</dd></div>` : ""}
      ${people.length ? html`<div><dt>Who</dt><dd class="details__people">${avatarStack(people, 6)} ${people.map((p) => p.name.split(" ")[0]).join(", ")}</dd></div>` : ""}
      ${event.description ? html`<div><dt>Notes</dt><dd class="pre-wrap">${event.description}</dd></div>` : ""}
    </dl>`,
    footer: html`
      <button type="button" class="btn btn--ghost btn--danger-text" data-del>${ic("trash")}Delete</button>
      <span class="modal__footer-spacer"></span>
      ${event.date >= todayISO() ? html`<button type="button" class="btn btn--secondary" data-remind>${ic("reminders")}Remind me</button>` : ""}
      <button type="button" class="btn btn--secondary" data-close>Close</button>
      <button type="button" class="btn btn--primary" data-edit>${ic("edit")}Edit</button>`,
  });
  modal.dialog.querySelector("[data-edit]").addEventListener("click", () => { modal.close(); openEventForm(event); });
  modal.dialog.querySelector("[data-remind]")?.addEventListener("click", () => { modal.close(); remindAbout("events", event); });
  modal.dialog.querySelector("[data-del]").addEventListener("click", () => { modal.close(); deleteWithUndo({ collection: "events", record: event, label: event.title, noun: "Event", icon: "calendar" }); });
}

export function render({ el, params }) {
  const LINKED = LAYERS.filter((l) => l.id !== "events");
  const ui = {
    view: VIEWS.includes(params.view) ? params.view : "month",
    date: parseISODate(params.date ?? "") ? params.date : todayISO(),
    member: params.member || "all",
  };
  if (params.focus) {
    const ev = store.find("events", params.focus);
    if (ev) { ui.date = ev.date; ui.view = params.view && VIEWS.includes(params.view) ? params.view : "day"; }
  }
  const layers = () => ["events", ...store.getSettings().calendarLayers.filter((l) => l !== "events")];

  paint(el, html`
    ${pageHeader({
      title: "Family calendar",
      description: "Everyone's plans in one place: events, appointments, birthdays, due tasks and reminders.",
      actions: html`<button type="button" class="btn btn--primary" data-action="add">${ic("plus")}New event</button>`,
    })}
    <div class="cal-toolbar">
      <div class="cal-toolbar__nav">
        <button type="button" class="btn btn--secondary btn--sm" data-action="today">Today</button>
        <button type="button" class="btn btn--secondary btn--icon btn--sm" data-action="prev" data-region="prev-label">${ic("chevron-left", "icon--sm")}</button>
        <button type="button" class="btn btn--secondary btn--icon btn--sm" data-action="next" data-region="next-label">${ic("chevron-right", "icon--sm")}</button>
        <h2 class="cal-toolbar__title" data-region="title" aria-live="polite"></h2>
      </div>
      <div class="cal-toolbar__right">
        <div data-region="member"></div>
        <div class="view-switch" role="group" aria-label="Calendar view" data-region="views"></div>
      </div>
    </div>
    <div class="cal-layers" role="group" aria-label="Also show" data-region="layers"></div>
    <div data-region="body"></div>`);

  const $ = (r) => el.querySelector(`[data-region="${r}"]`);

  /** Agenda items (events + linked modules) for a date range, honouring the filters. */
  const itemsIn = (from, to) => agendaItems(store.getState(), from, to, { layers: layers(), memberId: ui.member === "all" ? "" : ui.member })
    .map((it) => (it.kind === "events" ? { ...it, tone: eventTone(it.category) } : it));
  const on = (iso, list) => list.filter((it) => it.date === iso);
  const linkHref = (it) => href(it.route, it.params);
  const countLabel = (n) => `${n} ${n === 1 ? "item" : "items"}`;

  function chip(it) {
    const time = !it.allDay && it.time ? html`<span class="ev__time">${formatTime(it.time).replace(":00", "").replace(" ", "").toLowerCase()}</span>` : "";
    if (it.kind === "events") {
      return html`<button type="button" class="ev ev--${it.tone}" data-event="${it.id}" title="${it.title} · ${agendaTimeLabel(it)}">${time}<span class="ev__title">${it.title}</span></button>`;
    }
    return html`<a class="ev ev--linked ev--${it.tone}" href="${linkHref(it)}" title="${it.meta}: ${it.title}${!it.allDay && it.time ? `, ${formatTime(it.time)}` : ""}">${ic(it.icon, "ev__icon")}<span class="ev__title">${it.title}</span></a>`;
  }

  function card(it) {
    const people = membersByIds(store.getState(), it.memberIds);
    const inner = html`
      <span class="ev-card__time">${it.kind === "events" ? agendaTimeLabel(it) : html`${ic(it.icon, "icon--sm")}${it.meta}${!it.allDay && it.time ? ` · ${agendaTimeLabel(it)}` : ""}`}</span>
      <span class="ev-card__title">${it.title}</span>
      ${it.kind === "events" && it.meta ? html`<span class="ev-card__meta">${ic("pin", "icon--sm")}${it.meta}</span>` : ""}
      ${it.kind === "appointments" && it.meta ? html`<span class="ev-card__meta">${it.meta}</span>` : ""}`;
    return html`<article class="${cx("ev-card", `ev-card--${it.tone}`, it.kind !== "events" && "ev-card--linked")}" data-id="${it.id}">
      ${it.kind === "events"
        ? html`<button type="button" class="ev-card__open" data-event="${it.id}">${inner}</button>`
        : html`<a class="ev-card__open" href="${linkHref(it)}" aria-label="${it.title}: ${it.meta}, open in ${LAYERS.find((l) => l.id === it.kind).label}">${inner}</a>`}
      ${people.length ? html`<div class="ev-card__people">${avatarStack(people, 4, "xs")}</div>` : ""}
    </article>`;
  }

  /* ---- Month ---- */
  function drawMonth() {
    const anchor = parseISODate(ui.date);
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const start = startOfWeek(first);
    const today = todayISO();
    const days = Array.from({ length: 42 }, (_, i) => toISODate(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
    // Drop a trailing week that's entirely in the next month.
    const weeks = days.slice(35).every((d) => parseISODate(d).getMonth() !== anchor.getMonth()) ? 5 : 6;
    const list = itemsIn(days[0], days[weeks * 7 - 1]);
    const selected = on(ui.date, itemsIn(ui.date, ui.date));

    paint($("body"), html`<div class="cal-month-layout">
      <div class="card cal-month" role="grid" aria-label="${monthName(anchor.getMonth())} ${anchor.getFullYear()}">
        <div class="cal-month__head" role="row">${weekdayLabels().map((d, i) => html`<span role="columnheader" aria-label="${weekdayLabels(true)[i]}">${d}</span>`)}</div>
        ${Array.from({ length: weeks }, (_, w) => html`<div class="cal-month__week" role="row">
          ${days.slice(w * 7, w * 7 + 7).map((iso) => {
            const d = parseISODate(iso);
            const its = on(iso, list);
            const out = d.getMonth() !== anchor.getMonth();
            return html`<div role="gridcell" class="${cx("cal-cell", out && "is-outside", iso === today && "is-today", iso === ui.date && "is-selected")}" data-day="${iso}" aria-selected="${String(iso === ui.date)}">
              <button type="button" class="cal-cell__num" data-select="${iso}" tabindex="${iso === ui.date ? "0" : "-1"}"
                aria-label="${formatDate(iso, { withWeekday: true })}${its.length ? `, ${countLabel(its.length)}` : ""}${iso === today ? ", today" : ""}">${d.getDate()}</button>
              <div class="cal-cell__events">
                ${its.slice(0, 2).map(chip)}
                ${its.length > 2 ? html`<button type="button" class="cal-cell__more" data-select="${iso}">+${its.length - 2} more</button>` : ""}
              </div>
              ${its.length ? html`<span class="cal-cell__dots" aria-hidden="true">${its.slice(0, 3).map((it) => html`<i class="ev-dot ev-dot--${it.tone}"></i>`)}</span>` : ""}
            </div>`;
          })}
        </div>`)}
      </div>
      <aside class="card cal-agenda" aria-label="Selected day">
        <header class="card__header">
          <div><h3 class="card__title">${relativeDay(ui.date) === formatDateShort(ui.date) ? formatDateShort(ui.date) : `${relativeDay(ui.date)} · ${formatDateShort(ui.date)}`}</h3>
          <p class="card__subtitle">${selected.length ? countLabel(selected.length) : "Nothing planned"}</p></div>
          ${iconButton("plus", "Add an event on this day", `data-action="add-on" data-date="${ui.date}"`)}
        </header>
        ${selected.length ? html`<div class="stack stack--sm">${selected.map(card)}</div>`
          : html`<p class="text-sm text-muted">A free day. Select <strong>+</strong> to plan something.</p>`}
        ${drawUpcoming()}
      </aside>
    </div>`);
  }

  function drawUpcoming() {
    const from = todayISO();
    const upcoming = itemsIn(from, addDaysISO(from, 30)).filter((it) => it.date !== ui.date && !(it.kind === "tasks" && it.date === from)).slice(0, 5);
    if (!upcoming.length) return "";
    return html`<div class="cal-agenda__upcoming">
      <h4 class="eyebrow">Coming up</h4>
      <ul class="mini-list" role="list">${upcoming.map((it) => html`<li>
        ${it.kind === "events"
          ? html`<button type="button" class="mini-list__item" data-event="${it.id}"><span class="ev-dot ev-dot--${it.tone}"></span><span class="mini-list__title">${it.title}</span><span class="mini-list__meta">${relativeDay(it.date)}</span></button>`
          : html`<a class="mini-list__item" href="${linkHref(it)}">${ic(it.icon, "icon--sm mini-list__icon")}<span class="mini-list__title">${it.title}</span><span class="mini-list__meta">${relativeDay(it.date)}</span></a>`}
      </li>`)}</ul>
    </div>`;
  }

  /* ---- Week ---- */
  function drawWeek() {
    const start = startOfWeek(parseISODate(ui.date));
    const today = todayISO();
    const days = Array.from({ length: 7 }, (_, i) => toISODate(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
    const list = itemsIn(days[0], days[6]);
    paint($("body"), html`<div class="cal-week">
      ${days.map((iso) => {
        const d = parseISODate(iso);
        const its = on(iso, list);
        return html`<section class="${cx("cal-week__day card", iso === today && "is-today")}" aria-label="${formatDate(iso, { withWeekday: true })}" data-day="${iso}">
          <header class="cal-week__head">
            <button type="button" class="cal-week__date" data-open-day="${iso}" aria-label="Open ${formatDate(iso, { withWeekday: true })}">
              <span class="cal-week__dow">${dayName(d.getDay())}</span>
              <span class="cal-week__num">${d.getDate()}</span>
            </button>
            ${iconButton("plus", `Add an event on ${formatDateShort(iso)}`, `data-action="add-on" data-date="${iso}"`)}
          </header>
          <div class="stack stack--sm">${its.length ? its.map(card) : html`<p class="cal-week__empty">Free</p>`}</div>
        </section>`;
      })}
    </div>`);
  }

  /* ---- Day ---- */
  function drawDay() {
    const its = itemsIn(ui.date, ui.date);
    const allDay = its.filter((it) => it.allDay || !it.time);
    const timed = its.filter((it) => !it.allDay && it.time);
    paint($("body"), html`<div class="page-columns">
      <section class="card" aria-label="${formatDate(ui.date, { withWeekday: true })}">
        <header class="card__header">
          <div><h3 class="card__title">${formatDate(ui.date, { withWeekday: true })}</h3>
          <p class="card__subtitle">${relativeDay(ui.date)}${its.length ? ` · ${countLabel(its.length)}` : ""}</p></div>
          <button type="button" class="btn btn--secondary btn--sm" data-action="add-on" data-date="${ui.date}">${ic("plus", "icon--sm")}Add event</button>
        </header>
        ${!its.length ? emptyState({ icon: "calendar", title: "Nothing planned", message: "Add an event, or use the arrows to look at other days.", compact: true }) : html`
          ${allDay.length ? html`<div class="day-allday"><span class="eyebrow">All day</span><div class="stack stack--sm">${allDay.map(card)}</div></div>` : ""}
          <ol class="timeline" role="list">
            ${timed.map((it) => html`<li class="timeline__item">
              <span class="timeline__time">${formatTime(it.time)}</span>
              ${card(it)}
            </li>`)}
          </ol>`}
      </section>
      <aside class="card" aria-label="Coming up">${drawUpcoming() || html`<p class="text-sm text-muted">Nothing else coming up in the next month.</p>`}</aside>
    </div>`);
  }

  function title() {
    const d = parseISODate(ui.date);
    if (ui.view === "month") return `${monthName(d.getMonth())} ${d.getFullYear()}`;
    if (ui.view === "day") return formatDate(ui.date, { withWeekday: true });
    const s = startOfWeek(d);
    const e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6);
    return s.getMonth() === e.getMonth()
      ? `${s.getDate()}–${e.getDate()} ${monthName(e.getMonth())} ${e.getFullYear()}`
      : `${s.getDate()} ${monthName(s.getMonth(), false)} – ${e.getDate()} ${monthName(e.getMonth(), false)} ${e.getFullYear()}`;
  }

  function draw() {
    const state = store.getState();
    if (ui.member !== "all" && !memberById(state, ui.member)) ui.member = "all";
    $("title").textContent = title();
    const unit = { month: "month", week: "week", day: "day" }[ui.view];
    $("prev-label").setAttribute("aria-label", `Previous ${unit}`);
    $("next-label").setAttribute("aria-label", `Next ${unit}`);
    paint($("views"), html`${VIEWS.map((v) => html`<button type="button" class="${cx("view-switch__btn", v === ui.view && "is-active")}" data-view="${v}" aria-pressed="${String(v === ui.view)}">${v[0].toUpperCase() + v.slice(1)}</button>`)}`);
    paint($("member"), toolbarSelect("member", "Show plans for", [{ value: "all", label: "Everyone" }, ...state.members.map((m) => ({ value: m.id, label: m.name.split(" ")[0] }))], ui.member));
    const shown = layers();
    paint($("layers"), html`<span class="cal-layers__label">Also show</span>${LINKED.map((l) => html`
      <button type="button" class="${cx("cal-layer", `cal-layer--${l.tone}`)}" data-layer="${l.id}" aria-pressed="${String(shown.includes(l.id))}">
        <span class="cal-layer__check" aria-hidden="true">${ic("check", "icon--sm")}</span>${l.label}
      </button>`)}`);
    if (ui.view === "month") drawMonth();
    else if (ui.view === "week") drawWeek();
    else drawDay();
  }

  const go = (patch, { focusSelected = false } = {}) => {
    Object.assign(ui, patch);
    setParams({ view: ui.view === "month" ? "" : ui.view, date: ui.date === todayISO() ? "" : ui.date, member: ui.member === "all" ? "" : ui.member, focus: "" });
    draw();
    if (focusSelected) el.querySelector(`[data-select="${ui.date}"].cal-cell__num`)?.focus();
  };

  function shift(dir) {
    const d = parseISODate(ui.date);
    if (ui.view === "month") {
      const target = new Date(d.getFullYear(), d.getMonth() + dir, 1);
      const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
      target.setDate(Math.min(d.getDate(), last));
      go({ date: toISODate(target) });
    } else {
      go({ date: addDaysISO(ui.date, ui.view === "week" ? 7 * dir : dir) });
    }
  }

  const off = combine(
    delegate(el, "click", "[data-view]", (e, t) => go({ view: t.dataset.view })),
    delegate(el, "change", "[data-control]", (e, t) => go({ [t.dataset.control]: t.value })),
    delegate(el, "click", "[data-layer]", (e, t) => {
      const current = store.getSettings().calendarLayers;
      const id = t.dataset.layer;
      store.updateSettings({ calendarLayers: current.includes(id) ? current.filter((x) => x !== id) : [...current, id] });
      el.querySelector(`[data-layer="${id}"]`)?.focus();
    }),
    delegate(el, "click", "[data-event]", (e, t) => { const ev = store.find("events", t.dataset.event); if (ev) openEventDetails(ev); }),
    delegate(el, "click", "[data-select]", (e, t) => go({ date: t.dataset.select })),
    delegate(el, "click", "[data-open-day]", (e, t) => go({ date: t.dataset.openDay, view: "day" })),
    delegate(el, "click", ".cal-cell", (e, cell) => { if (!e.target.closest("button, a")) go({ date: cell.dataset.day }); }),
    delegate(el, "dblclick", ".cal-cell", (e, cell) => { if (!e.target.closest(".ev")) openEventForm(null, { date: cell.dataset.day }); }),
    delegate(el, "click", "[data-action]", (e, t) => {
      switch (t.dataset.action) {
        case "add": openEventForm(null, { date: ui.date < todayISO() ? todayISO() : ui.date, memberIds: ui.member !== "all" ? [ui.member] : [] }); break;
        case "add-on": openEventForm(null, { date: t.dataset.date, memberIds: ui.member !== "all" ? [ui.member] : [] }); break;
        case "today": go({ date: todayISO() }, { focusSelected: ui.view === "month" }); break;
        case "prev": shift(-1); break;
        case "next": shift(1); break;
      }
    }),
    // Arrow-key navigation between days in the month grid.
    delegate(el, "keydown", ".cal-cell__num", (e, t) => {
      const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      if (e.key === "Enter" && e.shiftKey) { e.preventDefault(); openEventForm(null, { date: ui.date }); return; }
      if (!delta && e.key !== "Home" && e.key !== "End") return;
      e.preventDefault();
      let next = delta ? addDaysISO(t.dataset.select, delta) : t.dataset.select;
      if (e.key === "Home") next = toISODate(startOfWeek(parseISODate(next)));
      if (e.key === "End") next = addDaysISO(toISODate(startOfWeek(parseISODate(next))), 6);
      go({ date: next }, { focusSelected: true });
    }),
    store.subscribe((ev) => {
      if (store.touches(ev, "events", "appointments", "dates", "tasks", "reminders", "members", "settings")) {
        const focused = document.activeElement?.dataset?.layer;
        draw();
        if (focused) el.querySelector(`[data-layer="${focused}"]`)?.focus();
      }
    }),
  );

  draw();
  if (params.focus) {
    requestAnimationFrame(() => {
      const c = el.querySelector(`.ev-card[data-id="${CSS.escape(params.focus)}"]`);
      c?.scrollIntoView({ block: "center", behavior: "smooth" });
      c?.classList.add("is-highlighted");
    });
  }
  return off;
}
