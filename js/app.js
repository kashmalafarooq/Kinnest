/**
 * Kinnest: application entry point.
 *
 * Boot order:
 *   0. accounts: if they're turned on, sign in and pick a family first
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
import { mountTopbar, refreshTopbar, refreshNotifications, refreshDate, focusSearch, closeAllPopovers, syncThemeChoice, refreshSyncStatus } from "./layout/topbar.js";

/** Settings that change only UI state: they never require re-rendering the shell. */
const LIGHT_SETTINGS = ["readNotifications", "dismissedNotifications", "sidebarCollapsed", "theme", "calendarLayers"];
import { closeAllModals } from "./ui/modal.js";
import { toast } from "./ui/toast.js";
import * as sync from "./core/sync.js";
import { session, setSession, onSessionChange } from "./core/backend.js";
import { resolveStart, applyProfileFromSession, loadMembers, linkMyProfile } from "./account/account.js";
import { promptWhoAmI, showAccessLost, openInviteDialog } from "./account/family-ui.js";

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

/** Signed in: fetch the family from the cloud and keep it live. */
async function startCloud(plan) {
  loadMembers().catch(() => {});
  try {
    await sync.start({
      backend: session.backend,
      familyId: session.family.id,
      onMembersChange: () => loadMembers().catch(() => {}),
      onAccessLost: showAccessLost,
    });
  } catch (err) {
    toast.warning(store.all("members").length
      ? "Showing the copy saved on this device. Changes will be sent when Kinnest can reach the cloud again."
      : `${err.message} Kinnest will keep trying.`, { title: "Can't reach the cloud", duration: 10000 });
    return;
  }
  applyProfileFromSession();

  if (plan.created) {
    // A new family starts with its creator as the first member.
    const me = store.add("members", { name: session.user.name || session.user.email.split("@")[0], relation: "" }, { activity: `${session.user.name || "You"} started ${session.family.name} on Kinnest`, icon: "sparkle" });
    linkMyProfile(me.id).catch(() => {});
    toast.success("Add your family's profiles, then invite them so everyone shares the same calendar and lists.", {
      title: `${session.family.name} is ready`,
      duration: 12000,
      action: { label: "Invite family", onClick: () => openInviteDialog() },
    });
  } else if (plan.joined) {
    toast.success(`You've joined ${session.family.name}.`, { title: "Welcome" });
    setTimeout(() => promptWhoAmI(), 400);
  } else if (plan.notice) {
    toast.success(plan.notice);
  }
}

function boot(plan) {
  const { source, storageAvailable } = store.init(plan.mode === "cloud" ? { key: plan.key } : {});
  if (plan.mode !== "cloud") setSession({ mode: plan.mode });
  else applyProfileFromSession();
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

  if (plan.mode === "cloud") {
    startCloud(plan);
    // The session can end elsewhere (signed out on another tab, expired): go back to sign-in.
    session.backend.auth.onChange((event) => {
      if (event === "SIGNED_OUT") { sync.stop(); location.reload(); }
    });
    // Sync status changes often: update it in place. Redraw the bar only when who/which family changes.
    let shown = "";
    onSessionChange(() => {
      refreshSyncStatus();
      const now = JSON.stringify([session.user?.name, session.family?.name, session.family?.role]);
      if (shown && now !== shown) refreshTopbar();
      shown = now;
    });
  }

  if (!storageAvailable) {
    toast.warning("Storage is disabled in this browser, so changes will be lost when you close the tab.", { title: "Private mode?", duration: 10000 });
  } else if (plan.mode === "cloud") {
    // Messages below are about this browser's own data.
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

async function main() {
  const plan = await resolveStart();
  boot(plan);
}

main().catch((err) => {
  console.error("[kinnest] failed to start", err);
  document.getElementById("outlet").innerHTML =
    '<div class="page-error card" role="alert"><h2>Kinnest could not start</h2><p class="text-muted">Please reload the page. If the problem continues, clear this site\'s data in your browser settings.</p></div>';
  document.body.classList.remove("is-booting");
});
