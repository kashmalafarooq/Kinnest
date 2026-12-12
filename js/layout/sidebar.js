/**
 * Kinnest: sidebar navigation.
 *
 * Desktop: full sidebar that can collapse to an icon rail (preference saved).
 * Tablet / mobile: off-canvas drawer opened from the top bar.
 * Count badges are live: they update whenever the underlying data changes.
 */

import { html, raw, render, cx } from "../core/utils.js";
import { icon } from "../core/icons.js";
import { ROUTES, NAV_GROUPS } from "../config/routes.js";
import { href } from "../core/router.js";
import * as store from "../core/store.js";
import { groceryStats, taskStats, upcomingReminders, needsRefill, isLowStock } from "../core/selectors.js";
import { avatarStack } from "../ui/components.js";

const MOBILE_QUERY = window.matchMedia("(max-width: 1023px)");

let el = null;
let scrim = null;

/** Live counters shown next to nav items: { routeId: { count, tone, label } } */
function computeBadges(state) {
  const g = groceryStats(state);
  const t = taskStats(state);
  const remindersDue = upcomingReminders(state, 0).length;
  const refills = state.medicines.filter(needsRefill).length;
  const low = state.inventory.filter(isLowStock).length;
  return {
    groceries: g.pending ? { count: g.pending, label: `${g.pending} ${g.pending === 1 ? "item" : "items"} to buy` } : null,
    tasks: t.overdue ? { count: t.overdue, tone: "danger", label: `${t.overdue} overdue` } : t.dueToday ? { count: t.dueToday, label: `${t.dueToday} due today` } : null,
    reminders: remindersDue ? { count: remindersDue, tone: "warning", label: `${remindersDue} due` } : null,
    health: refills ? { count: refills, tone: "warning", label: `${refills} ${refills === 1 ? "refill" : "refills"} needed` } : null,
    inventory: low ? { count: low, tone: "warning", label: `${low} low on stock` } : null,
  };
}

function navLink(route, badges) {
  const b = badges[route.id];
  return html`
    <a class="nav-link" href="${href(route.id)}" data-route="${route.id}" title="${route.label}">
      ${raw(icon(route.icon))}
      <span class="nav-link__label">${route.label}</span>
      ${b ? html`<span class="${cx("nav-badge", b.tone && `nav-badge--${b.tone}`)}" aria-label="${b.label}">${b.count}</span>` : ""}
    </a>`;
}

function template(state) {
  const badges = computeBadges(state);
  const settingsRoute = ROUTES.find((r) => r.id === "settings");
  return html`
    <div class="sidebar__header">
      <a class="sidebar__brand" href="${href("dashboard")}" aria-label="Kinnest: go to dashboard">
        <img class="sidebar__logo logo-on-light" src="assets/brand/kinnest-sidebar.svg" alt="" width="152" height="40">
        <img class="sidebar__logo logo-on-dark" src="assets/brand/kinnest-sidebar-dark.svg" alt="" width="152" height="40">
        <img class="sidebar__mark" src="assets/brand/kinnest-app-icon.svg" alt="" width="36" height="36">
      </a>
      <button type="button" class="btn btn--ghost btn--icon btn--sm sidebar__close" data-sidebar-close aria-label="Close menu">${raw(icon("close"))}</button>
    </div>

    <nav class="sidebar__nav" aria-label="Main">
      ${NAV_GROUPS.map((g) => {
        const routes = ROUTES.filter((r) => r.group === g.id);
        return html`
          <div class="nav-group">
            ${g.label ? html`<p class="nav-group__label">${g.label}</p>` : ""}
            ${routes.map((r) => navLink(r, badges))}
          </div>`;
      })}
    </nav>

    <div class="sidebar__footer">
      ${navLink(settingsRoute, badges)}
      <a class="family-card" href="${href("members")}" title="${state.settings.familyName}">
        ${avatarStack(state.members, 4, "xs")}
        <span class="family-card__text">
          <span class="family-card__name">${state.settings.familyName}</span>
          <span class="family-card__meta">${state.members.length} ${state.members.length === 1 ? "member" : "members"}</span>
        </span>
      </a>
      <button type="button" class="sidebar__collapse" data-sidebar-collapse aria-label="Collapse sidebar">
        ${raw(icon("chevron-left", { className: "icon--sm" }))}<span class="nav-link__label">Collapse</span>
      </button>
    </div>`;
}

export function setActive(routeId) {
  el?.querySelectorAll(".nav-link").forEach((a) => {
    const active = a.dataset.route === routeId;
    a.classList.toggle("is-active", active);
    if (active) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}

/** Re-render with fresh counts while keeping the active item. */
export function refreshSidebar() {
  if (!el) return;
  const active = el.querySelector(".nav-link.is-active")?.dataset.route;
  render(el, template(store.getState()));
  if (active) setActive(active);
  applyCollapsed();
}

export const isMobile = () => MOBILE_QUERY.matches;

export function openDrawer() {
  document.body.classList.add("sidebar-open");
  scrim.hidden = false;
  el.setAttribute("aria-modal", "true");
  el.setAttribute("role", "dialog");
  requestAnimationFrame(() => el.querySelector(".nav-link.is-active, .nav-link")?.focus());
}

export function closeDrawer() {
  if (!document.body.classList.contains("sidebar-open")) return;
  document.body.classList.remove("sidebar-open");
  scrim.hidden = true;
  el.removeAttribute("aria-modal");
  el.removeAttribute("role");
  document.querySelector("[data-sidebar-toggle]")?.focus();
}

function applyCollapsed() {
  document.documentElement.classList.remove("pre-collapsed"); // pre-paint hint from index.html
  const collapsed = !isMobile() && store.getSettings().sidebarCollapsed;
  document.body.classList.toggle("sidebar-collapsed", collapsed);
  const btn = el?.querySelector("[data-sidebar-collapse]");
  if (btn) {
    btn.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
    btn.setAttribute("aria-expanded", String(!collapsed));
  }
}

/** Desktop: collapse/expand the rail. Mobile: open/close the drawer. */
export function toggleSidebar() {
  if (isMobile()) {
    document.body.classList.contains("sidebar-open") ? closeDrawer() : openDrawer();
  } else {
    store.updateSettings({ sidebarCollapsed: !store.getSettings().sidebarCollapsed });
    applyCollapsed();
  }
}

export function mountSidebar(container, scrimEl) {
  el = container;
  scrim = scrimEl;
  refreshSidebar();

  el.addEventListener("click", (e) => {
    if (e.target.closest("[data-sidebar-close]")) closeDrawer();
    else if (e.target.closest("[data-sidebar-collapse]")) toggleSidebar();
    else if (e.target.closest("a") && isMobile()) closeDrawer();
  });
  scrim.addEventListener("click", closeDrawer);
  el.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && document.body.classList.contains("sidebar-open")) closeDrawer();
  });
  MOBILE_QUERY.addEventListener("change", () => {
    closeDrawer();
    applyCollapsed();
  });
}
