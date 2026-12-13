/**
 * Kinnest: centralized state & persistence.
 *
 * One store owns all structured application data. Modules never touch
 * localStorage directly: they read with `all()/find()` and write with
 * `add()/update()/remove()`, and every change is
 *   1. validated & normalized,
 *   2. persisted to localStorage (with quota / availability handling),
 *   3. broadcast to subscribers (pages, sidebar badges, notifications),
 *   4. optionally recorded in the family activity feed.
 *
 * Document *files* are not stored here: they live in IndexedDB (see files.js)
 * because localStorage is limited to ~5 MB of text.
 *
 * The API is deliberately small and synchronous so it can later be backed by
 * a REST/GraphQL client without changing the pages that use it.
 */

import { uid, deepClone, isPlainObject } from "./utils.js";
import { todayISO, toISODate, isISODate, isTime, CURRENCIES, DATE_FORMATS } from "./format.js";
import { createDemoData } from "./seed.js";

export const STORAGE_KEY = "kinnest.data.v1";
/** Small copy of display preferences read before first paint (index.html), whichever data key is active. */
export const UI_KEY = "kinnest.ui";
const LEGACY_KEY = "homehub_data";
const CORRUPT_PREFIX = `${STORAGE_KEY}.corrupt.`;
export const SCHEMA_VERSION = 1;
const ACTIVITY_LIMIT = 80;

export const COLLECTIONS = [
  "members", "groceries", "expenses", "events", "tasks", "reminders", "documents",
  "medicines", "appointments", "inventory", "dates", "contacts", "updates", "activity",
];

/** Field defaults per collection: applied on load and on create. */
const RECORD_DEFAULTS = {
  members: { name: "", relation: "", color: "terracotta", avatar: "", phone: "", email: "", birthday: "", notes: "" },
  groceries: { name: "", category: "Pantry", quantity: 1, unit: "pcs", price: 0, purchased: false, purchasedAt: null, notes: "", addedBy: "", linkType: "", linkId: "", expenseId: "", restocked: 0 },
  expenses: { title: "", amount: 0, category: "Other", date: "", paymentMethod: "Cash", description: "", memberId: "" },
  events: { title: "", date: "", startTime: "", endTime: "", allDay: false, category: "Family", description: "", location: "", memberIds: [] },
  tasks: { title: "", description: "", type: "chore", dueDate: "", priority: "medium", memberIds: [], completed: false, completedAt: null, repeat: "none", repeatDay: 0 },
  reminders: { title: "", date: "", time: "", category: "General", memberIds: [], notes: "", completed: false, notify: true, notifiedAt: null, repeat: "none", repeatDay: 0, linkType: "", linkId: "" },
  documents: { title: "", category: "Personal", memberId: "", notes: "", fileName: "", fileType: "", fileSize: 0, hasFile: false, expiryDate: "" },
  medicines: { name: "", dosage: "", frequency: "Once daily", memberId: "", startDate: "", endDate: "", stock: 0, refillAt: 5, refillDate: "", notes: "", active: true },
  appointments: { title: "", doctor: "", specialty: "", hospital: "", address: "", phone: "", date: "", time: "", memberId: "", notes: "", status: "upcoming" },
  inventory: { name: "", category: "Household", quantity: 1, unit: "pcs", minQuantity: 0, location: "", purchaseDate: "", condition: "Good", notes: "" },
  dates: { title: "", type: "birthday", date: "", recurring: true, memberIds: [], notes: "" },
  contacts: { name: "", relationship: "", category: "Family", phone: "", phone2: "", address: "", notes: "", favorite: false },
  updates: { title: "", body: "", authorId: "", important: false, pinned: false },
  activity: { message: "", collection: "", icon: "", at: 0 },
};

/**
 * Stricter rules for fields whose shape the app relies on. Anything else
 * (an imported backup, an edited localStorage value) falls back safely:
 * a bad date or time becomes empty, an unknown option becomes the default,
 * and counts/amounts can't go negative.
 */
const DATE_FIELDS = {
  members: ["birthday"], expenses: ["date"], events: ["date"], tasks: ["dueDate"], reminders: ["date"],
  documents: ["expiryDate"], medicines: ["startDate", "endDate", "refillDate"], appointments: ["date"],
  inventory: ["purchaseDate"], dates: ["date"],
};
const TIME_FIELDS = { events: ["startTime", "endTime"], reminders: ["time"], appointments: ["time"] };
const REPEATS = ["none", "daily", "weekly", "monthly"];
const LINK_TYPES = ["", "events", "appointments", "medicines", "dates", "documents", "inventory", "members", "tasks"];
const ENUM_FIELDS = {
  members: { color: ["terracotta", "sage", "ochre", "slate", "rose", "umber"] },
  events: { category: ["Family", "School", "Work", "Health", "Sports", "Errands", "Social", "Other"] },
  tasks: { type: ["chore", "task"], priority: ["low", "medium", "high"], repeat: REPEATS },
  reminders: { repeat: REPEATS, linkType: LINK_TYPES },
  groceries: { linkType: LINK_TYPES },
  appointments: { status: ["upcoming", "completed", "cancelled"] },
  inventory: { condition: ["New", "Good", "Fair", "Needs repair"] },
  dates: { type: ["birthday", "anniversary", "occasion", "event", "holiday"] },
};
const NON_NEGATIVE = ["quantity", "price", "amount", "stock", "refillAt", "minQuantity", "fileSize", "restocked"];

/**
 * Settings shared by the whole family when accounts are on (synced to the
 * cloud). Everything else (theme, date format, notification choices, which
 * member you are…) is personal to each person and device.
 */
export const FAMILY_SETTING_KEYS = ["familyName", "currency", "monthlyBudget", "groceryCategories", "expenseCategories", "documentCategories", "inventoryCategories"];

export const DEFAULT_SETTINGS = {
  profile: { name: "Sara Rahman", email: "", memberId: "" },
  familyName: "The Rahman Family",
  currency: "PKR",
  dateFormat: "DD MMM YYYY",
  timeFormat: "12h",
  weekStartsOn: 1,
  theme: "light", // light | dark | system
  monthlyBudget: 120000,
  notifications: {
    browser: false,
    reminders: true,
    tasks: true,
    appointments: true,
    budget: true,
    refills: true,
    lowStock: true,
    dates: true,
  },
  groceryCategories: ["Produce", "Dairy", "Bakery", "Meat & Fish", "Pantry", "Beverages", "Snacks", "Frozen", "Household", "Personal Care"],
  expenseCategories: ["Groceries", "Bills & Utilities", "Rent & Housing", "Transport", "Education", "Health", "Dining Out", "Shopping", "Entertainment", "Other"],
  documentCategories: ["Identity", "Property", "Financial", "Medical", "Education", "Insurance", "Vehicle", "Personal"],
  inventoryCategories: ["Kitchen", "Cleaning", "Toiletries", "Appliances", "Electronics", "Furniture", "Tools", "Household"],
  // Which linked modules the calendar shows next to its own events.
  calendarLayers: ["events", "appointments", "dates", "tasks", "reminders"],
  readNotifications: [],
  dismissedNotifications: [],
  sidebarCollapsed: false,
};

/* ------------------------------------------------------------ Internals --- */

let state = null;
let storageKey = STORAGE_KEY;
let lastUI = null; // last display preferences written to UI_KEY
let storageAvailable = true;
let batchDepth = 0;
let pendingEvents = [];
const listeners = new Set();

function emptyState() {
  const s = {
    version: SCHEMA_VERSION,
    meta: { createdAt: Date.now(), updatedAt: Date.now(), demo: false, migratedFrom: null },
    settings: deepClone(DEFAULT_SETTINGS),
  };
  COLLECTIONS.forEach((c) => (s[c] = []));
  return s;
}

/** Merge saved settings onto defaults so new preferences always exist. */
function normalizeSettings(saved) {
  const base = deepClone(DEFAULT_SETTINGS);
  if (!isPlainObject(saved)) return base;
  const out = { ...base, ...saved };
  out.profile = { ...base.profile, ...(isPlainObject(saved.profile) ? saved.profile : {}) };
  out.notifications = { ...base.notifications, ...(isPlainObject(saved.notifications) ? saved.notifications : {}) };
  for (const key of ["groceryCategories", "expenseCategories", "documentCategories", "inventoryCategories", "readNotifications", "dismissedNotifications", "calendarLayers"]) {
    out[key] = Array.isArray(saved[key]) ? [...new Set(saved[key].filter((v) => typeof v === "string" && v.trim()))] : base[key];
  }
  if (!["light", "dark", "system"].includes(out.theme)) out.theme = "light";
  if (!CURRENCIES.some((c) => c.code === out.currency)) out.currency = base.currency;
  if (!DATE_FORMATS.some((f) => f.value === out.dateFormat)) out.dateFormat = base.dateFormat;
  if (!["12h", "24h"].includes(out.timeFormat)) out.timeFormat = base.timeFormat;
  if (typeof out.familyName !== "string" || !out.familyName.trim()) out.familyName = base.familyName;
  if (typeof out.profile.name !== "string") out.profile.name = base.profile.name;
  if (typeof out.profile.memberId !== "string") out.profile.memberId = "";
  out.calendarLayers = out.calendarLayers.filter((l) => base.calendarLayers.includes(l));
  out.sidebarCollapsed = Boolean(out.sidebarCollapsed);
  out.monthlyBudget = Math.max(0, Number(out.monthlyBudget) || 0);
  out.weekStartsOn = Number(out.weekStartsOn) === 0 ? 0 : 1;
  return out;
}

/** Apply defaults & coerce types; returns null for unusable records. */
function normalizeRecord(collection, record) {
  if (!isPlainObject(record)) return null;
  const defaults = RECORD_DEFAULTS[collection] ?? {};
  const out = { ...deepClone(defaults), ...record };
  out.id = typeof out.id === "string" && out.id ? out.id : uid(collection.slice(0, 3));
  out.createdAt = Number(out.createdAt) || Date.now();
  out.updatedAt = Number(out.updatedAt) || out.createdAt;
  for (const [key, def] of Object.entries(defaults)) {
    if (typeof def === "number") out[key] = Number.isFinite(Number(out[key])) ? Number(out[key]) : def;
    else if (typeof def === "boolean") out[key] = Boolean(out[key]);
    else if (Array.isArray(def)) out[key] = Array.isArray(out[key]) ? out[key].filter((v) => v !== null && v !== undefined) : [];
    else if (typeof def === "string") out[key] = out[key] === null || out[key] === undefined ? "" : String(out[key]);
  }
  for (const key of DATE_FIELDS[collection] ?? []) if (out[key] && !isISODate(out[key])) out[key] = "";
  // Spending is grouped by month, so an undated expense would vanish: file it under the day it was recorded.
  if (collection === "expenses" && !out.date) out.date = toISODate(new Date(out.createdAt));
  for (const key of TIME_FIELDS[collection] ?? []) if (out[key] && !isTime(out[key])) out[key] = "";
  for (const [key, allowed] of Object.entries(ENUM_FIELDS[collection] ?? {})) if (!allowed.includes(out[key])) out[key] = defaults[key];
  for (const key of NON_NEGATIVE) if (key in defaults && out[key] < 0) out[key] = 0;
  if ("repeatDay" in defaults) out.repeatDay = Number.isInteger(out.repeatDay) && out.repeatDay >= 0 && out.repeatDay <= 31 ? out.repeatDay : 0;
  if (Array.isArray(out.memberIds)) out.memberIds = [...new Set(out.memberIds.filter((v) => typeof v === "string" && v))];
  if ("linkType" in defaults && !out.linkType) out.linkId = ""; // a link needs both halves
  return out;
}

/** Validate a whole state object (from storage or an import). */
function sanitizeState(raw) {
  const s = emptyState();
  if (!isPlainObject(raw)) return s;
  s.meta = { ...s.meta, ...(isPlainObject(raw.meta) ? raw.meta : {}) };
  s.settings = normalizeSettings(raw.settings);
  for (const c of COLLECTIONS) {
    const list = Array.isArray(raw[c]) ? raw[c] : [];
    const seen = new Set();
    s[c] = list
      .map((r) => normalizeRecord(c, r))
      .filter((r) => r && !seen.has(r.id) && seen.add(r.id)); // drop invalid & duplicate ids
  }
  s.activity = s.activity.sort((a, b) => b.at - a.at).slice(0, ACTIVITY_LIMIT);
  return s;
}

/* --------------------------------------------------- Legacy (HomeHub) --- */

/** Convert "08:00 PM" → "20:00"; passes through "20:00". */
function to24h(value) {
  if (!value) return "";
  const m = String(value).trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!m) return "";
  let h = Number(m[1]);
  if (m[3]) h = (h % 12) + (m[3].toUpperCase() === "PM" ? 12 : 0);
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

/** "2 packs" → { quantity: 2, unit: "packs" }. */
function splitQuantity(value) {
  const m = String(value ?? "").trim().match(/^(\d+(?:\.\d+)?)\s*(.*)$/);
  return m ? { quantity: Number(m[1]), unit: m[2] || "pcs" } : { quantity: 1, unit: String(value || "pcs") };
}

/** Map data saved by the previous HomeHub prototype onto the Kinnest schema. */
function migrateLegacy(legacy) {
  const s = emptyState();
  s.meta.migratedFrom = "homehub";
  if (typeof legacy.familyName === "string" && legacy.familyName.trim()) s.settings.familyName = legacy.familyName;
  const list = (k) => (Array.isArray(legacy[k]) ? legacy[k] : []);

  s.groceries = list("groceries").map((g) => ({ name: g.name, category: g.category || "Pantry", ...splitQuantity(g.quantity), price: Number(g.price) || 0, purchased: !!g.purchased }));
  s.expenses = list("expenses").map((e) => ({ title: e.title, amount: Number(e.amount) || 0, category: e.category || "Other", date: e.date || todayISO() }));
  s.events = list("calendar").map((e) => ({ title: e.title, date: e.date, startTime: to24h(e.time), description: e.description || "" }));
  s.tasks = list("tasks").map((t) => ({ title: t.title, dueDate: t.due || "", completed: !!t.completed, description: t.assigned ? `Assigned to: ${t.assigned}` : "" }));
  s.reminders = list("reminders").map((r) => ({ title: r.title, date: r.date, time: to24h(r.time), notes: r.notes || "" }));
  s.documents = list("documents").map((d) => ({ title: d.name, category: d.category || "Personal", notes: [d.holder, d.reference].filter(Boolean).join(" · ") }));
  s.inventory = list("inventory").map((i) => ({ name: i.name, category: i.category || "Household", ...splitQuantity(i.quantity), location: i.location || "" }));
  s.members = list("members").map((m) => ({ name: m.name, relation: m.relation || "", phone: m.phone === "Not added" ? "" : m.phone || "", birthday: m.birthday || "" }));
  s.contacts = list("contacts").map((c) => ({ name: c.name, phone: c.phone || "", relationship: c.type || "", notes: c.notes || "", category: "Services" }));

  return sanitizeState(s);
}

/* ---------------------------------------------------------- Persistence --- */

/** Keys of copies kept by a recovery (uses the standard Storage API: key(i) / length). */
function recoveryKeys() {
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k?.startsWith(CORRUPT_PREFIX)) keys.push(k);
  }
  return keys;
}

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    storageAvailable = false;
    return null;
  }
}

function persist() {
  if (!storageAvailable) return;
  state.meta.updatedAt = Date.now();
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    const ui = JSON.stringify({ theme: state.settings.theme, sidebarCollapsed: state.settings.sidebarCollapsed });
    if (ui !== lastUI) {
      localStorage.setItem(UI_KEY, ui);
      lastUI = ui;
    }
  } catch (error) {
    const quota = error?.name === "QuotaExceededError" || error?.code === 22;
    emit({
      type: "error",
      message: quota
        ? "Browser storage is full. Remove some data or export a backup."
        : "Your changes could not be saved in this browser.",
    });
  }
}

function emit(event) {
  if (batchDepth > 0) {
    pendingEvents.push(event);
    return;
  }
  listeners.forEach((fn) => {
    try {
      fn(event, state);
    } catch (err) {
      console.error("[store] listener failed", err);
    }
  });
}

function commit(event) {
  if (batchDepth === 0) persist();
  emit(event);
}

function assertCollection(collection) {
  if (!COLLECTIONS.includes(collection)) throw new Error(`Unknown collection "${collection}"`);
}

function logActivity(message, collection, icon) {
  if (!message) return;
  state.activity.unshift(normalizeRecord("activity", { message, collection, icon, at: Date.now() }));
  if (state.activity.length > ACTIVITY_LIMIT) state.activity.length = ACTIVITY_LIMIT;
}

/* ------------------------------------------------------------ Public API --- */

/**
 * Load state. Returns info about where the data came from.
 *
 * Without accounts (the default key): saved Kinnest data → migrated HomeHub
 * data → demo data. With accounts, each person's copy of each family is
 * cached under its own key so it opens instantly and works offline; a new
 * cache starts empty and is filled from the cloud by sync.js.
 */
let storageListener = null;
export function init({ key = STORAGE_KEY } = {}) {
  storageKey = key;
  const isLocal = key === STORAGE_KEY;
  const saved = readStorage(key);
  let source = "saved";

  if (saved) {
    try {
      state = sanitizeState(JSON.parse(saved));
    } catch {
      // Corrupted JSON: keep a copy for recovery instead of silently discarding it.
      // Only the latest copy is kept, so repeated failures can't fill the browser's storage.
      try {
        recoveryKeys().forEach((k) => localStorage.removeItem(k));
        localStorage.setItem(`${CORRUPT_PREFIX}${Date.now()}`, saved);
      } catch { /* ignore */ }
      state = isLocal ? sanitizeState(createDemoData()) : emptyState();
      state.meta.demo = isLocal;
      source = "recovered";
    }
  } else if (isLocal) {
    const legacy = readStorage(LEGACY_KEY);
    let migrated = null;
    if (legacy) {
      try { migrated = migrateLegacy(JSON.parse(legacy)); } catch { migrated = null; }
    }
    if (migrated) {
      state = migrated;
      source = "migrated";
    } else {
      state = sanitizeState(createDemoData());
      state.meta.demo = true;
      source = "demo";
    }
    persist();
  } else {
    state = emptyState();
    state.settings.familyName = "";
    state.settings.profile = { name: "", email: "", memberId: "" };
    source = "empty";
    persist();
  }

  // Keep tabs in sync: another tab saved → reload and re-render.
  if (storageListener) window.removeEventListener("storage", storageListener);
  storageListener = (e) => {
    if (e.key !== storageKey || !e.newValue) return;
    try {
      state = sanitizeState(JSON.parse(e.newValue));
      emit({ type: "sync" });
    } catch { /* ignore malformed external writes */ }
  };
  window.addEventListener("storage", storageListener);

  return { source, storageAvailable };
}

/** The key the current data is saved under. */
export const activeStorageKey = () => storageKey;

/** Read another saved copy without loading it (e.g. "bring this device's data into the new family"). */
export function peekSaved(key = STORAGE_KEY) {
  const raw = readStorage(key);
  if (!raw) return null;
  try { return sanitizeState(JSON.parse(raw)); } catch { return null; }
}

/* ---------------------------------------------------- Cloud (sync.js) --- */

/** Normalise a record exactly as the store would, without saving it. */
export function normalized(collection, data) {
  assertCollection(collection);
  return normalizeRecord(collection, data);
}

const newestFirst = (collection) => (a, b) =>
  collection === "activity" ? b.at - a.at : b.createdAt - a.createdAt;

/**
 * Replace every record with the family's data from the cloud. Personal
 * preferences are kept; shared family settings come from the cloud.
 */
export function hydrate({ records = {}, familySettings = {} } = {}) {
  const next = emptyState();
  next.meta = { ...state.meta, demo: false, hydratedAt: Date.now() };
  next.settings = normalizeSettings({ ...state.settings, ...pickFamilySettings(familySettings) });
  for (const c of COLLECTIONS) {
    const seen = new Set();
    next[c] = (records[c] ?? [])
      .map((r) => normalizeRecord(c, r))
      .filter((r) => r && !seen.has(r.id) && seen.add(r.id))
      .sort(newestFirst(c));
  }
  next.activity = next.activity.slice(0, ACTIVITY_LIMIT);
  state = next;
  persist();
  emit({ type: "replace", remote: true });
}

/** Apply one change made by another family member. `data` null = deleted. */
export function applyRemote(collection, id, data) {
  assertCollection(collection);
  const list = state[collection];
  const index = list.findIndex((r) => r.id === id);
  if (data == null) {
    if (index === -1) return;
    list.splice(index, 1);
  } else {
    const record = normalizeRecord(collection, { ...data, id });
    if (!record) return;
    if (index === -1) {
      list.push(record);
      list.sort(newestFirst(collection));
      if (collection === "activity" && list.length > ACTIVITY_LIMIT) list.length = ACTIVITY_LIMIT;
    } else {
      list[index] = record;
    }
  }
  persist();
  emit({ type: "sync", collection, remote: true });
}

/** Apply shared family settings changed by another member. */
export function applyRemoteSettings(familySettings) {
  const patch = pickFamilySettings(familySettings);
  if (!Object.keys(patch).length) return;
  state.settings = normalizeSettings({ ...state.settings, ...patch });
  persist();
  emit({ type: "settings", patch, remote: true });
}

export function pickFamilySettings(settings) {
  const out = {};
  if (!isPlainObject(settings)) return out;
  for (const k of FAMILY_SETTING_KEYS) if (k in settings) out[k] = settings[k];
  return out;
}

export const isStorageAvailable = () => storageAvailable;

/** The unreadable data kept by the last recovery, as text (or null). */
export function recoveredCopy() {
  try {
    const key = recoveryKeys().sort().pop();
    return key ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}
export const getState = () => state;
export const getSettings = () => state.settings;

/** All records of a collection. Treat the returned array as read-only. */
export function all(collection) {
  assertCollection(collection);
  return state[collection];
}

export function find(collection, id) {
  assertCollection(collection);
  return state[collection].find((r) => r.id === id) ?? null;
}

/**
 * Create a record. Returns the stored record.
 * @param {object} [opts] { activity: "Sara added Milk", icon: "groceries" }
 */
export function add(collection, data, opts = {}) {
  assertCollection(collection);
  const record = normalizeRecord(collection, { ...data, id: undefined, createdAt: Date.now(), updatedAt: Date.now() });
  state[collection].unshift(record);
  logActivity(opts.activity, collection, opts.icon);
  commit({ type: "add", collection, record });
  return record;
}

/** Shallow-merge a patch into a record. Returns the updated record or null. */
export function update(collection, id, patch, opts = {}) {
  assertCollection(collection);
  const list = state[collection];
  const index = list.findIndex((r) => r.id === id);
  if (index === -1) return null;
  const previous = list[index];
  const record = normalizeRecord(collection, { ...previous, ...patch, id, createdAt: previous.createdAt, updatedAt: Date.now() });
  list[index] = record;
  logActivity(opts.activity, collection, opts.icon);
  commit({ type: "update", collection, record, previous });
  return record;
}

/** Delete a record. Returns the removed record (useful for "undo"). */
export function remove(collection, id, opts = {}) {
  assertCollection(collection);
  const list = state[collection];
  const index = list.findIndex((r) => r.id === id);
  if (index === -1) return null;
  const [record] = list.splice(index, 1);
  logActivity(opts.activity, collection, opts.icon);
  commit({ type: "remove", collection, record });
  return record;
}

/** Put a previously removed record back (keeps its id). */
export function restore(collection, record) {
  assertCollection(collection);
  if (!record || find(collection, record.id)) return null;
  const r = normalizeRecord(collection, record);
  state[collection].unshift(r);
  commit({ type: "add", collection, record: r });
  return r;
}

/** Update preferences (deep-merges `profile` and `notifications`). */
export function updateSettings(patch) {
  const next = { ...state.settings, ...patch };
  if (patch.profile) next.profile = { ...state.settings.profile, ...patch.profile };
  if (patch.notifications) next.notifications = { ...state.settings.notifications, ...patch.notifications };
  state.settings = normalizeSettings(next);
  commit({ type: "settings", patch });
  return state.settings;
}

/** Run several writes as one save + one notification burst. */
export function batch(fn) {
  batchDepth++;
  try {
    fn();
  } finally {
    batchDepth--;
    if (batchDepth === 0) {
      persist();
      const events = pendingEvents;
      pendingEvents = [];
      if (events.length) emit({ type: "batch", events });
    }
  }
}

/** Add a free-form entry to the activity feed (e.g. "Exported a backup"). */
export function recordActivity(message, icon = "sparkle", collection = "") {
  logActivity(message, collection, icon);
  commit({ type: "activity" });
}

/**
 * Subscribe to changes. The listener receives (event, state).
 * Event types: add | update | remove | settings | batch | replace | sync | activity | error
 * Returns an unsubscribe function.
 */
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Does an event (or any event in a batch) touch one of these collections? */
export function touches(event, ...collections) {
  if (["replace", "sync"].includes(event.type)) return true;
  if (event.type === "batch") return event.events.some((e) => touches(e, ...collections));
  return collections.includes(event.collection) || (event.type === "settings" && collections.includes("settings"));
}

/* ------------------------------------------------- Import / export / reset --- */

export function exportData() {
  return {
    app: "Kinnest",
    exportedAt: new Date().toISOString(),
    note: "Document files are stored separately in the browser and are not included in this backup.",
    ...deepClone(state),
  };
}

/**
 * Delete a family member and detach them everywhere they are referenced
 * (assignments, authorship, "paid by", the signed-in profile), in one change.
 * Records they were linked to are kept, just no longer assigned to anyone.
 */
export function removeMember(id, opts = {}) {
  const member = find("members", id);
  if (!member) return null;
  const strip = (list) => list.filter((x) => x !== id);
  batch(() => {
    for (const c of ["events", "tasks", "reminders", "dates"]) {
      state[c].filter((r) => r.memberIds.includes(id)).forEach((r) => update(c, r.id, { memberIds: strip(r.memberIds) }));
    }
    for (const c of ["expenses", "documents", "medicines", "appointments"]) {
      state[c].filter((r) => r.memberId === id).forEach((r) => update(c, r.id, { memberId: "" }));
    }
    state.groceries.filter((g) => g.addedBy === id).forEach((g) => update("groceries", g.id, { addedBy: "" }));
    state.updates.filter((u) => u.authorId === id).forEach((u) => update("updates", u.id, { authorId: "" }));
    if (state.settings.profile.memberId === id) updateSettings({ profile: { memberId: "" } });
    remove("members", id, opts);
  });
  return member;
}

/** Throws a readable error if `payload` is not a backup this version can load. */
export function validateBackup(payload) {
  if (!isPlainObject(payload)) throw new Error("This file is not a Kinnest backup.");
  const looksLikeKinnest = payload.app === "Kinnest" || COLLECTIONS.some((c) => Array.isArray(payload[c]));
  if (!looksLikeKinnest) throw new Error("This file does not contain Kinnest data.");
  if (Number(payload.version) > SCHEMA_VERSION) throw new Error("This backup was made by a newer version of Kinnest.");
  return Object.fromEntries(COLLECTIONS.map((c) => [c, Array.isArray(payload[c]) ? payload[c].length : 0]));
}

/**
 * Replace all data with an imported backup after validation.
 * Throws an Error with a user-friendly message if the file is not usable.
 */
export function importData(payload) {
  validateBackup(payload);
  const next = sanitizeState(payload);
  next.meta.demo = false;
  next.meta.importedAt = Date.now();
  state = next;
  persist();
  emit({ type: "replace" });
  return { counts: Object.fromEntries(COLLECTIONS.map((c) => [c, state[c].length])) };
}

/** Remove all records (keeps preferences). Used by "Clear demo data". */
export function clearAllRecords() {
  const settings = state.settings;
  state = emptyState();
  state.settings = { ...settings, readNotifications: [], dismissedNotifications: [] };
  persist();
  emit({ type: "replace" });
}

/** Restore the sample family so the app can be demonstrated again. */
export function loadDemoData() {
  const settings = state.settings;
  state = sanitizeState(createDemoData());
  state.meta.demo = true;
  state.settings = { ...state.settings, theme: settings.theme, currency: settings.currency, dateFormat: settings.dateFormat, timeFormat: settings.timeFormat };
  persist();
  emit({ type: "replace" });
}

/** Approximate bytes used by Kinnest in localStorage. */
export function storageUsage() {
  const text = readStorage(storageKey) ?? "";
  return new Blob([text]).size;
}
