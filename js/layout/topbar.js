/**
 * Kinnest: top navigation bar.
 *   - sidebar toggle (drawer on mobile, collapse on desktop)
 *   - global search across all modules (Ctrl/⌘+K or "/")
 *   - today's date
 *   - notification centre
 *   - sync status (signed in) or "Sign in" (exploring the demo)
 *   - profile menu (profile, family, theme, backup, account)
 */

import { html, raw, render, cx, debounce, initials } from "../core/utils.js";
import { icon } from "../core/icons.js";
import * as store from "../core/store.js";
import { navigate, href } from "../core/router.js";
import { searchAll } from "../core/search.js";
import { computeNotifications, unreadCount, pruneIds } from "../core/notifications.js";
import { formatLongDate, formatDateShort } from "../core/format.js";
import { createPopover, closeAllPopovers } from "../ui/dropdown.js";
import { memberById } from "../core/selectors.js";
import { toggleSidebar } from "./sidebar.js";
import { session, isCloud, accountsAvailable, ROLE_LABELS } from "../core/backend.js";
import { confirmSignOut, openSwitchFamily, openInviteDialog } from "../account/family-ui.js";
import { leaveDemo } from "../account/account.js";
import { exportBackup } from "../core/backup.js";

let el = null;
let notifPopover = null;
let profilePopover = null;
let searchState = { query: "", index: -1, flat: [] };
let documentBound = false;

const ic = (name, className = "") => raw(icon(name, { className }));

/* --------------------------------------------------------------- Template --- */

function template() {
  const s = store.getSettings();
  const me = memberById(store.getState(), s.profile.memberId);
  return html`
    <div class="topbar__left">
      <button type="button" class="btn btn--ghost btn--icon topbar__toggle" data-sidebar-toggle aria-label="Toggle navigation">${ic("menu")}</button>
      <a class="topbar__brand" href="${href("dashboard")}" aria-label="Kinnest home">
        <img class="logo-on-light" src="assets/brand/kinnest-logo.svg" alt="Kinnest" height="26">
        <img class="logo-on-dark" src="assets/brand/kinnest-logo-dark.svg" alt="Kinnest" height="26">
      </a>
    </div>

    <div class="topbar__search" role="search">
      <div class="global-search" data-search-root>
        ${ic("search", "global-search__icon")}
        <input type="search" class="global-search__input" id="global-search" placeholder="Search Kinnest…"
               autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="search-results"
               aria-autocomplete="list" aria-label="Search everything">
        <kbd class="global-search__kbd" aria-hidden="true">Ctrl K</kbd>
        <div class="popover search-results" id="search-results" role="listbox" aria-label="Search results" hidden></div>
      </div>
    </div>

    <div class="topbar__right">
      <span class="topbar__date" data-today>
        ${ic("calendar", "icon--sm")}<span class="topbar__date-long">${formatLongDate()}</span><span class="topbar__date-short">${formatDateShort(new Date())}</span>
      </span>

      ${isCloud() ? html`<span class="sync-pill" data-sync role="status" aria-live="polite"></span>` : ""}
      ${!isCloud() && accountsAvailable() ? html`<button type="button" class="btn btn--primary btn--sm topbar__signin" data-account="signup">Sign up</button>` : ""}

      <button type="button" class="btn btn--ghost btn--icon topbar__search-toggle" data-search-open aria-label="Open search">${ic("search")}</button>

      <div class="topbar__item">
        <button type="button" class="btn btn--ghost btn--icon topbar__bell" data-notif-trigger aria-label="Notifications" aria-haspopup="dialog">
          ${ic("bell")}<span class="bell-count" data-notif-count hidden></span>
        </button>
        <section class="popover notif-panel" id="notif-panel" aria-label="Notifications" hidden></section>
      </div>

      <div class="topbar__item">
        <button type="button" class="profile-trigger" data-profile-trigger aria-haspopup="menu" aria-label="Profile menu">
          <span class="avatar avatar--${me?.color || "terracotta"}">${me?.avatar ? html`<img src="${me.avatar}" alt="">` : initials(s.profile.name)}</span>
          <span class="profile-trigger__text">
            <span class="profile-trigger__name">${s.profile.name.split(" ")[0] || "You"}</span>
            <span class="profile-trigger__role">${me?.relation || (isCloud() ? ROLE_LABELS[session.family.role] : accountsAvailable() ? "Demo" : "Family admin")}</span>
          </span>
          ${ic("chevron-down", "icon--sm profile-trigger__chevron")}
        </button>
        <div class="popover menu profile-menu" id="profile-menu" role="menu" aria-label="Profile" hidden>
          <div class="menu__header">
            <strong>${s.profile.name}</strong>
            ${isCloud() ? html`<span>${session.user.email}</span>` : ""}
            <span>${s.familyName}${isCloud() ? ` · ${ROLE_LABELS[session.family.role]}` : ""}</span>
          </div>
          <a role="menuitem" class="menu__item" href="${href("settings", { tab: "profile" })}">${ic("user")}My profile</a>
          <a role="menuitem" class="menu__item" href="${href("members")}">${ic("members")}Family members</a>
          <a role="menuitem" class="menu__item" href="${href("settings")}">${ic("settings")}Settings</a>
          ${isCloud() ? html`
            ${["owner", "admin"].includes(session.family.role) ? html`<button type="button" role="menuitem" class="menu__item" data-account="invite">${ic("mail")}Invite family</button>` : ""}
            <button type="button" role="menuitem" class="menu__item" data-account="switch">${ic("repeat")}Switch family</button>` : ""}
          <div class="menu__divider" role="separator"></div>
          <p class="menu__label">Appearance</p>
          <div class="menu__themes" role="group" aria-label="Theme">
            ${["light", "dark", "system"].map((t) => html`
              <button type="button" role="menuitemradio" aria-checked="${String(s.theme === t)}" class="${cx("theme-option", s.theme === t && "is-active")}" data-theme-choice="${t}">
                ${ic(t === "light" ? "sun" : t === "dark" ? "moon" : "monitor", "icon--sm")}${t[0].toUpperCase() + t.slice(1)}
              </button>`)}
          </div>
          <div class="menu__divider" role="separator"></div>
          <button type="button" role="menuitem" class="menu__item" data-export>${ic("download")}Export backup</button>
          ${isCloud() ? html`<button type="button" role="menuitem" class="menu__item" data-account="signout">${ic("logout")}Sign out</button>`
            : accountsAvailable() ? html`
              <div class="menu__divider" role="separator"></div>
              <button type="button" role="menuitem" class="menu__item" data-account="signup">${ic("user")}Create an account</button>
              <button type="button" role="menuitem" class="menu__item" data-account="signin">${ic("arrow-right")}Sign in</button>` : ""}
        </div>
      </div>
    </div>`;
}

/* ---------------------------------------------------------- Notifications --- */

function renderNotifications() {
  const state = store.getState();
  const list = computeNotifications(state);
  const read = new Set(state.settings.readNotifications);
  const unread = unreadCount(state, list);

  const count = el.querySelector("[data-notif-count]");
  count.hidden = unread === 0;
  count.textContent = unread > 9 ? "9+" : String(unread);
  el.querySelector("[data-notif-trigger]").setAttribute("aria-label", unread ? `Notifications, ${unread} unread` : "Notifications");

  render(el.querySelector("#notif-panel"), html`
    <header class="notif-panel__header">
      <h2>Notifications</h2>
      ${unread ? html`<button type="button" class="btn btn--ghost btn--sm" data-notif-readall>Mark all read</button>` : ""}
    </header>
    ${list.length
      ? html`<ul class="notif-list">
          ${list.map((n) => html`
            <li class="${cx("notif", !read.has(n.id) && "is-unread")}">
              <a class="notif__link" role="menuitem" href="${href(n.route, n.params)}" data-notif-id="${n.id}">
                <span class="icon-badge icon-badge--${{ danger: "brick", warning: "ochre", info: "slate", success: "sage" }[n.tone]}">${ic(n.icon)}</span>
                <span class="notif__text">
                  <span class="notif__title">${n.title}</span>
                  <span class="notif__message">${n.message}</span>
                </span>
              </a>
              <button type="button" class="notif__dismiss" data-notif-dismiss="${n.id}" aria-label="Dismiss: ${n.title}">${ic("close", "icon--sm")}</button>
            </li>`)}
        </ul>`
      : html`<div class="notif-empty">${ic("check", "icon--lg")}<p><strong>You're all caught up</strong><br><span class="text-muted">Nothing needs your attention right now.</span></p></div>`}
    <footer class="notif-panel__footer">
      <a href="${href("settings", { tab: "notifications" })}" data-close-popovers>Notification settings</a>
    </footer>`);
}

function markRead(ids) {
  const s = store.getSettings();
  const active = computeNotifications(store.getState()).map((n) => n.id);
  const next = pruneIds([...new Set([...s.readNotifications, ...ids])], active);
  store.updateSettings({ readNotifications: next });
}

function dismissNotification(id) {
  const s = store.getSettings();
  const active = computeNotifications(store.getState()).map((n) => n.id);
  store.updateSettings({
    dismissedNotifications: [...new Set([...pruneIds(s.dismissedNotifications, active), id])],
    readNotifications: pruneIds(s.readNotifications, active),
  });
}

/* ----------------------------------------------------------------- Search --- */

function renderSearchResults() {
  const box = el.querySelector("#search-results");
  const input = el.querySelector("#global-search");
  const { query } = searchState;

  if (query.trim().length < 2) {
    box.hidden = true;
    box.classList.remove("is-open");
    input.setAttribute("aria-expanded", "false");
    searchState.flat = [];
    return;
  }

  const groups = searchAll(store.getState(), query);
  searchState.flat = groups.flatMap((g) => g.results);
  searchState.index = searchState.flat.length ? 0 : -1;
  let n = 0;

  render(box, groups.length
    ? html`${groups.map((g) => html`
        <div class="search-group" role="group" aria-label="${g.label}">
          <p class="search-group__label">${ic(g.icon, "icon--sm")}${g.label}${g.total > g.results.length ? html`<span class="text-subtle"> · ${g.total}</span>` : ""}</p>
          ${g.results.map((r) => {
            const i = n++;
            return html`<a class="${cx("search-result", i === 0 && "is-active")}" role="option" id="sr-${i}" aria-selected="${String(i === 0)}"
                           href="${href(r.route, r.params)}" data-index="${i}">
                <span class="search-result__title">${r.title}</span>
                <span class="search-result__meta">${r.meta}</span>
              </a>`;
          })}
        </div>`)}`
    : html`<div class="search-empty">${ic("search", "icon--lg")}<p>No results for “${query}”</p><span class="text-muted text-sm">Try a name, category or place.</span></div>`);

  box.hidden = false;
  requestAnimationFrame(() => box.classList.add("is-open"));
  input.setAttribute("aria-expanded", "true");
  input.setAttribute("aria-activedescendant", searchState.index >= 0 ? `sr-${searchState.index}` : "");
}

function moveSearch(delta) {
  const { flat } = searchState;
  if (!flat.length) return;
  searchState.index = (searchState.index + delta + flat.length) % flat.length;
  const box = el.querySelector("#search-results");
  box.querySelectorAll(".search-result").forEach((a) => {
    const active = Number(a.dataset.index) === searchState.index;
    a.classList.toggle("is-active", active);
    a.setAttribute("aria-selected", String(active));
    if (active) a.scrollIntoView({ block: "nearest" });
  });
  el.querySelector("#global-search").setAttribute("aria-activedescendant", `sr-${searchState.index}`);
}

function closeSearch({ clear = false } = {}) {
  const input = el.querySelector("#global-search");
  const box = el.querySelector("#search-results");
  box.hidden = true;
  box.classList.remove("is-open");
  input.setAttribute("aria-expanded", "false");
  document.body.classList.remove("search-open");
  if (clear) {
    input.value = "";
    searchState.query = "";
  }
}

export function focusSearch() {
  document.body.classList.add("search-open");
  const input = el.querySelector("#global-search");
  input.focus();
  input.select();
}

function bindSearch() {
  const input = el.querySelector("#global-search");
  const box = el.querySelector("#search-results");
  const run = debounce(() => renderSearchResults(), 120);

  input.addEventListener("input", () => {
    searchState.query = input.value;
    run();
  });
  input.addEventListener("focus", () => {
    if (searchState.query.trim().length >= 2) renderSearchResults();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); moveSearch(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); moveSearch(-1); }
    else if (e.key === "Enter") {
      const r = searchState.flat[searchState.index];
      if (r) {
        e.preventDefault();
        closeSearch({ clear: true });
        input.blur();
        navigate(r.route, r.params);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (input.value) { closeSearch({ clear: true }); } else { closeSearch(); input.blur(); }
    }
  });
  box.addEventListener("click", (e) => {
    if (e.target.closest(".search-result")) closeSearch({ clear: true });
  });
  if (!documentBound) {
    // Bound once for the lifetime of the app (the top bar itself can re-render).
    documentBound = true;
    document.addEventListener("pointerdown", (e) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target?.closest("[data-search-root], [data-search-open]")) closeSearch();
    });
  }
}

/* ------------------------------------------------------------------- Mount --- */

function bind() {
  el.querySelector("[data-sidebar-toggle]").addEventListener("click", toggleSidebar);
  el.querySelector("[data-search-open]").addEventListener("click", focusSearch);

  notifPopover = createPopover(el.querySelector("[data-notif-trigger]"), el.querySelector("#notif-panel"), {
    onOpen: renderNotifications,
    focusFirst: false,
  });
  profilePopover = createPopover(el.querySelector("[data-profile-trigger]"), el.querySelector("#profile-menu"));

  const panel = el.querySelector("#notif-panel");
  panel.addEventListener("click", (e) => {
    const dismissBtn = e.target.closest("[data-notif-dismiss]");
    if (dismissBtn) {
      e.preventDefault();
      dismissNotification(dismissBtn.dataset.notifDismiss);
      renderNotifications();
      return;
    }
    if (e.target.closest("[data-notif-readall]")) {
      markRead(computeNotifications(store.getState()).map((n) => n.id));
      renderNotifications();
      return;
    }
    const link = e.target.closest("[data-notif-id]");
    if (link) markRead([link.dataset.notifId]);
    if (link || e.target.closest("[data-close-popovers]")) notifPopover.close({ restoreFocus: false });
  });

  const menu = el.querySelector("#profile-menu");
  menu.addEventListener("click", (e) => {
    const themeBtn = e.target.closest("[data-theme-choice]");
    if (themeBtn) {
      store.updateSettings({ theme: themeBtn.dataset.themeChoice });
      return; // the app syncs the active option; the menu stays open
    }
    if (e.target.closest("[data-export]")) {
      profilePopover.close();
      exportBackup();
      return;
    }
    const account = e.target.closest("[data-account]");
    if (account) {
      profilePopover.close({ restoreFocus: false });
      runAccountAction(account.dataset.account);
      return;
    }
    if (e.target.closest("a")) profilePopover.close({ restoreFocus: false });
  });

  el.querySelector(".topbar__signin")?.addEventListener("click", () => runAccountAction("signup"));

  bindSearch();
  renderNotifications();
  refreshSyncStatus();
}

function runAccountAction(action) {
  if (action === "signout") confirmSignOut();
  else if (action === "switch") openSwitchFamily();
  else if (action === "invite") openInviteDialog();
  else if (action === "signup" || action === "signin") leaveDemo(action);
}

const SYNC_LABELS = {
  idle: ["clock", "Connecting…", ""],
  syncing: ["repeat", "Saving…", "Sending your changes to the family"],
  synced: ["check", "Synced", "Everyone in the family sees the same thing"],
  offline: ["alert", "Offline", "Changes are saved on this device and sent when you reconnect"],
  error: ["alert", "Not synced", "Some changes haven't reached the cloud yet. Kinnest keeps trying."],
};

/** Update the sync indicator in place (it changes often, so no full re-render). */
export function refreshSyncStatus() {
  const pill = el?.querySelector("[data-sync]");
  if (!pill) return;
  const [iconName, label, title] = SYNC_LABELS[session.sync] ?? SYNC_LABELS.idle;
  pill.className = cx("sync-pill", `sync-pill--${session.sync}`);
  pill.title = title;
  render(pill, html`${ic(iconName, "icon--sm")}<span class="sync-pill__label">${label}</span>`);
}

export function mountTopbar(container) {
  el = container;
  render(el, template());
  bind();
}

/** Full re-render (profile / theme / format changes). Keeps search text. */
export function refreshTopbar() {
  if (!el) return;
  const query = el.querySelector("#global-search")?.value ?? "";
  notifPopover?.destroy();
  profilePopover?.destroy();
  render(el, template());
  bind();
  if (query) el.querySelector("#global-search").value = query;
}

/** Reflect the current theme preference in the profile menu without re-rendering it. */
export function syncThemeChoice() {
  const theme = store.getSettings().theme;
  el?.querySelectorAll("[data-theme-choice]").forEach((b) => {
    const active = b.dataset.themeChoice === theme;
    b.classList.toggle("is-active", active);
    b.setAttribute("aria-checked", String(active));
  });
}

/** Light refresh for data changes: only the notification badge/panel. */
export function refreshNotifications() {
  if (el) renderNotifications();
}

/** Update the date (called at midnight / when the tab regains focus). */
export function refreshDate() {
  const today = el?.querySelector("[data-today]");
  if (!today) return;
  today.querySelector(".topbar__date-long").textContent = formatLongDate();
  today.querySelector(".topbar__date-short").textContent = formatDateShort(new Date());
}

export { closeAllPopovers };
