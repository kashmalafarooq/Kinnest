/**
 * Kinnest: reminder alerts.
 *
 * While Kinnest is open in a tab, this checks every 30 seconds for reminders
 * that have become due and alerts the family:
 *   - always with an in-app toast, and
 *   - with a browser (system) notification if the user turned them on.
 *
 * Limits (documented for users in Settings → Notifications): there is no
 * server or push service, so alerts cannot arrive while every Kinnest tab is
 * closed. A reminder that became due more than 6 hours ago is not re-alerted
 * on the next visit; it simply shows as "missed" in the app.
 */

import * as store from "./store.js";
import { toTimestamp, formatTime } from "./format.js";
import { navigate } from "./router.js";
import { toast } from "../ui/toast.js";

const CHECK_EVERY = 30 * 1000;
const STALE_AFTER = 6 * 60 * 60 * 1000;
const DEFAULT_TIME = "09:00";
let timer = null;

export const notificationsSupported = () => "Notification" in window;

/** "unsupported" | "denied" | "off" (allowed by the browser but turned off in Kinnest) | "prompt" | "on" */
export function browserAlertStatus() {
  if (!notificationsSupported()) return "unsupported";
  const pref = store.getSettings().notifications.browser;
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission === "granted") return pref ? "on" : "off";
  return "prompt";
}

/** Ask the browser for permission and save the preference. Resolves with the new status. */
export async function enableBrowserAlerts() {
  if (!notificationsSupported()) return "unsupported";
  let permission = Notification.permission;
  if (permission === "default") {
    try { permission = await Notification.requestPermission(); } catch { permission = Notification.permission; }
  }
  store.updateSettings({ notifications: { browser: permission === "granted", reminders: true } });
  return browserAlertStatus();
}

export function disableBrowserAlerts() {
  store.updateSettings({ notifications: { browser: false } });
}

function showSystemNotification(title, body, tag, onClick) {
  try {
    const n = new Notification(title, { body, tag, icon: "assets/brand/icon-192.png", badge: "assets/brand/favicon-32.png" });
    n.onclick = () => { window.focus(); onClick?.(); n.close(); };
    return true;
  } catch {
    return false; // some browsers (e.g. Android Chrome) only allow notifications from a service worker
  }
}

/** Send a sample alert so the user can see what they look like. */
export function sendTestAlert() {
  const ok = browserAlertStatus() === "on" && showSystemNotification("Kinnest", "Browser alerts are working. Reminders will appear like this.", "kinnest-test");
  toast.info(ok ? "A test alert was sent. If you don't see it, check your system's notification settings." : "Your browser blocked the test alert. In-app alerts will still appear.", { title: "Test alert" });
}

function check() {
  const state = store.getState();
  if (!state || !state.settings.notifications.reminders) return;
  const now = Date.now();
  const browser = browserAlertStatus() === "on";
  const due = [];
  for (const r of state.reminders) {
    if (r.completed || !r.notify || !r.date) continue;
    const at = toTimestamp(r.date, r.time || DEFAULT_TIME);
    if (Number.isNaN(at) || at > now || now - at > STALE_AFTER) continue;
    if (r.notifiedAt && r.notifiedAt >= at) continue; // already alerted for this occurrence
    due.push(r);
  }
  if (!due.length) return;

  store.batch(() => due.forEach((r) => store.update("reminders", r.id, { notifiedAt: now })));
  for (const r of due) {
    const body = r.notes || (r.time ? `Due at ${formatTime(r.time)}` : "Due today");
    const open = () => navigate("reminders", { focus: r.id });
    if (browser && document.visibilityState !== "visible") showSystemNotification(`Reminder: ${r.title}`, body, `kinnest-${r.id}`, open);
    toast({ tone: "warning", title: `Reminder: ${r.title}`, message: body, duration: 12000, action: { label: "Open", onClick: open } });
  }
}

export function startReminderScheduler() {
  if (timer) return;
  setTimeout(check, 1500); // after the first page has rendered
  timer = setInterval(check, CHECK_EVERY);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") check(); });
}
