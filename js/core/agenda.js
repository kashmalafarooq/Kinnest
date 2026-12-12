/**
 * Kinnest: the family's combined schedule.
 *
 * Calendar events, medical appointments, birthdays and important dates, task
 * due dates and reminders are stored by their own modules. This turns them
 * into one list of dated items so the calendar, dashboard and member profiles
 * all show the same schedule. Nothing is copied: each item points back to its
 * source record, so editing it in its own module updates every view.
 */

import { sortBy } from "./utils.js";
import { parseISODate, toISODate, toTimestamp, formatTime } from "./format.js";
import { allImportantDates } from "./selectors.js";

/** The kinds of item, in display order. `tone` reuses the calendar's event tones. */
export const LAYERS = [
  { id: "events", label: "Events", icon: "calendar" },
  { id: "appointments", label: "Appointments", icon: "medicine", tone: "rose" },
  { id: "dates", label: "Birthdays & dates", icon: "dates", tone: "ochre" },
  { id: "tasks", label: "Tasks due", icon: "chores", tone: "slate" },
  { id: "reminders", label: "Reminders", icon: "reminders", tone: "sage" },
];
export const ALL_LAYERS = LAYERS.map((l) => l.id);
const layer = (id) => LAYERS.find((l) => l.id === id);

const isoRange = (from, to) => {
  const out = [];
  const d = parseISODate(from);
  const end = parseISODate(to);
  while (d <= end) { out.push(toISODate(d)); d.setDate(d.getDate() + 1); }
  return out;
};

/** Occurrence of a (possibly recurring) date that falls in [from, to], or null. */
function occurrenceIn(item, from, to) {
  if (!item.recurring) return item.date >= from && item.date <= to ? item.date : null;
  const [, m, d] = item.date.split("-");
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
    // Feb 29 birthdays fall on Feb 28 in other years.
    const day = m === "02" && d === "29" && new Date(y, 1, 29).getMonth() !== 1 ? "28" : d;
    const iso = `${y}-${m}-${day}`;
    if (iso >= from && iso <= to && iso >= item.date) return iso;
  }
  return null;
}

/**
 * Every scheduled item between two ISO dates (inclusive), sorted by time.
 * @param {object} state  store state
 * @param {string} from   ISO date
 * @param {string} to     ISO date
 * @param {{ layers?: string[], memberId?: string, includeDone?: boolean }} [opts]
 * @returns {Array<{ kind, key, id, title, date, time, endTime, allDay, tone, icon, memberIds, meta, route, params, done, record }>}
 */
export function agendaItems(state, from, to, { layers = ALL_LAYERS, memberId = "", includeDone = false } = {}) {
  const on = new Set(layers);
  const forMember = (ids) => !memberId || ids.includes(memberId);
  const items = [];

  if (on.has("events")) {
    for (const e of state.events) {
      if (e.date < from || e.date > to || !forMember(e.memberIds)) continue;
      items.push({
        kind: "events", id: e.id, title: e.title, date: e.date,
        time: e.allDay ? "" : e.startTime, endTime: e.allDay ? "" : e.endTime, allDay: e.allDay || !e.startTime,
        category: e.category, memberIds: e.memberIds, meta: e.location,
        route: "calendar", params: { focus: e.id }, record: e,
      });
    }
  }
  if (on.has("appointments")) {
    for (const a of state.appointments) {
      if (!a.date || a.date < from || a.date > to || a.status === "cancelled" || !forMember([a.memberId])) continue;
      if (a.status === "completed" && !includeDone) continue;
      items.push({
        kind: "appointments", id: a.id, title: a.title, date: a.date, time: a.time, allDay: !a.time,
        memberIds: a.memberId ? [a.memberId] : [], meta: [a.doctor, a.hospital].filter(Boolean).join(" · "),
        route: "health", params: { tab: "appointments", focus: a.id }, done: a.status === "completed", record: a,
      });
    }
  }
  if (on.has("dates")) {
    for (const d of allImportantDates(state)) {
      const date = occurrenceIn(d, from, to);
      if (!date || !forMember(d.memberIds)) continue;
      items.push({
        kind: "dates", id: d.id, title: d.title, date, time: "", allDay: true, memberIds: d.memberIds,
        meta: d.type === "birthday" ? "Birthday" : d.type === "anniversary" ? "Anniversary" : "Important date",
        route: d.source === "members" ? "members" : "dates", params: d.source === "members" ? { profile: d.memberIds[0] } : { focus: d.id }, record: d,
      });
    }
  }
  if (on.has("tasks")) {
    for (const t of state.tasks) {
      if (!t.dueDate || t.dueDate < from || t.dueDate > to || !forMember(t.memberIds)) continue;
      if (t.completed && !includeDone) continue;
      items.push({
        kind: "tasks", id: t.id, title: t.title, date: t.dueDate, time: "", allDay: true, memberIds: t.memberIds,
        meta: t.type === "chore" ? "Chore due" : "Task due", route: "tasks", params: { focus: t.id }, done: t.completed, record: t,
      });
    }
  }
  if (on.has("reminders")) {
    for (const r of state.reminders) {
      if (!r.date || r.date < from || r.date > to || !forMember(r.memberIds)) continue;
      if (r.completed && !includeDone) continue;
      items.push({
        kind: "reminders", id: r.id, title: r.title, date: r.date, time: r.time, allDay: !r.time, memberIds: r.memberIds,
        meta: "Reminder", route: "reminders", params: { focus: r.id }, done: r.completed, record: r,
      });
    }
  }

  for (const it of items) {
    it.key = `${it.kind}:${it.id}:${it.date}`;
    it.icon = layer(it.kind).icon;
    it.tone = it.tone ?? layer(it.kind).tone; // events set their own tone from their category
  }
  // All-day items first, then by time; events before linked items at the same time.
  return sortBy(items, (i) => `${i.date} ${i.allDay ? "0" : "1"}${i.time || "00:00"} ${ALL_LAYERS.indexOf(i.kind)}`);
}

/** Items grouped by ISO date for a range: { "2026-12-14": [...] }. */
export function agendaByDay(state, from, to, opts) {
  const byDay = Object.fromEntries(isoRange(from, to).map((d) => [d, []]));
  for (const it of agendaItems(state, from, to, opts)) byDay[it.date]?.push(it);
  return byDay;
}

/** "All day", "9:30 AM" or "4:30 PM – 6:00 PM". */
export function agendaTimeLabel(it) {
  if (it.allDay || !it.time) return "All day";
  return it.endTime ? `${formatTime(it.time)} – ${formatTime(it.endTime)}` : formatTime(it.time);
}

/** Milliseconds timestamp used to order items across days. */
export const agendaTimestamp = (it) => toTimestamp(it.date, it.allDay ? "" : it.time);
