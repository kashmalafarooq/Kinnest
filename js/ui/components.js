/**
 * Kinnest: small reusable view helpers that return SafeHTML.
 * They keep markup for common patterns (page headers, empty states,
 * avatars, badges, stat cards) identical across every module.
 */

import { html, raw, cx, initials } from "../core/utils.js";
import { icon } from "../core/icons.js";

/** Trusted inline icon for use inside html`` templates. */
export const ic = (name, className = "") => raw(icon(name, { className }));

/** Page heading with description and an action area. */
export function pageHeader({ eyebrow = "", title, description = "", actions = "" }) {
  return html`
    <header class="page-header">
      <div class="page-header__text">
        ${eyebrow ? html`<span class="eyebrow">${eyebrow}</span>` : ""}
        <h1 class="page-header__title" tabindex="-1" data-page-title>${title}</h1>
        ${description ? html`<p class="page-header__description">${description}</p>` : ""}
      </div>
      ${actions ? html`<div class="page-header__actions">${actions}</div>` : ""}
    </header>`;
}

/** Friendly empty state with an optional call to action. */
export function emptyState({ icon: iconName = "sparkle", title, message = "", action = null, compact = false }) {
  return html`
    <div class="${cx("empty-state", compact && "empty-state--compact")}">
      <span class="empty-state__icon">${ic(iconName, "icon--lg")}</span>
      <h3 class="empty-state__title">${title}</h3>
      ${message ? html`<p class="empty-state__message">${message}</p>` : ""}
      ${action ? html`<button type="button" class="btn ${action.variant ?? "btn--primary"}" data-action="${action.id}">${action.icon ? ic(action.icon) : ""}${action.label}</button>` : ""}
    </div>`;
}

export const MEMBER_COLORS = [
  { value: "terracotta", label: "Terracotta" },
  { value: "sage", label: "Sage" },
  { value: "ochre", label: "Ochre" },
  { value: "slate", label: "Slate" },
  { value: "rose", label: "Rose" },
  { value: "umber", label: "Umber" },
];

/** Avatar for a family member (photo or initials in their colour). */
export function avatar(member, size = "") {
  if (!member) return html`<span class="${cx("avatar", size && `avatar--${size}`)}" aria-hidden="true">?</span>`;
  return html`<span class="${cx("avatar", size && `avatar--${size}`, `avatar--${member.color || "terracotta"}`)}" title="${member.name}">
    ${member.avatar ? html`<img src="${member.avatar}" alt="">` : initials(member.name)}
  </span>`;
}

/** Overlapping avatars for assignees, with "+N" overflow. */
export function avatarStack(members = [], max = 3, size = "sm") {
  if (!members.length) return "";
  const shown = members.slice(0, max);
  const extra = members.length - shown.length;
  return html`<span class="avatar-stack" aria-label="${members.map((m) => m.name).join(", ")}">
    ${shown.map((m) => avatar(m, size))}
    ${extra > 0 ? html`<span class="${cx("avatar", `avatar--${size}`, "avatar--more")}">+${extra}</span>` : ""}
  </span>`;
}

/** Options for member pickers in forms. */
export const memberOptions = (members) =>
  members.map((m) => ({ value: m.id, label: m.name.split(" ")[0], color: m.color, avatar: m.avatar }));

export const badge = (text, tone = "", dot = false) =>
  html`<span class="${cx("badge", tone && `badge--${tone}`, dot && "badge--dot")}">${text}</span>`;

/** Summary statistic card. */
export function statCard({ label, value, iconName, tone = "", meta = "", progress = null, progressTone = "", href = "", small = typeof value === "string" && !/\d/.test(value) }) {
  const inner = html`
    <div class="stat-card__top">
      <span class="stat-card__label">${label}</span>
      ${iconName ? html`<span class="${cx("icon-badge", tone && `icon-badge--${tone}`)}">${ic(iconName)}</span>` : ""}
    </div>
    <span class="${cx("stat-value", small && "stat-value--text")}">${value}</span>
    ${progress !== null ? html`<div class="${cx("progress", progressTone && `progress--${progressTone}`)}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(progress * 100)}" aria-label="${label}"><div class="progress__bar" style="width:${Math.min(100, Math.round(progress * 100))}%"></div></div>` : ""}
    ${meta ? html`<span class="stat-card__meta">${meta}</span>` : ""}`;
  return href
    ? html`<a class="card stat-card card--interactive" href="${href}">${inner}</a>`
    : html`<article class="card stat-card">${inner}</article>`;
}

/** Segmented filter chips. `items`: [{ value, label, count }] */
export function filterChips(items, active, name = "filter") {
  return html`<div class="chip-group" role="toolbar" aria-label="Filter">
    ${items.map((it) => html`<button type="button" class="${cx("chip", it.value === active && "is-active")}" data-${raw(name)}="${it.value}" aria-pressed="${String(it.value === active)}">
      ${it.label}${it.count !== undefined ? html`<span class="chip__count">${it.count}</span>` : ""}
    </button>`)}
  </div>`;
}

/** Search box for list pages. */
export const searchInput = (placeholder = "Search…", value = "") => html`
  <div class="input-group toolbar__search">
    ${ic("search")}
    <input class="input" type="search" placeholder="${placeholder}" value="${value}" aria-label="${placeholder}" data-search>
  </div>`;

/**
 * Scroll to and briefly highlight the element for `?focus=<id>`
 * (used when arriving from global search or a notification).
 */
export function focusRecord(container, id) {
  if (!id) return;
  requestAnimationFrame(() => {
    const el = container.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("is-highlighted");
    setTimeout(() => el.classList.remove("is-highlighted"), 2400);
  });
}
