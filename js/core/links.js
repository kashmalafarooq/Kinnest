/**
 * Kinnest: links between records in different modules.
 *
 * A record can point at another one with two plain fields, `linkType` (the
 * source collection) and `linkId`. Grocery items added from a low-stock
 * household item or a medicine refill use it, and so do reminders created
 * with "Remind me" on an event, appointment, date or document.
 *
 * Links are resolved when they are read, never copied, so renaming the source
 * shows up everywhere, and a deleted source (which can still be undone) just
 * makes the link disappear instead of leaving a broken reference.
 */

import { memberById } from "./selectors.js";

const MODULES = {
  events: { module: "the calendar", icon: "calendar", route: "calendar", title: (r) => r.title },
  appointments: { module: "Medicine & Appointments", icon: "medicine", route: "health", params: { tab: "appointments" }, title: (r) => r.title },
  medicines: { module: "Medicine & Appointments", icon: "medicine", route: "health", title: (r) => r.name },
  dates: { module: "Important Dates", icon: "dates", route: "dates", title: (r) => r.title },
  documents: { module: "Documents", icon: "documents", route: "documents", title: (r) => r.title },
  inventory: { module: "Household Inventory", icon: "inventory", route: "inventory", title: (r) => r.name },
  members: { module: "Family Members", icon: "members", route: "members", title: (r) => `${r.name.split(" ")[0]}'s birthday` },
  tasks: { module: "Chores & Tasks", icon: "chores", route: "tasks", title: (r) => r.title },
};

export const linkableTypes = Object.keys(MODULES);

/**
 * @returns {{ type, id, record, title, module, icon, route, params } | null}
 *   null when there is no link or its source no longer exists.
 */
export function resolveLink(state, type, id) {
  const def = MODULES[type];
  if (!def || !id) return null;
  const record = type === "members" ? memberById(state, id) : state[type]?.find((r) => r.id === id);
  if (!record) return null;
  return { type, id, record, title: def.title(record), module: def.module, icon: def.icon, route: def.route, params: { ...(def.params ?? {}), focus: id } };
}

/** Items still to buy that were added for a given source record. */
export const openGroceriesFor = (state, type, id) =>
  state.groceries.filter((g) => !g.purchased && g.linkType === type && g.linkId === id);

/** Reminders (not done) that were set for a given source record. */
export const activeRemindersFor = (state, type, id) =>
  state.reminders.filter((r) => !r.completed && r.linkType === type && r.linkId === id);

/** The page that shows each collection (used to make activity entries clickable). */
const COLLECTION_ROUTES = {
  members: "members", groceries: "groceries", expenses: "expenses", events: "calendar", tasks: "tasks",
  reminders: "reminders", documents: "documents", medicines: "health", appointments: "health",
  inventory: "inventory", dates: "dates", contacts: "contacts", updates: "updates",
};
export const routeForCollection = (collection) => COLLECTION_ROUTES[collection] ?? "";
