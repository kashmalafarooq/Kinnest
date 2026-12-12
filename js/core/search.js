/**
 * Kinnest: global search.
 *
 * Searches every module from the top bar. Each source describes which
 * collection to search, which fields to match and how to present a result.
 * Selecting a result navigates to the module with `?focus=<id>`, and the
 * page scrolls to and highlights that record.
 */

import { matches } from "./utils.js";
import { formatDateShort, money, formatDate } from "./format.js";
import { allImportantDates } from "./selectors.js";

const SOURCES = [
  { collection: "groceries", label: "Groceries", icon: "groceries", route: "groceries",
    fields: ["name", "category", "notes"], title: (r) => r.name, meta: (r) => `${r.category} · ${r.purchased ? "Purchased" : "To buy"}` },
  { collection: "expenses", label: "Expenses", icon: "expenses", route: "expenses",
    fields: ["title", "category", "description", "paymentMethod"], title: (r) => r.title, meta: (r) => `${money(r.amount)} · ${formatDate(r.date)}` },
  { collection: "events", label: "Calendar", icon: "calendar", route: "calendar",
    fields: ["title", "description", "location", "category"], title: (r) => r.title, meta: (r) => formatDateShort(r.date) },
  { collection: "tasks", label: "Chores & tasks", icon: "chores", route: "tasks",
    fields: ["title", "description"], title: (r) => r.title, meta: (r) => (r.completed ? "Completed" : r.dueDate ? `Due ${formatDateShort(r.dueDate)}` : "No due date") },
  { collection: "reminders", label: "Reminders", icon: "reminders", route: "reminders",
    fields: ["title", "notes", "category"], title: (r) => r.title, meta: (r) => formatDateShort(r.date) },
  { collection: "documents", label: "Documents", icon: "documents", route: "documents",
    fields: ["title", "category", "notes", "fileName"], title: (r) => r.title, meta: (r) => r.category },
  { collection: "medicines", label: "Medicines", icon: "medicine", route: "health",
    fields: ["name", "dosage", "notes"], title: (r) => r.name, meta: (r) => r.dosage },
  { collection: "appointments", label: "Appointments", icon: "medicine", route: "health", params: { tab: "appointments" },
    fields: ["title", "doctor", "hospital", "specialty"], title: (r) => r.title, meta: (r) => `${r.doctor} · ${formatDateShort(r.date)}` },
  { collection: "inventory", label: "Inventory", icon: "inventory", route: "inventory",
    fields: ["name", "category", "location", "notes"], title: (r) => r.name, meta: (r) => `${r.location || r.category} · ${r.quantity} ${r.unit}` },
  { collection: "members", label: "Family", icon: "members", route: "members",
    fields: ["name", "relation", "email", "phone"], title: (r) => r.name, meta: (r) => r.relation },
  { collection: "contacts", label: "Emergency contacts", icon: "emergency", route: "contacts",
    fields: ["name", "relationship", "phone", "phone2", "address"], title: (r) => r.name, meta: (r) => `${r.relationship} · ${r.phone}` },
  { collection: "updates", label: "Family updates", icon: "updates", route: "updates",
    fields: ["title", "body"], title: (r) => r.title, meta: (r) => (r.important ? "Important" : "Update") },
];

/**
 * Search all modules. Returns groups: [{ label, icon, results: [...] }].
 * Each result: { id, title, meta, route, params }.
 */
export function searchAll(state, query, { perGroup = 4 } = {}) {
  const q = query.trim();
  if (q.length < 2) return [];
  const groups = [];

  for (const src of SOURCES) {
    const hits = state[src.collection].filter((r) => src.fields.some((f) => matches(r[f], q)));
    if (!hits.length) continue;
    groups.push({
      label: src.label,
      icon: src.icon,
      total: hits.length,
      results: hits.slice(0, perGroup).map((r) => ({
        id: r.id,
        title: src.title(r),
        meta: src.meta(r),
        route: src.route,
        params: { ...(src.params ?? {}), focus: r.id },
      })),
    });
  }

  // Important dates (including member birthdays derived from profiles)
  const dates = allImportantDates(state).filter((d) => matches(d.title, q));
  if (dates.length) {
    groups.push({
      label: "Important dates",
      icon: "dates",
      total: dates.length,
      results: dates.slice(0, perGroup).map((d) => ({ id: d.id, title: d.title, meta: formatDateShort(d.next), route: "dates", params: { focus: d.id } })),
    });
  }

  return groups;
}
