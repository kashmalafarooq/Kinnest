/**
 * Household inventory: what the family owns and keeps in stock,
 * with low-stock warnings and item condition.
 */

import { html, render as paint, cx, debounce, matches, sortBy, groupBy } from "../core/utils.js";
import { number, formatDate, todayISO } from "../core/format.js";
import * as store from "../core/store.js";
import { isLowStock } from "../core/selectors.js";
import { setParams } from "../core/router.js";
import { formModal } from "../ui/form.js";
import { toast } from "../ui/toast.js";
import { pageHeader, emptyState, statCard, filterChips, searchInput, focusRecord, badge, ic } from "../ui/components.js";
import { delegate, combine, actorName, deleteWithUndo, rememberCategory, toolbarSelect, iconButton, resultCount } from "../ui/kit.js";
import { openGroceriesFor } from "../core/links.js";
import { addToShoppingList } from "../ui/connections.js";
import { href } from "../core/router.js";

export const CONDITIONS = ["New", "Good", "Fair", "Needs repair"];
const CONDITION_TONE = { New: "success", Good: "", Fair: "warning", "Needs repair": "danger" };
const INV_UNITS = ["pcs", "kg", "g", "L", "packs", "bottles", "rolls", "boxes", "kit", "sets"];

export const needsAttention = (i) => isLowStock(i) || i.condition === "Needs repair";

export function openInventoryForm(record = null, defaults = {}) {
  const settings = store.getSettings();
  formModal({
    title: record ? "Edit item" : "Add household item",
    submitLabel: record ? "Save changes" : "Add item",
    values: record ?? { quantity: 1, unit: "pcs", minQuantity: 0, condition: "Good", category: settings.inventoryCategories[0], ...defaults },
    fields: [
      { name: "name", label: "Item", required: true, maxLength: 80, placeholder: "e.g. Laundry detergent", autofocus: true, span: "full" },
      { name: "category", label: "Category", type: "combo", options: settings.inventoryCategories, required: true, maxLength: 40 },
      { name: "location", label: "Where it's kept", maxLength: 60, placeholder: "e.g. Utility room" },
      { name: "quantity", label: "In stock", type: "number", min: 0, required: true },
      { name: "unit", label: "Unit", type: "combo", options: INV_UNITS, maxLength: 20 },
      { name: "minQuantity", label: "Warn me at", type: "number", min: 0, hint: "Low-stock warning when stock reaches this. 0 turns it off.", emptyValue: 0 },
      { name: "condition", label: "Condition", type: "select", options: CONDITIONS },
      { name: "purchaseDate", label: "Bought on", type: "date", validate: (v) => (v && v > todayISO() ? "The purchase date can't be in the future." : "") },
      { name: "notes", label: "Notes", type: "textarea", rows: 2, maxLength: 300, placeholder: "Model, warranty, where to buy more…" },
    ],
    onSubmit: (v) => {
      v.unit = v.unit || "pcs";
      rememberCategory("inventoryCategories", v.category);
      if (record) {
        store.update("inventory", record.id, v);
        toast.success(`${v.name} updated.`);
      } else {
        store.add("inventory", v, { activity: `${actorName()} added ${v.name} to the inventory`, icon: "inventory" });
        toast.success(`${v.name} added to the inventory.`, { title: "Added" });
      }
    },
  });
}

export function render({ el, params }) {
  const ui = {
    q: "",
    filter: ["all", "low", "attention"].includes(params.filter) ? params.filter : "all",
    category: "all",
    sort: "category",
  };

  paint(el, html`
    ${pageHeader({
      title: "Household inventory",
      description: "Everything the household keeps: supplies, appliances and tools. Get warned before something runs out.",
      actions: html`<button type="button" class="btn btn--primary" data-action="add">${ic("plus")}Add item</button>`,
    })}
    <section class="stats-grid" data-region="stats" aria-label="Inventory summary"></section>
    <div class="toolbar">
      ${searchInput("Search items or places…")}
      <div data-region="chips"></div>
      <span class="toolbar__spacer"></span>
      <div data-region="category"></div>
      ${toolbarSelect("sort", "Sort by", [
        { value: "category", label: "Group by category" },
        { value: "name", label: "Name (A–Z)" },
        { value: "stock", label: "Lowest stock first" },
        { value: "location", label: "Group by location" },
      ], ui.sort)}
    </div>
    <div data-region="list"></div>`);

  const $ = (r) => el.querySelector(`[data-region="${r}"]`);

  function filtered() {
    let items = store.all("inventory");
    if (ui.filter === "low") items = items.filter(isLowStock);
    if (ui.filter === "attention") items = items.filter(needsAttention);
    if (ui.category !== "all") items = items.filter((i) => i.category === ui.category);
    if (ui.q) items = items.filter((i) => matches(`${i.name} ${i.category} ${i.location} ${i.notes}`, ui.q));
    return items;
  }

  function row(i, showCategory) {
    const low = isLowStock(i);
    const onList = openGroceriesFor(store.getState(), "inventory", i.id)[0];
    return html`<li class="${cx("list-item", low && "is-low")}" data-id="${i.id}">
      <div class="list-item__main">
        <p class="list-item__title">${i.name}</p>
        <p class="list-item__meta">
          ${showCategory ? html`<span>${i.category}</span>` : ""}
          ${i.location ? html`${showCategory ? html`<span class="meta-sep"></span>` : ""}<span>${ic("pin")} ${i.location}</span>` : ""}
          ${i.purchaseDate ? html`<span class="meta-sep"></span><span>Bought ${formatDate(i.purchaseDate)}</span>` : ""}
          ${i.notes ? html`<span class="meta-sep"></span><span>${i.notes}</span>` : ""}
        </p>
      </div>
      <div class="list-item__side">
        ${low ? badge("Low stock", "danger", true) : ""}
        ${onList ? html`<a class="badge badge--info badge--link" href="${href("groceries", { focus: onList.id })}">${ic("groceries", "icon--sm")}On the list</a>`
          : low ? html`<button type="button" class="btn btn--secondary btn--sm" data-action="shop">${ic("groceries", "icon--sm")}Add to list</button>` : ""}
        ${i.condition && i.condition !== "Good" ? badge(i.condition, CONDITION_TONE[i.condition]) : ""}
        <div class="stepper" role="group" aria-label="Quantity of ${i.name}">
          <button type="button" class="stepper__btn" data-action="dec" aria-label="Use one ${i.name}" ${i.quantity <= 0 ? html`disabled` : ""}>${ic("minus", "icon--sm")}</button>
          <span class="${cx("stepper__value numeric", low && "text-danger")}" aria-live="polite">${number(i.quantity, 2)} <span class="stepper__unit">${i.unit}</span></span>
          <button type="button" class="stepper__btn" data-action="inc" aria-label="Add one ${i.name}">${ic("plus", "icon--sm")}</button>
        </div>
      </div>
      <div class="list-item__actions">
        ${iconButton("edit", `Edit ${i.name}`, 'data-action="edit"')}
        ${iconButton("trash", `Delete ${i.name}`, 'data-action="delete"')}
      </div>
    </li>`;
  }

  function draw() {
    const state = store.getState();
    const all = state.inventory;
    const low = all.filter(isLowStock);
    const repair = all.filter((i) => i.condition === "Needs repair");
    paint($("stats"), html`
      ${statCard({ label: "Items tracked", value: all.length, iconName: "inventory", meta: `${new Set(all.map((i) => i.category)).size} categories` })}
      ${statCard({ label: "Running low", value: low.length, iconName: "alert", tone: low.length ? "brick" : "sage", meta: low.length ? low.slice(0, 2).map((i) => i.name).join(", ") + (low.length > 2 ? "…" : "") : "Everything is stocked" })}
      ${statCard({ label: "Needs repair", value: repair.length, iconName: "settings", tone: repair.length ? "ochre" : "sage", meta: repair.length ? repair.map((i) => i.name).join(", ") : "All in working order" })}`);

    paint($("chips"), filterChips([
      { value: "all", label: "All", count: all.length },
      { value: "low", label: "Low stock", count: low.length },
      { value: "attention", label: "Needs attention", count: all.filter(needsAttention).length },
    ], ui.filter));

    const categories = [...new Set([...state.settings.inventoryCategories, ...all.map((i) => i.category)])];
    if (ui.category !== "all" && !categories.includes(ui.category)) ui.category = "all";
    paint($("category"), toolbarSelect("category", "Filter by category", [{ value: "all", label: "All categories" }, ...categories.map((c) => ({ value: c, label: c }))], ui.category));

    const items = filtered();
    if (!all.length) {
      paint($("list"), html`<div class="card">${emptyState({ icon: "inventory", title: "Nothing tracked yet", message: "Add supplies you restock regularly, plus appliances and tools you want to keep an eye on.", action: { id: "add", label: "Add the first item", icon: "plus" } })}</div>`);
      return;
    }
    if (!items.length) {
      paint($("list"), html`<div class="card">${emptyState({ icon: ui.filter === "all" ? "search" : "check", title: ui.filter === "low" && !ui.q ? "Nothing is running low" : "No matching items", message: ui.filter === "all" ? "Try a different search or category." : "Try another filter.", action: { id: "reset", label: "Show all items", variant: "btn--secondary" }, compact: true })}</div>`);
      return;
    }

    let body;
    if (ui.sort === "category" || ui.sort === "location") {
      const key = ui.sort === "category" ? (i) => i.category : (i) => i.location || "No location";
      const groups = groupBy(sortBy(items, (i) => i.name.toLowerCase()), key);
      body = Object.keys(groups).sort((a, b) => a.localeCompare(b)).map((k) => html`
        <section class="card card--list">
          <header class="list-group__header"><h2 class="list-group__title">${k}</h2><span class="text-sm text-muted">${groups[k].length} ${groups[k].length === 1 ? "item" : "items"}</span></header>
          <ul class="list" role="list">${groups[k].map((i) => row(i, ui.sort === "location"))}</ul>
        </section>`);
    } else {
      const sorted = ui.sort === "name" ? sortBy(items, (i) => i.name.toLowerCase())
        : sortBy(items, (i) => (i.minQuantity > 0 ? i.quantity / i.minQuantity : 999));
      body = html`<div class="card card--list"><ul class="list" role="list">${sorted.map((i) => row(i, true))}</ul></div>`;
    }
    paint($("list"), html`${resultCount(items.length, all.length, "items")}<div class="stack">${body}</div>`);
  }

  const setSearch = debounce((v) => { ui.q = v.trim(); draw(); }, 120);

  function step(item, delta) {
    const quantity = Math.max(0, Math.round((item.quantity + delta) * 100) / 100);
    const wasLow = isLowStock(item);
    const next = store.update("inventory", item.id, { quantity });
    if (next && !wasLow && isLowStock(next)) {
      const listed = openGroceriesFor(store.getState(), "inventory", item.id).length > 0;
      toast.warning(`${item.name} is running low (${number(quantity, 2)} ${item.unit} left).`, {
        title: "Low stock",
        action: listed ? null : { label: "Add to list", onClick: () => addToShoppingList("inventory", store.find("inventory", item.id) ?? item) },
      });
    }
  }

  const off = combine(
    delegate(el, "input", "[data-search]", (e, t) => setSearch(t.value)),
    delegate(el, "change", "[data-control]", (e, t) => { ui[t.dataset.control] = t.value; draw(); }),
    delegate(el, "click", "[data-filter]", (e, t) => { ui.filter = t.dataset.filter; setParams({ filter: ui.filter === "all" ? "" : ui.filter }); draw(); }),
    delegate(el, "click", "[data-action]", (e, t) => {
      const id = t.closest("[data-id]")?.dataset.id;
      const rec = id ? store.find("inventory", id) : null;
      switch (t.dataset.action) {
        case "add": openInventoryForm(null, ui.category !== "all" ? { category: ui.category } : {}); break;
        case "edit": if (rec) openInventoryForm(rec); break;
        case "delete": if (rec) deleteWithUndo({ collection: "inventory", record: rec, label: rec.name, noun: "Item", icon: "inventory" }); break;
        case "inc": if (rec) step(rec, 1); break;
        case "dec": if (rec) step(rec, -1); break;
        case "shop": if (rec) addToShoppingList("inventory", rec); break;
        case "reset": ui.q = ""; ui.filter = "all"; ui.category = "all"; el.querySelector("[data-search]").value = ""; setParams({ filter: "" }); draw(); break;
      }
    }),
    store.subscribe((ev) => { if (store.touches(ev, "inventory", "groceries", "settings")) draw(); }),
  );

  draw();
  focusRecord(el, params.focus);
  return off;
}
