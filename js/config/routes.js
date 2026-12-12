/**
 * Kinnest: route & navigation registry.
 *
 * Every module is declared once here: its URL, sidebar group, icon, page
 * header copy, and the page module that renders it. The sidebar, router,
 * global search and page titles are all driven from this list, so adding a
 * module means adding one entry.
 */

export const NAV_GROUPS = [
  { id: "overview", label: null },
  { id: "home", label: "Home" },
  { id: "plan", label: "Plan" },
  { id: "care", label: "Care" },
  { id: "family", label: "Family" },
];

export const ROUTES = [
  { id: "dashboard", path: "dashboard", group: "overview", icon: "dashboard", label: "Dashboard",
    title: "Dashboard", description: "Everything happening at home, at a glance.", load: () => import("../pages/dashboard.js") },

  { id: "groceries", path: "groceries", group: "home", icon: "groceries", label: "Groceries",
    title: "Groceries", description: "Your shared shopping list, organised by aisle.", load: () => import("../pages/groceries.js") },
  { id: "expenses", path: "expenses", group: "home", icon: "expenses", label: "Expenses",
    title: "Household expenses", description: "Track spending against your monthly budget.", load: () => import("../pages/expenses.js") },
  { id: "inventory", path: "inventory", group: "home", icon: "inventory", label: "Household Inventory",
    title: "Household inventory", description: "Know what you have, where it is and when to restock.", load: () => import("../pages/inventory.js") },

  { id: "calendar", path: "calendar", group: "plan", icon: "calendar", label: "Family Calendar",
    title: "Family calendar", description: "Everyone's plans in one shared calendar.", load: () => import("../pages/calendar.js") },
  { id: "tasks", path: "tasks", group: "plan", icon: "chores", label: "Chores & Tasks",
    title: "Chores & tasks", description: "Share the load and keep track of what's done.", load: () => import("../pages/tasks.js") },
  { id: "reminders", path: "reminders", group: "plan", icon: "reminders", label: "Reminders",
    title: "Reminders", description: "Never miss a bill, a pickup or a promise.", load: () => import("../pages/reminders.js") },
  { id: "dates", path: "dates", group: "plan", icon: "dates", label: "Important Dates",
    title: "Important dates", description: "Birthdays, anniversaries and the days that matter.", load: () => import("../pages/dates.js") },

  { id: "health", path: "health", group: "care", icon: "medicine", label: "Medicine & Appointments",
    title: "Medicine & appointments", description: "Medication schedules, refills and doctor visits. An organiser, not medical advice.", load: () => import("../pages/health.js") },
  { id: "documents", path: "documents", group: "care", icon: "documents", label: "Documents",
    title: "Documents", description: "Important family papers, safely in one place on this device.", load: () => import("../pages/documents.js") },
  { id: "contacts", path: "contacts", group: "care", icon: "emergency", label: "Emergency Contacts",
    title: "Emergency contacts", description: "The numbers you need, when you need them.", load: () => import("../pages/contacts.js") },

  { id: "members", path: "members", group: "family", icon: "members", label: "Family Members",
    title: "Family members", description: "Profiles, birthdays and who's responsible for what.", load: () => import("../pages/members.js") },
  { id: "updates", path: "updates", group: "family", icon: "updates", label: "Family Updates",
    title: "Family updates", description: "Announcements and news for the whole household.", load: () => import("../pages/updates.js") },

  { id: "settings", path: "settings", group: "footer", icon: "settings", label: "Settings",
    title: "Settings", description: "Your profile, family and app preferences.", load: () => import("../pages/settings.js") },
];

export const DEFAULT_ROUTE = "dashboard";

export const routeById = (id) => ROUTES.find((r) => r.id === id) ?? null;
export const routeByPath = (path) => ROUTES.find((r) => r.path === path) ?? null;
