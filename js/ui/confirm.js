/**
 * Kinnest: confirmation dialog.
 *   if (await confirmDialog({ title: "Delete item?", message: "…", confirmLabel: "Delete" })) { … }
 */

import { html, raw } from "../core/utils.js";
import { icon } from "../core/icons.js";
import { openModal } from "./modal.js";

export function confirmDialog({
  title = "Are you sure?",
  message = "",
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  iconName = tone === "danger" ? "trash" : "info",
} = {}) {
  return new Promise((resolve) => {
    let result = false;
    const modal = openModal({
      title,
      size: "sm",
      className: "modal--confirm",
      body: html`
        <div class="confirm">
          <span class="icon-badge ${tone === "danger" ? "icon-badge--brick" : ""}">${raw(icon(iconName))}</span>
          ${message ? html`<p class="confirm__message">${message}</p>` : ""}
        </div>`,
      footer: html`
        <button type="button" class="btn btn--secondary" data-close>${cancelLabel}</button>
        <button type="button" class="btn ${tone === "danger" ? "btn--danger" : "btn--primary"}" data-confirm>${confirmLabel}</button>`,
      initialFocus: "[data-confirm]",
      onClose: () => resolve(result),
    });
    modal.dialog.querySelector("[data-confirm]").addEventListener("click", () => {
      result = true;
      modal.close();
    });
  });
}
