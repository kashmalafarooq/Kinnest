/**
 * Kinnest: derived data ("selectors").
 *
 * Pure functions that compute cross-module information from the store state.
 * The dashboard, notification centre, sidebar badges and individual pages all
 * use these, so a number shown in two places can never disagree.
 */

import { todayISO, daysUntil, nextOccurrence, monthKey, currentMonthKey, toTimestamp, yearsAt } from "./format.js";
import { sum, sortBy } from "./utils.js";

/* ---------------------------------------------------------------- Members --- */

export const memberById = (state, id) => state.members.find((m) => m.id === id) ?? null;
export const membersByIds = (state, ids = []) => ids.map((id) => memberById(state, id)).filter(Boolean);

/* -------------------------------------------------------------- Groceries --- */

export function groceryStats(state) {
  const items = state.groceries;
  const purchased = items.filter((g) => g.purchased);
  const pending = items.filter((g) => !g.purchased);
  return {
    total: items.length,
    purchased: purchased.length,
    pending: pending.length,
    progress: items.length ? purchased.length / items.length : 0,
    estimatedTotal: sum(items, (g) => g.price),
    remainingCost: sum(pending, (g) => g.price),
  };
}

/* --------------------------------------------------------------- Expenses --- */

export const expensesInMonth = (state, key = currentMonthKey()) => state.expenses.filter((e) => monthKey(e.date) === key);

export function budgetStats(state, key = currentMonthKey()) {
  const spent = sum(expensesInMonth(state, key), (e) => e.amount);
  const budget = Number(state.settings.monthlyBudget) || 0;
  const ratio = budget > 0 ? spent / budget : 0;
  return {
    spent,
    budget,
    remaining: budget - spent,
    ratio,
    level: budget <= 0 ? "none" : ratio >= 1 ? "over" : ratio >= 0.8 ? "warning" : "ok",
  };
}

/** Spending per category for a month, largest first. */
export function spendByCategory(state, key = currentMonthKey()) {
  const totals = {};
  for (const e of expensesInMonth(state, key)) totals[e.category] = (totals[e.category] || 0) + e.amount;
  return sortBy(Object.entries(totals).map(([category, total]) => ({ category, total })), (x) => x.total, "desc");
}

/** Totals for the last `n` months ending with the current month (oldest first). */
export function monthlyTotals(state, n = 6) {
  const now = new Date();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    return { key, month: d.getMonth(), year: d.getFullYear(), total: sum(expensesInMonth(state, key), (e) => e.amount) };
  });
}

/* ------------------------------------------------------------------ Tasks --- */

export const isOverdue = (task) => !task.completed && task.dueDate && daysUntil(task.dueDate) < 0;

export function taskStats(state) {
  const tasks = state.tasks;
  const done = tasks.filter((t) => t.completed).length;
  return {
    total: tasks.length,
    done,
    pending: tasks.length - done,
    overdue: tasks.filter(isOverdue).length,
    dueToday: tasks.filter((t) => !t.completed && t.dueDate === todayISO()).length,
    progress: tasks.length ? done / tasks.length : 0,
  };
}

/* -------------------------------------------------------------- Reminders --- */

export function upcomingReminders(state, days = 7) {
  return sortBy(
    state.reminders.filter((r) => !r.completed && r.date && daysUntil(r.date) <= days),
    (r) => toTimestamp(r.date, r.time)
  );
}

/* --------------------------------------------------------- Calendar events --- */

export function upcomingEvents(state, days = 14) {
  return sortBy(
    state.events.filter((e) => {
      const n = daysUntil(e.date);
      return n !== null && n >= 0 && n <= days;
    }),
    (e) => toTimestamp(e.date, e.startTime)
  );
}

/* ----------------------------------------------------------------- Health --- */

export const needsRefill = (m) => m.active && (m.stock <= m.refillAt || (m.refillDate && daysUntil(m.refillDate) <= 3));

export function upcomingAppointments(state, days = 30) {
  return sortBy(
    state.appointments.filter((a) => a.status === "upcoming" && a.date && daysUntil(a.date) >= 0 && daysUntil(a.date) <= days),
    (a) => toTimestamp(a.date, a.time)
  );
}

/* -------------------------------------------------------------- Inventory --- */

export const isLowStock = (item) => item.minQuantity > 0 && item.quantity <= item.minQuantity;

/* -------------------------------------------------------- Important dates --- */

/**
 * Important dates plus every member's birthday, each with its next
 * occurrence and countdown. Member birthdays are derived, not duplicated, so
 * editing a member's birthday updates this list automatically.
 */
export function allImportantDates(state) {
  const items = state.dates.map((d) => ({
    ...d,
    source: "dates",
    next: d.recurring ? nextOccurrence(d.date) : d.date,
  }));
  for (const m of state.members) {
    if (!m.birthday) continue;
    items.push({
      id: `birthday_${m.id}`,
      title: `${m.name.split(" ")[0]}'s birthday`,
      type: "birthday",
      date: m.birthday,
      recurring: true,
      memberIds: [m.id],
      notes: "",
      source: "members",
      next: nextOccurrence(m.birthday),
    });
  }
  return sortBy(
    items
      .map((d) => ({ ...d, daysLeft: daysUntil(d.next), turning: d.recurring ? yearsAt(d.date, d.next) : null }))
      .filter((d) => d.daysLeft !== null),
    (d) => (d.daysLeft < 0 ? 10000 + Math.abs(d.daysLeft) : d.daysLeft)
  );
}

export const upcomingDates = (state, days = 30) => allImportantDates(state).filter((d) => d.daysLeft >= 0 && d.daysLeft <= days);

/* --------------------------------------------------------------- Updates --- */

export const sortedUpdates = (state) =>
  [...state.updates].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.createdAt - a.createdAt);
