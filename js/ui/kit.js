/**
 * Kinnest: shared building blocks for module pages.
 *
 * Every list page follows the same pattern:
 *   1. render a static shell once (header, toolbar, empty regions),
 *   2. re-draw only the data regions when the store changes,
 *   3. handle clicks with one delegated listener per page.
 * Re-drawing regions (not the toolbar) keeps the search box focused while
 * the user types, and the returned cleanup removes every listener.
 */

import { html, raw, cx, escapeHTML } from "../core/utils.js";
import * as store from "../core/store.js";
import { confirmDialog } from "./confirm.js";
import { toast } from "./toast.js";
import { ic } from "./components.js";

/** Delegate `type` events under `root` to elements matching `selector`. Returns an unbinder. */
export function delegate(root, type, selector, handler) {
  const fn = (e) => {
    const target = e.target instanceof Element ? e.target.closest(selector) : null;
    if (target && root.contains(target)) handler(e, target);
  };
  root.addEventListener(type, fn);
  return () => root.removeEventListener(type, fn);
}

/** Combine several cleanup functions into one. */
export const combine = (...fns) => () => fns.forEach((fn) => { try { fn?.(); } catch (err) { console.error(err); } });

/** First name of the person using the app (for activity messages). */
export const actorName = () => (store.getSettings().profile.name || "Someone").trim().split(/\s+/)[0];

/** Member id of the person using the app, if they linked themselves. */
export const currentMemberId = () => {
  const id = store.getSettings().profile.memberId;
  return id && store.find("members", id) ? id : "";
};

/**
 * Confirm, delete, and offer "Undo".
 * `beforeRestore` / `afterDelete` let pages handle side data (e.g. document files).
 */
export async function deleteWithUndo({ collection, record, label, noun = "Item", icon = "trash", message, skipConfirm = false, afterDelete, onUndo }) {
  if (!skipConfirm) {
    const ok = await confirmDialog({
      title: `Delete “${label}”?`,
      message: message ?? "You can undo this straight after.",
      confirmLabel: "Delete",
    });
    if (!ok) return false;
  }
  const removed = store.remove(collection, record.id, { activity: `${actorName()} deleted ${label}`, icon });
  if (!removed) return false;
  await afterDelete?.(removed);
  toast({
    tone: "success",
    title: `${noun} deleted`,
    message: label,
    action: {
      label: "Undo",
      onClick: async () => {
        store.restore(collection, removed);
        await onUndo?.(removed);
      },
    },
  });
  return true;
}

/** Remember a category the user typed so it appears in suggestions next time. */
export function rememberCategory(settingKey, value) {
  const v = String(value || "").trim();
  if (!v) return;
  const list = store.getSettings()[settingKey] ?? [];
  if (!list.some((c) => c.toLowerCase() === v.toLowerCase())) store.updateSettings({ [settingKey]: [...list, v] });
}

/* --------------------------------------------------------------- Repeats --- */

export const REPEAT_OPTIONS = [
  { value: "none", label: "Doesn't repeat" },
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
  { value: "monthly", label: "Every month" },
];
export const repeatLabel = (v) => REPEAT_OPTIONS.find((o) => o.value === v)?.label ?? "";

/** Re-exported for pages that already import it from here. */
export { nextRepeatDate } from "../core/format.js";

/* ------------------------------------------------------------- Controls --- */

/** Labelled <select> for toolbars. */
export const toolbarSelect = (name, label, options, value) => html`
  <label class="sr-only" for="tb-${name}">${label}</label>
  <select class="select" id="tb-${name}" data-control="${name}">
    ${options.map((o) => html`<option value="${o.value}" ${raw(String(o.value) === String(value) ? "selected" : "")}>${o.label}</option>`)}
  </select>`;

/** Accessible tab list. Panels are rendered by the page. */
export const tabs = (items, active, label = "Sections") => html`
  <div class="tabs" role="tablist" aria-label="${label}">
    ${items.map((t) => html`<button type="button" role="tab" class="${cx("tabs__tab", t.value === active && "is-active")}" id="tab-${t.value}"
      aria-selected="${String(t.value === active)}" aria-controls="panel-${t.value}" tabindex="${t.value === active ? "0" : "-1"}" data-tab="${t.value}">
      ${t.icon ? ic(t.icon, "icon--sm") : ""}${t.label}${t.count !== undefined ? html`<span class="chip__count">${t.count}</span>` : ""}
    </button>`)}
  </div>`;

/** Arrow-key support for a tab list (WAI-ARIA tabs pattern). */
export function bindTabKeys(root, onSelect) {
  return delegate(root, "keydown", '[role="tab"]', (e, tab) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const all = [...tab.parentElement.querySelectorAll('[role="tab"]')];
    let i = all.indexOf(tab);
    if (e.key === "ArrowLeft") i = (i - 1 + all.length) % all.length;
    if (e.key === "ArrowRight") i = (i + 1) % all.length;
    if (e.key === "Home") i = 0;
    if (e.key === "End") i = all.length - 1;
    onSelect(all[i].dataset.tab);
    requestAnimationFrame(() => root.querySelector(`[role="tab"][data-tab="${all[i].dataset.tab}"]`)?.focus());
  });
}

/** Small icon button for row actions (always has an accessible name). */
export const iconButton = (iconName, label, attrs = "", extraClass = "") =>
  html`<button type="button" class="${cx("btn btn--ghost btn--icon btn--sm", extraClass)}" aria-label="${label}" title="${label}" ${raw(attrs)}>${ic(iconName, "icon--sm")}</button>`;

/** "Showing 3 of 12" line, or nothing when unfiltered. */
export const resultCount = (shown, total, noun = "items") =>
  shown === total ? "" : html`<p class="result-count" role="status">Showing ${shown} of ${total} ${noun}</p>`;

/** Download rows as a CSV file (values are quoted & escaped). */
export function downloadCSV(filename, header, rows) {
  const cell = (v) => {
    const s = String(v ?? "");
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s; // avoid formula injection in spreadsheet apps
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const text = [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  const blob = new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Escape text for use inside a CSS attribute selector built by hand. */
export const attr = (v) => escapeHTML(String(v));
