/**
 * Kinnest: date, time and currency formatting.
 *
 * All calendar dates are stored as local "YYYY-MM-DD" strings and times as
 * "HH:MM" (24h). Never use Date#toISOString() for calendar dates: it converts
 * to UTC and can shift the day for users east or west of Greenwich.
 *
 * The formatter follows the user's preferences (currency, date format,
 * 12/24-hour clock), set by the app through `configureFormat()`.
 */

const prefs = {
  currency: "PKR",
  dateFormat: "DD MMM YYYY",
  timeFormat: "12h",
  weekStartsOn: 1, // 0 = Sunday, 1 = Monday
};

let moneyFmt = null;
let moneyCompactFmt = null;

export const CURRENCIES = [
  { code: "PKR", label: "Pakistani Rupee (Rs)" },
  { code: "USD", label: "US Dollar ($)" },
  { code: "EUR", label: "Euro (€)" },
  { code: "GBP", label: "British Pound (£)" },
  { code: "AED", label: "UAE Dirham (AED)" },
  { code: "SAR", label: "Saudi Riyal (SAR)" },
  { code: "INR", label: "Indian Rupee (₹)" },
  { code: "CAD", label: "Canadian Dollar (CA$)" },
  { code: "AUD", label: "Australian Dollar (A$)" },
];

export const DATE_FORMATS = [
  { value: "DD MMM YYYY", label: "11 Dec 2026" },
  { value: "MMM DD, YYYY", label: "Dec 11, 2026" },
  { value: "DD/MM/YYYY", label: "11/12/2026" },
  { value: "MM/DD/YYYY", label: "12/11/2026" },
  { value: "YYYY-MM-DD", label: "2026-12-11" },
];

export function configureFormat(next = {}) {
  Object.assign(prefs, next);
  moneyFmt = null;
  moneyCompactFmt = null;
}

export const getWeekStart = () => prefs.weekStartsOn;

/* -------------------------------------------------------------- Currency --- */

function moneyFormatter(compact) {
  const opts = {
    style: "currency",
    currency: prefs.currency,
    currencyDisplay: "narrowSymbol",
    maximumFractionDigits: compact ? 1 : 2,
    minimumFractionDigits: 0,
  };
  if (compact) opts.notation = "compact";
  try {
    return new Intl.NumberFormat(undefined, opts);
  } catch {
    try {
      return new Intl.NumberFormat(undefined, { ...opts, currencyDisplay: "symbol" });
    } catch {
      // Unknown currency code: show a plain number rather than break every page.
      return new Intl.NumberFormat(undefined, { maximumFractionDigits: opts.maximumFractionDigits, notation: opts.notation });
    }
  }
}

/** 48250 → "Rs 48,250" (PKR) / "$48,250" (USD). */
export function money(amount) {
  moneyFmt ||= moneyFormatter(false);
  return moneyFmt.format(Number(amount) || 0);
}

/** 48250 → "Rs 48.3K": for chart axes and tight spaces. */
export function moneyCompact(amount) {
  moneyCompactFmt ||= moneyFormatter(true);
  return moneyCompactFmt.format(Number(amount) || 0);
}

export function currencySymbol() {
  const parts = (moneyFmt ||= moneyFormatter(false)).formatToParts(0);
  return parts.find((p) => p.type === "currency")?.value ?? prefs.currency;
}

export const number = (n, digits = 0) =>
  new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(Number(n) || 0);

/* ----------------------------------------------------------------- Dates --- */

const pad = (n) => String(n).padStart(2, "0");

/** Local Date → "YYYY-MM-DD". */
export function toISODate(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "YYYY-MM-DD" → local Date at midnight (or null if invalid). */
export function parseISODate(value) {
  if (!value || typeof value !== "string") return null;
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const [y, mo, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(y, mo - 1, day);
  // Reject dates JS would silently roll over (31 Feb → 3 Mar).
  if (Number.isNaN(d.getTime()) || d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== day) return null;
  return d;
}

/** True for a real calendar date written as "YYYY-MM-DD". */
export const isISODate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && parseISODate(value) !== null;

/** True for "HH:MM" in 24-hour time. */
export const isTime = (value) => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export const todayISO = () => toISODate(new Date());

export function addDays(date, days) {
  const d = date instanceof Date ? new Date(date) : parseISODate(date);
  if (!d) return null;
  d.setDate(d.getDate() + days);
  return d;
}

/** "YYYY-MM-DD" plus n days; "" if the date is invalid. */
export const addDaysISO = (iso, days) => {
  const d = addDays(iso, days);
  return d ? toISODate(d) : "";
};

/**
 * Next date for a repeating item ("daily" | "weekly" | "monthly").
 * Monthly repeats keep `anchorDay` (the day the user chose) and clamp it to
 * short months, so a bill due on the 31st is due 28 Feb, then 31 Mar again,
 * rather than drifting to the 28th for good. Returns "" if it can't repeat.
 */
export function nextRepeatDate(iso, repeat, anchorDay = 0) {
  const d = parseISODate(iso);
  if (!d) return "";
  if (repeat === "daily") return addDaysISO(iso, 1);
  if (repeat === "weekly") return addDaysISO(iso, 7);
  if (repeat !== "monthly") return "";
  const day = anchorDay >= 1 && anchorDay <= 31 ? anchorDay : d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, last));
  return toISODate(target);
}

/** The first repeat after `iso` that is not in the past (or "" if it doesn't repeat). */
export function nextRepeatFrom(iso, repeat, anchorDay = 0, today = todayISO()) {
  let next = nextRepeatDate(iso, repeat, anchorDay);
  for (let guard = 0; next && next < today && guard < 20000; guard++) next = nextRepeatDate(next, repeat, anchorDay);
  return next;
}

/** Day of the month of an ISO date (used as the anchor for monthly repeats). */
export const dayOfMonth = (iso) => parseISODate(iso)?.getDate() ?? 0;

export function startOfWeek(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diff = (d.getDay() - prefs.weekStartsOn + 7) % 7;
  d.setDate(d.getDate() - diff);
  return d;
}

export const isSameDay = (a, b) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** Whole days from today to the given date (negative = past). */
export function daysUntil(iso) {
  const d = parseISODate(iso);
  if (!d) return null;
  const today = parseISODate(todayISO());
  return Math.round((d - today) / 86400000);
}

/**
 * Next occurrence of a yearly date (birthday, anniversary) on or after today.
 * Feb 29 falls back to Feb 28 in non-leap years.
 */
export function nextOccurrence(iso) {
  const d = parseISODate(iso);
  if (!d) return null;
  const today = parseISODate(todayISO());
  const make = (year) => {
    const leapSafeDay = d.getMonth() === 1 && d.getDate() === 29 && !isLeapYear(year) ? 28 : d.getDate();
    return new Date(year, d.getMonth(), leapSafeDay);
  };
  if (d >= today) return toISODate(d); // first time hasn't happened yet
  let next = make(today.getFullYear());
  if (next < today) next = make(today.getFullYear() + 1);
  return toISODate(next);
}

const isLeapYear = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Years between a date and its next occurrence (age turning / anniversary number). */
export function yearsAt(iso, onISO) {
  const a = parseISODate(iso);
  const b = parseISODate(onISO);
  if (!a || !b) return null;
  return b.getFullYear() - a.getFullYear();
}

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const monthName = (i, long = true) => (long ? MONTHS_LONG : MONTHS_SHORT)[i];
export const dayName = (i, long = false) => (long ? DAYS_LONG : DAYS_SHORT)[i];

/** Weekday labels in the user's week order. */
export const weekdayLabels = (long = false) =>
  Array.from({ length: 7 }, (_, i) => dayName((i + prefs.weekStartsOn) % 7, long));

/** Format a "YYYY-MM-DD" (or Date) according to the user's date format. */
export function formatDate(value, { withWeekday = false } = {}) {
  const d = value instanceof Date ? value : parseISODate(value);
  if (!d) return "";
  const DD = pad(d.getDate());
  const MM = pad(d.getMonth() + 1);
  const YYYY = d.getFullYear();
  const MMM = MONTHS_SHORT[d.getMonth()];
  const out = {
    "DD MMM YYYY": `${d.getDate()} ${MMM} ${YYYY}`,
    "MMM DD, YYYY": `${MMM} ${d.getDate()}, ${YYYY}`,
    "DD/MM/YYYY": `${DD}/${MM}/${YYYY}`,
    "MM/DD/YYYY": `${MM}/${DD}/${YYYY}`,
    "YYYY-MM-DD": `${YYYY}-${MM}-${DD}`,
  }[prefs.dateFormat] ?? `${d.getDate()} ${MMM} ${YYYY}`;
  return withWeekday ? `${DAYS_SHORT[d.getDay()]}, ${out}` : out;
}

/** Short date without year when it is this year: "Mon, 15 Dec". */
export function formatDateShort(value) {
  const d = value instanceof Date ? value : parseISODate(value);
  if (!d) return "";
  const sameYear = d.getFullYear() === new Date().getFullYear();
  const usFirst = prefs.dateFormat.startsWith("MM") || prefs.dateFormat.startsWith("MMM");
  const core = usFirst ? `${MONTHS_SHORT[d.getMonth()]} ${d.getDate()}` : `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
  return `${DAYS_SHORT[d.getDay()]}, ${core}${sameYear ? "" : ` ${d.getFullYear()}`}`;
}

/** "Today", "Tomorrow", "Yesterday", "in 5 days", or a short date. */
export function relativeDay(iso) {
  const n = daysUntil(iso);
  if (n === null) return "";
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  if (n === -1) return "Yesterday";
  if (n > 1 && n < 7) return `In ${n} days`;
  if (n < -1 && n > -7) return `${-n} days ago`;
  return formatDateShort(iso);
}

/**
 * Relative day for use mid-sentence: "today", "tomorrow", "in 5 days",
 * "2 days ago", or "on Tue, 15 Dec" for dates further away.
 */
export function relativePhrase(iso) {
  const n = daysUntil(iso);
  if (n === null) return "";
  if (Math.abs(n) < 7) return relativeDay(iso).toLowerCase();
  return `on ${formatDateShort(iso)}`;
}

/** Long, friendly date for the top bar: "Friday, 11 December 2026". */
export function formatLongDate(date = new Date()) {
  const usFirst = prefs.dateFormat.startsWith("MM") || prefs.dateFormat.startsWith("MMM");
  return usFirst
    ? `${DAYS_LONG[date.getDay()]}, ${MONTHS_LONG[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`
    : `${DAYS_LONG[date.getDay()]}, ${date.getDate()} ${MONTHS_LONG[date.getMonth()]} ${date.getFullYear()}`;
}

/* ----------------------------------------------------------------- Times --- */

/** "14:30" → "2:30 PM" or "14:30" depending on preference. */
export function formatTime(hhmm) {
  if (!hhmm || !/^\d{1,2}:\d{2}/.test(hhmm)) return "";
  const [h, m] = hhmm.split(":").map(Number);
  if (prefs.timeFormat === "24h") return `${pad(h)}:${pad(m)}`;
  const suffix = h >= 12 ? "PM" : "AM";
  return `${h % 12 || 12}:${pad(m)} ${suffix}`;
}

/** Combine date + optional time into a timestamp (ms). */
export function toTimestamp(iso, hhmm = "00:00") {
  const d = parseISODate(iso);
  if (!d) return NaN;
  const [h, m] = (hhmm || "00:00").split(":").map(Number);
  d.setHours(h || 0, m || 0, 0, 0);
  return d.getTime();
}

/** "just now", "5 min ago", "3 hours ago", "2 days ago", or a date. */
export function timeAgo(timestamp) {
  const t = typeof timestamp === "number" ? timestamp : Date.parse(timestamp);
  if (Number.isNaN(t)) return "";
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} ${h === 1 ? "hour" : "hours"} ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} ${d === 1 ? "day" : "days"} ago`;
  return formatDate(toISODate(new Date(t)));
}

/** Time-of-day greeting for the dashboard. */
export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return "Good evening";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

/** "2026-12" for the month containing a date. */
export const monthKey = (iso) => (iso || "").slice(0, 7);
export const currentMonthKey = () => todayISO().slice(0, 7);

/** "2026-12" → "December 2026". */
export function formatMonthKey(key) {
  const [y, m] = String(key ?? "").split("-").map(Number);
  return MONTHS_LONG[m - 1] && y ? `${MONTHS_LONG[m - 1]} ${y}` : "";
}
