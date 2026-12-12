/**
 * Kinnest: schema-driven forms with validation.
 *
 * Every create/edit dialog in the app is described as a list of fields:
 *
 *   formModal({
 *     title: "Add grocery item",
 *     fields: [
 *       { name: "name", label: "Item name", required: true, maxLength: 80 },
 *       { name: "price", label: "Price", type: "money", min: 0 },
 *       { name: "category", label: "Category", type: "combo", options: [...] },
 *     ],
 *     values: existingRecord,
 *     onSubmit: (values) => store.add("groceries", values),
 *   });
 *
 * Supported types: text, email, tel, url, number, money, date, time, select,
 * combo (select-or-type a new value), textarea, switch, segmented, members
 * (multi-select family members), member (single), color, file.
 */

import { html, raw, render, cx, uid, escapeHTML, initials } from "../core/utils.js";
import { icon } from "../core/icons.js";
import { currencySymbol } from "../core/format.js";
import { openModal } from "./modal.js";

const normOptions = (options = []) =>
  options.map((o) => (typeof o === "object" ? { value: String(o.value), label: o.label ?? String(o.value), color: o.color, avatar: o.avatar } : { value: String(o), label: String(o) }));

/* ------------------------------------------------------------- Rendering --- */

function controlHTML(f, value, id) {
  const common = raw(`id="${id}" name="${escapeHTML(f.name)}"${f.required ? " required aria-required=\"true\"" : ""}${f.disabled ? " disabled" : ""}${f.autofocus ? " autofocus" : ""}`);
  const ph = f.placeholder ? raw(` placeholder="${escapeHTML(f.placeholder)}"`) : "";
  const v = value ?? "";

  switch (f.type) {
    case "textarea":
      return html`<textarea class="textarea" ${common}${ph} rows="${f.rows ?? 3}" ${raw(f.maxLength ? `maxlength="${f.maxLength}"` : "")}>${v}</textarea>`;

    case "select":
      return html`<select class="select" ${common}>
        ${f.placeholder ? html`<option value="">${f.placeholder}</option>` : ""}
        ${normOptions(f.options).map((o) => html`<option value="${o.value}" ${raw(String(v) === o.value ? "selected" : "")}>${o.label}</option>`)}
      </select>`;

    case "combo": {
      const listId = `${id}-list`;
      return html`<input class="input" type="text" ${common}${ph} list="${listId}" value="${v}" autocomplete="off" ${raw(f.maxLength ? `maxlength="${f.maxLength}"` : "")}>
        <datalist id="${listId}">${normOptions(f.options).map((o) => html`<option value="${o.value}"></option>`)}</datalist>`;
    }

    case "money":
      return html`<div class="input-affix">
        <span class="input-affix__text" aria-hidden="true">${currencySymbol()}</span>
        <input class="input" type="number" inputmode="decimal" step="${f.step ?? "0.01"}" ${common}${ph}
               ${raw(f.min !== undefined ? `min="${f.min}"` : "")} ${raw(f.max !== undefined ? `max="${f.max}"` : "")} value="${v === 0 && f.blankZero ? "" : v}">
      </div>`;

    case "number":
      return html`<div class="${cx(f.suffix && "input-affix input-affix--suffix")}">
        <input class="input" type="number" inputmode="decimal" step="${f.step ?? "any"}" ${common}${ph}
               ${raw(f.min !== undefined ? `min="${f.min}"` : "")} ${raw(f.max !== undefined ? `max="${f.max}"` : "")} value="${v}">
        ${f.suffix ? html`<span class="input-affix__text">${f.suffix}</span>` : ""}
      </div>`;

    case "switch":
      return html`<label class="switch switch--field"><input type="checkbox" ${common} ${raw(v ? "checked" : "")}><span>${f.switchLabel ?? ""}</span></label>`;

    case "segmented":
      return html`<div class="segmented" role="radiogroup" aria-labelledby="${id}-label">
        ${normOptions(f.options).map((o, i) => html`
          <label class="segmented__option ${o.color ? `segmented__option--${o.color}` : ""}">
            <input type="radio" name="${f.name}" value="${o.value}" ${raw(String(v || normOptions(f.options)[0].value) === o.value ? "checked" : "")} ${raw(i === 0 ? `id="${id}"` : "")}>
            <span>${o.label}</span>
          </label>`)}
      </div>`;

    case "members":
    case "member": {
      const options = normOptions(f.options);
      if (!options.length) return html`<p class="field__hint">Add family members first to assign them here.</p>`;
      const selected = new Set(Array.isArray(v) ? v.map(String) : v ? [String(v)] : []);
      const multi = f.type === "members";
      return html`<div class="member-picker" role="${multi ? "group" : "radiogroup"}" aria-labelledby="${id}-label">
        ${!multi && !f.required ? html`<label class="member-chip"><input type="radio" name="${f.name}" value="" ${raw(selected.size ? "" : "checked")}><span class="member-chip__label">No one</span></label>` : ""}
        ${options.map((o) => html`
          <label class="member-chip">
            <input type="${multi ? "checkbox" : "radio"}" name="${f.name}" value="${o.value}" ${raw(selected.has(o.value) ? "checked" : "")}>
            <span class="avatar avatar--xs avatar--${o.color || "terracotta"}">${o.avatar ? html`<img src="${o.avatar}" alt="">` : initials(o.label)}</span>
            <span class="member-chip__label">${o.label}</span>
          </label>`)}
      </div>`;
    }

    case "color":
      return html`<div class="color-picker" role="radiogroup" aria-labelledby="${id}-label">
        ${normOptions(f.options).map((o) => html`
          <label class="color-swatch color-swatch--${o.value}" title="${o.label}">
            <input type="radio" name="${f.name}" value="${o.value}" ${raw(String(v || normOptions(f.options)[0].value) === o.value ? "checked" : "")}>
            <span class="sr-only">${o.label}</span>
          </label>`)}
      </div>`;

    case "file":
      return html`<label class="dropzone" for="${id}">
        ${raw(icon("upload", { className: "icon--lg" }))}
        <span class="dropzone__title" data-file-label>${f.currentFile ? f.currentFile : "Choose a file or drag it here"}</span>
        <span class="dropzone__hint">${f.hint ?? ""}</span>
        <input class="sr-only" type="file" ${common} ${raw(f.accept ? `accept="${escapeHTML(f.accept)}"` : "")}>
      </label>`;

    default: {
      const type = ["email", "tel", "url", "date", "time", "password"].includes(f.type) ? f.type : "text";
      return html`<input class="input" type="${type}" ${common}${ph} value="${v}"
        ${raw(f.maxLength ? `maxlength="${f.maxLength}"` : "")} ${raw(f.min ? `min="${f.min}"` : "")} ${raw(f.max ? `max="${f.max}"` : "")}
        ${raw(f.autocomplete ? `autocomplete="${f.autocomplete}"` : "")}>`;
    }
  }
}

/** Render a field grid. `values` pre-fills inputs. */
export function renderFields(fields, values = {}, idPrefix = uid("f")) {
  return html`<div class="form-grid">
    ${fields.filter((f) => !f.hidden).map((f) => {
      const id = `${idPrefix}-${f.name}`;
      const value = values[f.name] ?? f.default ?? (f.type === "members" ? [] : "");
      const groupLike = ["segmented", "members", "member", "color"].includes(f.type);
      return html`
        <div class="${cx("field", f.span === "full" || ["textarea", "members", "file"].includes(f.type) ? "field--full" : "", f.className)}" data-field="${f.name}">
          ${f.type === "switch" ? "" : html`<${raw(groupLike ? "span" : "label")} class="field__label" id="${id}-label" ${raw(groupLike ? "" : `for="${id}"`)}>
            ${f.label}${f.required ? html`<span class="req" aria-hidden="true">*</span>` : ""}${f.optionalLabel ? html` <span class="field__optional">optional</span>` : ""}
          </${raw(groupLike ? "span" : "label")}>`}
          ${controlHTML(f, value, id)}
          ${f.hint && f.type !== "file" ? html`<span class="field__hint" id="${id}-hint">${f.hint}</span>` : ""}
          <span class="field__error" id="${id}-error" role="alert"></span>
        </div>`;
    })}
  </div>`;
}

/* --------------------------------------------------------------- Reading --- */

/** Read typed values from a form for the given schema. */
export function readValues(form, fields) {
  const out = {};
  for (const f of fields) {
    if (f.hidden) { if (f.default !== undefined) out[f.name] = f.default; continue; }
    const els = form.elements[f.name];
    switch (f.type) {
      case "number":
      case "money": {
        const raw = form.querySelector(`[name="${f.name}"]`)?.value.trim();
        out[f.name] = raw === "" || raw === undefined ? (f.required ? NaN : f.emptyValue ?? 0) : Number(raw);
        break;
      }
      case "switch":
        out[f.name] = Boolean(form.querySelector(`[name="${f.name}"]`)?.checked);
        break;
      case "members":
        out[f.name] = [...form.querySelectorAll(`[name="${f.name}"]:checked`)].map((i) => i.value);
        break;
      case "member":
      case "segmented":
      case "color":
        out[f.name] = form.querySelector(`[name="${f.name}"]:checked`)?.value ?? "";
        break;
      case "file":
        out[f.name] = form.querySelector(`[name="${f.name}"]`)?.files?.[0] ?? null;
        break;
      default: {
        const el = els instanceof RadioNodeList ? els[0] : els;
        out[f.name] = (el?.value ?? "").trim();
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------ Validation --- */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^[+()\d][\d\s()+-]{1,24}$/;

/** Returns { fieldName: "message" } for every invalid field. */
export function validateValues(fields, values) {
  const errors = {};
  for (const f of fields) {
    if (f.hidden) continue;
    const v = values[f.name];
    const label = f.label || "This field";
    const empty = v === "" || v === null || v === undefined || (Array.isArray(v) && !v.length) || (typeof v === "number" && Number.isNaN(v));

    if (f.required && empty) {
      errors[f.name] = f.type === "members" ? "Choose at least one person." : f.type === "file" ? "Choose a file to upload." : `${label} is required.`;
      continue;
    }
    if (empty) {
      if (f.validate) { const msg = f.validate(v, values); if (msg) errors[f.name] = msg; }
      continue;
    }

    if ((f.type === "number" || f.type === "money") && typeof v === "number") {
      if (!Number.isFinite(v)) errors[f.name] = `Enter a valid number.`;
      else if (f.min !== undefined && v < f.min) errors[f.name] = f.min === 0 ? `${label} can't be negative.` : `${label} must be at least ${f.min}.`;
      else if (f.max !== undefined && v > f.max) errors[f.name] = `${label} must be ${f.max} or less.`;
      else if (f.integer && !Number.isInteger(v)) errors[f.name] = `Use a whole number.`;
    }
    if (typeof v === "string") {
      if (f.maxLength && v.length > f.maxLength) errors[f.name] = `Keep it under ${f.maxLength} characters.`;
      if (f.type === "email" && !EMAIL_RE.test(v)) errors[f.name] = "Enter a valid email address.";
      if (f.type === "tel" && !PHONE_RE.test(v)) errors[f.name] = "Enter a valid phone number.";
      if (f.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(v)) errors[f.name] = "Enter a valid date.";
      if (f.type === "time" && !/^\d{2}:\d{2}$/.test(v)) errors[f.name] = "Enter a valid time.";
    }
    if (!errors[f.name] && f.validate) {
      const msg = f.validate(v, values);
      if (msg) errors[f.name] = msg;
    }
  }
  return errors;
}

/** Show (or clear) errors in the form. Focuses the first invalid field. */
export function showErrors(form, errors, { focus = true } = {}) {
  form.querySelectorAll(".field").forEach((fieldEl) => {
    const name = fieldEl.dataset.field;
    const msg = errors[name];
    fieldEl.classList.toggle("has-error", Boolean(msg));
    const errEl = fieldEl.querySelector(".field__error");
    if (errEl) errEl.textContent = msg || "";
    fieldEl.querySelectorAll("input, select, textarea").forEach((input) => {
      if (msg) {
        input.setAttribute("aria-invalid", "true");
        input.setAttribute("aria-describedby", errEl.id);
      } else {
        input.removeAttribute("aria-invalid");
        input.removeAttribute("aria-describedby");
      }
    });
  });
  if (focus) {
    const first = form.querySelector(".field.has-error input, .field.has-error select, .field.has-error textarea");
    first?.focus();
  }
  return Object.keys(errors).length === 0;
}

/* ------------------------------------------------------------ Form modal --- */

/**
 * Open a dialog containing a validated form.
 * `onSubmit(values)` may be async; throw an Error to show its message.
 * Return `false` from onSubmit to keep the dialog open.
 */
export function formModal({
  title, description = "", fields, values = {}, submitLabel = "Save", size = "md",
  onSubmit, onChange, danger = null, intro = null,
}) {
  const formId = uid("form");
  const form = document.createElement("form");
  form.id = formId;
  form.noValidate = true;
  form.className = "form";
  render(form, html`
    ${intro ?? ""}
    ${renderFields(fields, values, formId)}
    <p class="form__error" role="alert" hidden></p>
  `);

  const modal = openModal({
    title,
    description,
    size,
    body: form,
    footer: html`
      ${danger ? html`<button type="button" class="btn btn--ghost btn--danger-text" data-danger>${raw(icon("trash"))}${danger.label}</button><span class="modal__footer-spacer"></span>` : ""}
      <button type="button" class="btn btn--secondary" data-close>Cancel</button>
      <button type="submit" class="btn btn--primary" form="${formId}" data-submit>${submitLabel}</button>`,
  });

  const submitBtn = modal.dialog.querySelector("[data-submit]");
  const formError = form.querySelector(".form__error");
  let submitted = false;

  // Re-validate a field as soon as the user fixes it (after the first submit attempt).
  const revalidate = (e) => {
    if (e.type === "input" || e.type === "change") onChange?.(readValues(form, fields), form, e);
    if (!submitted) return;
    const errors = validateValues(fields, readValues(form, fields));
    showErrors(form, errors, { focus: false });
  };
  form.addEventListener("input", revalidate);
  form.addEventListener("change", revalidate);

  // File inputs: show the chosen file name, support drag & drop.
  form.querySelectorAll(".dropzone").forEach((zone) => {
    const input = zone.querySelector('input[type="file"]');
    const label = zone.querySelector("[data-file-label]");
    input.addEventListener("change", () => { if (input.files[0]) label.textContent = input.files[0].name; });
    zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("is-dragover"); });
    zone.addEventListener("dragleave", () => zone.classList.remove("is-dragover"));
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      zone.classList.remove("is-dragover");
      if (e.dataTransfer.files.length) {
        input.files = e.dataTransfer.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submitBtn.classList.contains("is-loading")) return; // no double submits
    submitted = true;
    formError.hidden = true;
    const data = readValues(form, fields);
    const errors = validateValues(fields, data);
    if (!showErrors(form, errors)) return;

    submitBtn.classList.add("is-loading");
    submitBtn.setAttribute("aria-busy", "true");
    try {
      const result = await onSubmit?.(data, form);
      if (result !== false) modal.close(true);
    } catch (err) {
      // Field errors are expected validation; only log real failures.
      if (!err?.field) console.error(err);
      if (err?.field) {
        showErrors(form, { [err.field]: err.message });
      } else {
        formError.textContent = err?.message || "Something went wrong. Please try again.";
        formError.hidden = false;
      }
    } finally {
      submitBtn.classList.remove("is-loading");
      submitBtn.removeAttribute("aria-busy");
    }
  });

  if (danger) {
    modal.dialog.querySelector("[data-danger]").addEventListener("click", async () => {
      const done = await danger.onClick?.();
      if (done !== false) modal.close();
    });
  }

  return modal;
}

/** Error that points at a specific field: throw new FieldError("name", "Already exists"). */
export class FieldError extends Error {
  constructor(field, message) {
    super(message);
    this.field = field;
  }
}
