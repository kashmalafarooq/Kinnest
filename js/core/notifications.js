/**
 * Kinnest: notification centre logic.
 *
 * Notifications are *derived* from the data (overdue chores, low stock,
 * budget warnings…) rather than stored, so they always reflect the current
 * state and disappear on their own once resolved. Only the ids the user has
 * read or dismissed are persisted (in settings).
 */

import { todayISO, daysUntil, relativeDay, formatTime, money, relativePhrase } from "./format.js";
import {
  isOverdue, budgetStats, needsRefill, isLowStock, upcomingDates, upcomingAppointments, memberById,
} from "./selectors.js";

const SEVERITY_ORDER = { danger: 0, warning: 1, info: 2, success: 3 };

/**
 * Build the list of active notifications.
 * Each: { id, tone, icon, title, message, route, params }
 */
export function computeNotifications(state) {
  const prefs = state.settings.notifications;
  const dismissed = new Set(state.settings.dismissedNotifications);
  const out = [];
  const firstName = (id) => memberById(state, id)?.name.split(" ")[0];

  if (prefs.tasks) {
    for (const t of state.tasks) {
      if (t.completed || !t.dueDate) continue;
      const n = daysUntil(t.dueDate);
      if (n < 0) {
        out.push({ id: `task-overdue-${t.id}-${t.dueDate}`, tone: "danger", icon: "chores", title: `Overdue: ${t.title}`, message: `Was due ${relativePhrase(t.dueDate)}`, route: "tasks", params: { focus: t.id } });
      } else if (n === 0) {
        out.push({ id: `task-today-${t.id}-${t.dueDate}`, tone: "warning", icon: "chores", title: t.title, message: "Due today", route: "tasks", params: { focus: t.id } });
      }
    }
  }

  if (prefs.reminders) {
    for (const r of state.reminders) {
      if (r.completed || !r.date) continue;
      const n = daysUntil(r.date);
      if (n <= 0) {
        out.push({
          id: `reminder-${r.id}-${r.date}-${r.time}`,
          tone: n < 0 ? "danger" : "warning",
          icon: "reminders",
          title: r.title,
          message: n < 0 ? `Missed · ${relativeDay(r.date)}` : `Today${r.time ? ` at ${formatTime(r.time)}` : ""}`,
          route: "reminders",
          params: { focus: r.id },
        });
      }
    }
  }

  if (prefs.appointments) {
    for (const a of upcomingAppointments(state, 2)) {
      const who = firstName(a.memberId);
      out.push({ id: `appt-${a.id}-${a.date}`, tone: "info", icon: "medicine", title: `${a.title}${who ? ` · ${who}` : ""}`, message: `${relativeDay(a.date)}${a.time ? ` at ${formatTime(a.time)}` : ""} with ${a.doctor || "the doctor"}`, route: "health", params: { tab: "appointments", focus: a.id } });
    }
  }

  if (prefs.refills) {
    for (const m of state.medicines.filter(needsRefill)) {
      const who = firstName(m.memberId);
      out.push({ id: `refill-${m.id}-${m.stock}`, tone: "warning", icon: "medicine", title: `Refill ${m.name}${who ? ` for ${who}` : ""}`, message: `${m.stock} left in stock`, route: "health", params: { focus: m.id } });
    }
  }

  if (prefs.lowStock) {
    const low = state.inventory.filter(isLowStock);
    if (low.length) {
      out.push({ id: `lowstock-${low.map((i) => `${i.id}:${i.quantity}`).join(",")}`, tone: "warning", icon: "inventory", title: `${low.length} ${low.length === 1 ? "item is" : "items are"} running low`, message: low.slice(0, 3).map((i) => i.name).join(", ") + (low.length > 3 ? "…" : ""), route: "inventory", params: { filter: "low" } });
    }
  }

  if (prefs.budget) {
    const b = budgetStats(state);
    const month = todayISO().slice(0, 7);
    if (b.level === "over") {
      out.push({ id: `budget-over-${month}`, tone: "danger", icon: "expenses", title: "Monthly budget exceeded", message: `${money(-b.remaining)} over this month's budget`, route: "expenses" });
    } else if (b.level === "warning") {
      out.push({ id: `budget-warn-${month}`, tone: "warning", icon: "expenses", title: `${Math.round(b.ratio * 100)}% of budget used`, message: `${money(b.remaining)} left for this month`, route: "expenses" });
    }
  }

  if (prefs.dates) {
    for (const d of upcomingDates(state, 3)) {
      out.push({ id: `date-${d.id}-${d.next}`, tone: "info", icon: "dates", title: d.title, message: d.daysLeft === 0 ? "Today 🎉" : relativeDay(d.next), route: "dates", params: { focus: d.id } });
    }
  }

  for (const doc of state.documents) {
    if (!doc.expiryDate) continue;
    const n = daysUntil(doc.expiryDate);
    if (n !== null && n <= 30) {
      out.push({ id: `doc-expiry-${doc.id}-${doc.expiryDate}`, tone: n < 0 ? "danger" : "warning", icon: "documents", title: `${doc.title} ${n < 0 ? "has expired" : "expires soon"}`, message: n < 0 ? relativeDay(doc.expiryDate) : `Expires ${relativePhrase(doc.expiryDate)}`, route: "documents", params: { focus: doc.id } });
    }
  }

  return out
    .filter((n) => !dismissed.has(n.id))
    .sort((a, b) => SEVERITY_ORDER[a.tone] - SEVERITY_ORDER[b.tone]);
}

export function unreadCount(state, list = computeNotifications(state)) {
  const read = new Set(state.settings.readNotifications);
  return list.filter((n) => !read.has(n.id)).length;
}

/** Keep the persisted read/dismissed lists from growing forever. */
export function pruneIds(ids, activeIds, limit = 300) {
  const active = new Set(activeIds);
  return ids.filter((id) => active.has(id)).slice(-limit);
}
