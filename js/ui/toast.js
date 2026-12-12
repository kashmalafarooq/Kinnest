/**
 * Kinnest: toast notifications.
 *   toast.success("Item added")
 *   toast({ tone: "info", title: "Deleted", message: "Milk", action: { label: "Undo", onClick } })
 */

import { html, raw, render } from "../core/utils.js";
import { icon } from "../core/icons.js";

const MAX_VISIBLE = 4;
const TONE_ICON = { success: "check", error: "alert", warning: "alert", info: "info" };

let region = null;

function ensureRegion() {
  if (region) return region;
  region = document.getElementById("toast-region");
  if (!region) {
    region = document.createElement("div");
    region.id = "toast-region";
    document.body.appendChild(region);
  }
  region.className = "toast-region";
  region.setAttribute("aria-live", "polite");
  region.setAttribute("aria-relevant", "additions");
  return region;
}

function dismiss(el) {
  if (!el || el.dataset.leaving) return;
  el.dataset.leaving = "1";
  el.classList.remove("is-visible");
  setTimeout(() => el.remove(), 220);
}

export function toast(options) {
  const { tone = "info", title = "", message = "", action = null, duration = action ? 7000 : 4200 } =
    typeof options === "string" ? { message: options } : options;

  const root = ensureRegion();
  const el = document.createElement("div");
  el.className = `toast toast--${tone}`;
  el.setAttribute("role", tone === "error" ? "alert" : "status");

  render(el, html`
    <span class="toast__icon">${raw(icon(TONE_ICON[tone] ?? "info"))}</span>
    <div class="toast__body">
      ${title ? html`<p class="toast__title">${title}</p>` : ""}
      ${message ? html`<p class="toast__message">${message}</p>` : ""}
    </div>
    ${action ? html`<button type="button" class="toast__action">${action.label}</button>` : ""}
    <button type="button" class="toast__close" aria-label="Dismiss notification">${raw(icon("close", { className: "icon--sm" }))}</button>
  `);

  el.querySelector(".toast__close").addEventListener("click", () => dismiss(el));
  if (action) {
    el.querySelector(".toast__action").addEventListener("click", () => {
      try { action.onClick?.(); } finally { dismiss(el); }
    });
  }

  // Pause auto-dismiss while hovered or focused, so users can read / act.
  let timer = null;
  const start = () => { if (duration > 0) timer = setTimeout(() => dismiss(el), duration); };
  const stop = () => clearTimeout(timer);
  el.addEventListener("mouseenter", stop);
  el.addEventListener("mouseleave", start);
  el.addEventListener("focusin", stop);
  el.addEventListener("focusout", start);

  root.appendChild(el);
  const visible = root.querySelectorAll(".toast:not([data-leaving])");
  if (visible.length > MAX_VISIBLE) dismiss(visible[0]);
  requestAnimationFrame(() => el.classList.add("is-visible"));
  start();
  return { close: () => dismiss(el) };
}

toast.success = (message, opts = {}) => toast({ ...opts, tone: "success", message });
toast.error = (message, opts = {}) => toast({ ...opts, tone: "error", message });
toast.info = (message, opts = {}) => toast({ ...opts, tone: "info", message });
toast.warning = (message, opts = {}) => toast({ ...opts, tone: "warning", message });
