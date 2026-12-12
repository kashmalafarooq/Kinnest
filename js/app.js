/**
 * Kinnest: application entry point.
 *
 * Boot order:
 *   1. load data (store) → apply theme & formatting preferences
 *   2. mount the shell (sidebar + top bar)
 *   3. start the router, which renders the current page into #outlet
 *   4. keep the shell in sync with data changes
 */

import * as store from "./core/store.js";
import { configureFormat, todayISO } from "./core/format.js";
import { downloadBlob } from "./core/utils.js";
import { applyTheme } from "./core/theme.js";
import { startRouter, onRouteChange } from "./core/router.js";
import { mountSidebar, refreshSidebar, setActive, closeDrawer } from "./layout/sidebar.js";
import { startReminderScheduler } from "./core/reminder-scheduler.js";
import { mountTopbar, refreshTopbar, refreshNotifications, refreshDate, focusSearch, closeAllPopovers, syncThemeChoice } from "./layout/topbar.js";

/** Settings that change only UI state: they never require re-rendering the shell. */
const LIGHT_SETTINGS = ["readNotifications", "dismissedNotifications", "sidebarCollapsed", "theme", "calendarLayers"];
import { closeAllModals } from "./ui/modal.js";
import { toast } from "./ui/toast.js";

function applyPreferences(settings) {
  applyTheme(settings.theme);
  configureFormat({
    currency: settings.currency,
    dateFormat: settings.dateFormat,
    timeFormat: settings.timeFormat,
    weekStartsOn: settings.weekStartsOn,
  });
}

function bindShortcuts() {
  document.addEventListener("keydown", (e) => {
    const typing = e.target.closest?.("input, textarea, select, [contenteditable]");
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === "k") {
      e.preventDefault();
      focusSearch();
    } else if (k === "/" && !typing && !document.body.classList.contains("has-modal")) {
      e.preventDefault();
      focusSearch();
    }
  });
}

/** Refresh the date and notifications after midnight or when returning to the tab. */
function keepTimeFresh() {
  let day = new Date().toDateString();
  const check = () => {
    const now = new Date().toDateString();
    if (now !== day) {
      day = now;
      refreshDate();
      refreshSidebar();
      refreshNotifications();
    }
  };
  setInterval(check, 60 * 1000);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && check());
}

function boot() {
  const { source, storageAvailable } = store.init();
  applyPreferences(store.getSettings());

  mountSidebar(document.getElementById("sidebar"), document.getElementById("sidebar-scrim"));
  mountTopbar(document.getElementById("topbar"));

  // Shell follows data: badges, notifications, preferences.
  store.subscribe((event) => {
    if (event.type === "error") {
      toast.error(event.message, { title: "Not saved" });
      return;
    }
    const keys = event.type === "settings" ? Object.keys(event.patch ?? {}) : [];
    if (keys.length && keys.every((k) => LIGHT_SETTINGS.includes(k))) {
      // UI bookkeeping only: update in place so open menus/panels stay open.
      applyPreferences(store.getSettings());
      syncThemeChoice();
      refreshNotifications();
      if (keys.includes("sidebarCollapsed")) return;
    } else if (event.type === "settings" || event.type === "replace" || event.type === "sync") {
      applyPreferences(store.getSettings());
      refreshTopbar();
    } else {
      refreshNotifications();
    }
    refreshSidebar();
  });

  onRouteChange(({ route }) => {
    setActive(route.id);
    document.title = route.id === "dashboard" ? "Kinnest · Where your family comes together" : `${route.title} · Kinnest`;
    closeDrawer();
    closeAllPopovers();
    closeAllModals();
    const main = document.getElementById("main");
    main.scrollTo?.({ top: 0 });
    window.scrollTo({ top: 0 });
  });

  bindShortcuts();
  keepTimeFresh();

  startRouter(document.getElementById("outlet")).then(() => {
    document.body.classList.remove("is-booting");
  });
  startReminderScheduler();

  if (!storageAvailable) {
    toast.warning("Storage is disabled in this browser, so changes will be lost when you close the tab.", { title: "Private mode?", duration: 10000 });
  } else if (source === "migrated") {
    toast.success("Your HomeHub data has been moved to Kinnest.", { title: "Welcome to Kinnest" });
  } else if (source === "recovered") {
    toast.warning("Saved data could not be read, so the demo family was loaded. A copy of the unreadable data was kept in this browser.", {
      title: "Data recovered",
      duration: 15000,
      action: { label: "Download copy", onClick: () => downloadBlob(new Blob([store.recoveredCopy() ?? ""], { type: "text/plain" }), `kinnest-unreadable-data-${todayISO()}.txt`) },
    });
  }
}

try {
  boot();
} catch (err) {
  console.error("[kinnest] failed to start", err);
  document.getElementById("outlet").innerHTML =
    '<div class="page-error card" role="alert"><h2>Kinnest could not start</h2><p class="text-muted">Please reload the page. If the problem continues, clear this site\'s data in your browser settings.</p></div>';
  document.body.classList.remove("is-booting");
}
