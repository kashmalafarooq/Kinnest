/**
 * Emergency contacts: numbers the family needs in a hurry, one tap to call.
 */

import { html, render as paint, cx, debounce, matches, sortBy, groupBy, initials } from "../core/utils.js";
import * as store from "../core/store.js";
import { setParams } from "../core/router.js";
import { formModal } from "../ui/form.js";
import { toast } from "../ui/toast.js";
import { pageHeader, emptyState, filterChips, searchInput, focusRecord, ic } from "../ui/components.js";
import { delegate, combine, actorName, deleteWithUndo, iconButton, resultCount } from "../ui/kit.js";

export const CONTACT_CATEGORIES = ["Emergency services", "Medical", "Family", "Neighbours", "School", "Work", "Utilities & repairs", "Other"];
const CATEGORY_ICON = { "Emergency services": "emergency", Medical: "medicine", Family: "members", Neighbours: "pin", School: "calendar", Work: "user", "Utilities & repairs": "settings" };

/** "tel:" link value: keep digits and a leading +. */
export const telHref = (phone) => `tel:${String(phone).replace(/[^\d+]/g, "")}`;

export function openContactForm(record = null, defaults = {}) {
  formModal({
    title: record ? "Edit contact" : "Add a contact",
    submitLabel: record ? "Save changes" : "Add contact",
    values: record ?? { category: "Family", favorite: false, ...defaults },
    fields: [
      { name: "name", label: "Name", required: true, maxLength: 60, placeholder: "Person or service", autofocus: true },
      { name: "relationship", label: "Who they are", maxLength: 60, placeholder: "e.g. Family doctor, Neighbour" },
      { name: "phone", label: "Phone", type: "tel", required: true, maxLength: 25, placeholder: "e.g. +92 300 1234567 or 1122", autocomplete: "off" },
      { name: "phone2", label: "Second phone", type: "tel", maxLength: 25 },
      { name: "category", label: "Group", type: "combo", options: CONTACT_CATEGORIES, required: true, maxLength: 40 },
      { name: "favorite", label: "Quick call", type: "switch", switchLabel: "Pin to the quick-call bar" },
      { name: "address", label: "Address", maxLength: 140, span: "full" },
      { name: "notes", label: "Notes", type: "textarea", rows: 2, maxLength: 300, placeholder: "Hours, what to say, who to ask for…" },
    ],
    onSubmit: (v) => {
      const dup = store.all("contacts").find((c) => c.id !== record?.id && c.phone.replace(/\D/g, "") === v.phone.replace(/\D/g, ""));
      if (record) {
        store.update("contacts", record.id, v);
        toast.success(`${v.name} updated.`);
      } else {
        store.add("contacts", v, { activity: `${actorName()} added ${v.name} to emergency contacts`, icon: "emergency" });
        toast.success(dup ? `${v.name} added. Note: ${dup.name} has the same number.` : `${v.name} added.`, { title: "Contact saved" });
      }
    },
  });
}

async function copyNumber(phone) {
  try {
    await navigator.clipboard.writeText(phone);
    toast.success(`${phone} copied.`);
  } catch {
    toast.info(`Number: ${phone}`, { title: "Copy not available" });
  }
}

export function render({ el, params }) {
  const ui = { q: "", category: params.category || "all" };

  paint(el, html`
    ${pageHeader({
      title: "Emergency contacts",
      description: "The numbers your family needs in a hurry. Tap to call from a phone.",
      actions: html`<button type="button" class="btn btn--primary" data-action="add">${ic("plus")}Add contact</button>`,
    })}
    <section class="quick-call" data-region="quick" aria-label="Quick call"></section>
    <div class="toolbar">
      ${searchInput("Search names, numbers, notes…")}
      <div data-region="chips" class="chip-scroll"></div>
    </div>
    <div data-region="list"></div>`);

  const $ = (r) => el.querySelector(`[data-region="${r}"]`);

  function row(c) {
    return html`<li class="list-item contact" data-id="${c.id}">
      <span class="list-item__lead"><span class="${cx("contact__avatar", c.category === "Emergency services" && "contact__avatar--sos")}" aria-hidden="true">${CATEGORY_ICON[c.category] && c.category !== "Family" ? html`${ic(CATEGORY_ICON[c.category], "icon--sm")}` : initials(c.name)}</span></span>
      <div class="list-item__main">
        <p class="list-item__title">${c.name}${c.favorite ? html` <span class="contact__star" title="On the quick-call bar">${ic("star", "icon--sm")}<span class="sr-only">(quick call)</span></span>` : ""}</p>
        <p class="list-item__meta">
          ${c.relationship ? html`<span>${c.relationship}</span>` : ""}
          ${c.address ? html`<span class="meta-sep"></span><span>${ic("pin")}${c.address}</span>` : ""}
          ${c.notes ? html`<span class="meta-sep"></span><span>${c.notes}</span>` : ""}
        </p>
      </div>
      <div class="list-item__side contact__numbers">
        <a class="btn btn--soft btn--sm contact__call" href="${telHref(c.phone)}" aria-label="Call ${c.name} on ${c.phone}">${ic("phone", "icon--sm")}<span class="numeric">${c.phone}</span></a>
        ${c.phone2 ? html`<a class="btn btn--ghost btn--sm" href="${telHref(c.phone2)}" aria-label="Call ${c.name} on ${c.phone2}"><span class="numeric">${c.phone2}</span></a>` : ""}
      </div>
      <div class="list-item__actions">
        ${iconButton("copy", `Copy ${c.name}'s number`, 'data-action="copy"')}
        ${iconButton("star", c.favorite ? `Remove ${c.name} from quick call` : `Add ${c.name} to quick call`, `data-action="favorite" aria-pressed="${c.favorite}"`, c.favorite ? "is-on" : "")}
        ${iconButton("edit", `Edit ${c.name}`, 'data-action="edit"')}
        ${iconButton("trash", `Delete ${c.name}`, 'data-action="delete"')}
      </div>
    </li>`;
  }

  function draw() {
    const all = store.all("contacts");
    const favs = sortBy(all.filter((c) => c.favorite), (c) => `${c.category === "Emergency services" ? 0 : 1}${c.name}`);
    paint($("quick"), favs.length ? html`
      ${favs.map((c) => html`<a class="${cx("quick-call__item", c.category === "Emergency services" && "is-sos")}" href="${telHref(c.phone)}" aria-label="Call ${c.name} on ${c.phone}">
        <span class="quick-call__icon">${ic("phone")}</span>
        <span class="quick-call__text"><strong>${c.name}</strong><span class="numeric">${c.phone}</span></span>
      </a>`)}` : "");

    const cats = [...new Set([...CONTACT_CATEGORIES, ...all.map((c) => c.category)])].filter((c) => all.some((x) => x.category === c));
    if (ui.category !== "all" && !cats.includes(ui.category)) ui.category = "all";
    paint($("chips"), filterChips([{ value: "all", label: "All", count: all.length }, ...cats.map((c) => ({ value: c, label: c, count: all.filter((x) => x.category === c).length }))], ui.category, "category"));

    let items = all;
    if (ui.category !== "all") items = items.filter((c) => c.category === ui.category);
    if (ui.q) {
      const digits = ui.q.replace(/\D/g, "");
      items = items.filter((c) => matches(`${c.name} ${c.relationship} ${c.address} ${c.notes} ${c.category}`, ui.q) || (digits.length >= 2 && `${c.phone}${c.phone2}`.replace(/\D/g, "").includes(digits)));
    }

    if (!all.length) {
      paint($("list"), html`<div class="card">${emptyState({ icon: "emergency", title: "No contacts yet", message: "Add your local emergency numbers, family doctor, and a trusted neighbour first.", action: { id: "add", label: "Add a contact", icon: "plus" } })}</div>`);
      return;
    }
    if (!items.length) {
      paint($("list"), html`<div class="card">${emptyState({ icon: "search", title: "No matching contacts", action: { id: "reset", label: "Clear search", variant: "btn--secondary" }, compact: true })}</div>`);
      return;
    }
    const order = [...CONTACT_CATEGORIES];
    const groups = groupBy(sortBy(items, (c) => c.name.toLowerCase()), (c) => c.category);
    const keys = Object.keys(groups).sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99) || a.localeCompare(b));
    paint($("list"), html`${resultCount(items.length, all.length, "contacts")}<div class="stack">
      ${keys.map((k) => html`<section class="card card--list">
        <header class="list-group__header"><h2 class="list-group__title">${k}</h2><span class="text-sm text-muted">${groups[k].length}</span></header>
        <ul class="list" role="list">${groups[k].map(row)}</ul>
      </section>`)}</div>`);
  }

  const setSearch = debounce((v) => { ui.q = v.trim(); draw(); }, 120);

  const off = combine(
    delegate(el, "input", "[data-search]", (e, t) => setSearch(t.value)),
    delegate(el, "click", "[data-category]", (e, t) => { ui.category = t.dataset.category; setParams({ category: ui.category === "all" ? "" : ui.category }); draw(); }),
    delegate(el, "click", "[data-action]", (e, t) => {
      const id = t.closest("[data-id]")?.dataset.id;
      const c = id ? store.find("contacts", id) : null;
      switch (t.dataset.action) {
        case "add": openContactForm(null, ui.category !== "all" ? { category: ui.category } : {}); break;
        case "edit": if (c) openContactForm(c); break;
        case "copy": if (c) copyNumber(c.phone); break;
        case "favorite": if (c) store.update("contacts", c.id, { favorite: !c.favorite }); break;
        case "delete": if (c) deleteWithUndo({ collection: "contacts", record: c, label: c.name, noun: "Contact", icon: "emergency" }); break;
        case "reset": ui.q = ""; ui.category = "all"; el.querySelector("[data-search]").value = ""; draw(); break;
      }
    }),
    store.subscribe((ev) => { if (store.touches(ev, "contacts")) draw(); }),
  );

  draw();
  focusRecord(el, params.focus);
  return off;
}
