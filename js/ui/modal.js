/**
 * Kinnest: accessible modal dialogs.
 *
 * - Focus moves into the dialog and is trapped there (Tab / Shift+Tab).
 * - Escape and backdrop click close it (unless `dismissible: false`).
 * - Focus returns to the element that opened it.
 * - Dialogs can stack (e.g. a confirmation above a form).
 */

import { html, raw, render, cx, uid } from "../core/utils.js";
import { icon } from "../core/icons.js";

const stack = [];
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function root() {
  let el = document.getElementById("modal-root");
  if (!el) {
    el = document.createElement("div");
    el.id = "modal-root";
    document.body.appendChild(el);
  }
  return el;
}

function onKeydown(e) {
  const top = stack[stack.length - 1];
  if (!top) return;
  if (e.key === "Escape" && top.dismissible) {
    e.preventDefault();
    e.stopPropagation();
    top.close();
  } else if (e.key === "Tab") {
    const items = [...top.dialog.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null);
    if (!items.length) { e.preventDefault(); top.dialog.focus(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
}

/**
 * Open a modal.
 * @param {object} o
 * @param {string} o.title
 * @param {string} [o.description]
 * @param {*}      [o.body]    SafeHTML, string or Node
 * @param {*}      [o.footer]  SafeHTML for the action bar
 * @param {"sm"|"md"|"lg"} [o.size="md"]
 * @param {boolean} [o.dismissible=true]
 * @param {Function} [o.onClose]
 * @param {string}  [o.className]
 * @returns {{ el, dialog, body, footer, close }}
 */
export function openModal({ title, description = "", body = "", footer = "", size = "md", dismissible = true, onClose, className = "", initialFocus } = {}) {
  const id = uid("dlg");
  const opener = document.activeElement;

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  render(backdrop, html`
    <div class="${cx("modal", `modal--${size}`, className)}" role="dialog" aria-modal="true" aria-labelledby="${id}-title"
         ${raw(description ? `aria-describedby="${id}-desc"` : "")} tabindex="-1">
      <header class="modal__header">
        <div>
          <h2 class="modal__title" id="${id}-title">${title}</h2>
          ${description ? html`<p class="modal__description" id="${id}-desc">${description}</p>` : ""}
        </div>
        ${dismissible ? html`<button type="button" class="btn btn--ghost btn--icon btn--sm modal__close" data-close aria-label="Close dialog">${raw(icon("close"))}</button>` : ""}
      </header>
      <div class="modal__body"></div>
      ${footer ? html`<footer class="modal__footer">${footer}</footer>` : ""}
    </div>
  `);

  const dialog = backdrop.querySelector(".modal");
  const bodyEl = dialog.querySelector(".modal__body");
  if (body instanceof Node) bodyEl.appendChild(body);
  else render(bodyEl, body);

  let closed = false;
  const instance = {
    el: backdrop,
    dialog,
    body: bodyEl,
    get footer() { return dialog.querySelector(".modal__footer"); },
    dismissible,
    close(result) {
      if (closed) return;
      closed = true;
      const i = stack.indexOf(instance);
      if (i > -1) stack.splice(i, 1);
      backdrop.classList.remove("is-open");
      setTimeout(() => backdrop.remove(), 200);
      if (!stack.length) {
        document.removeEventListener("keydown", onKeydown, true);
        document.body.classList.remove("has-modal");
      }
      if (opener && typeof opener.focus === "function" && document.contains(opener)) opener.focus();
      onClose?.(result);
    },
  };

  backdrop.addEventListener("mousedown", (e) => {
    if (e.target === backdrop && dismissible) instance.close();
  });
  dialog.addEventListener("click", (e) => {
    if (e.target.closest("[data-close]")) instance.close();
  });

  if (!stack.length) {
    document.addEventListener("keydown", onKeydown, true);
    document.body.classList.add("has-modal");
  }
  stack.push(instance);
  root().appendChild(backdrop);

  requestAnimationFrame(() => {
    backdrop.classList.add("is-open");
    const target = (initialFocus && dialog.querySelector(initialFocus))
      || dialog.querySelector("[autofocus]")
      || dialog.querySelector(".modal__body " + FOCUSABLE)
      || dialog;
    target.focus({ preventScroll: true });
  });

  return instance;
}

/** Close every open dialog (e.g. when navigating away). */
export function closeAllModals() {
  [...stack].reverse().forEach((m) => m.close());
}
