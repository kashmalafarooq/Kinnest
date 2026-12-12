/**
 * Groceries: the family's shared shopping list, grouped by aisle.
 */

import { html, render as paint, cx, debounce, matches, sortBy, groupBy } from "../core/utils.js";
import { money, timeAgo, number } from "../core/format.js";
import * as store from "../core/store.js";
import { groceryStats, memberById } from "../core/selectors.js";
import { setParams, href } from "../core/router.js";
import { formModal } from "../ui/form.js";
import { confirmDialog } from "../ui/confirm.js";
import { toast } from "../ui/toast.js";
import { pageHeader, emptyState, statCard, filterChips, searchInput, avatar, memberOptions, focusRecord, ic } from "../ui/components.js";
import { delegate, combine, actorName, currentMemberId, deleteWithUndo, rememberCategory, toolbarSelect, iconButton, resultCount } from "../ui/kit.js";
import { groceryPurchaseEffects, logGroceriesAsExpense, unloggedGroceries, linkNote } from "../ui/connections.js";

export const UNITS = ["pcs", "kg", "g", "L", "ml", "dozen", "pack", "packs", "box", "bottle", "bottles", "loaf", "loaves", "bag", "can", "tubes"];

/** Open the add / edit dialog. Exported for the dashboard's quick-add. */
export function openGroceryForm(record = null, defaults = {}) {
  const settings = store.getSettings();
  const values = record ?? { quantity: 1, unit: "pcs", category: settings.groceryCategories[0] ?? "Pantry", addedBy: currentMemberId(), ...defaults };
  formModal({
    title: record ? "Edit grocery item" : "Add to shopping list",
    submitLabel: record ? "Save changes" : "Add item",
    values,
    fields: [
      { name: "name", label: "Item", required: true, maxLength: 80, placeholder: "e.g. Basmati rice", autofocus: true, span: "full" },
      { name: "quantity", label: "Quantity", type: "number", min: 0.01, required: true, step: "any" },
      { name: "unit", label: "Unit", type: "combo", options: UNITS, maxLength: 20, placeholder: "pcs" },
      { name: "category", label: "Aisle / category", type: "combo", options: settings.groceryCategories, required: true, maxLength: 40 },
      { name: "price", label: "Estimated price", type: "money", min: 0, blankZero: true, placeholder: "0", hint: "Total for this quantity. Leave empty if unsure." },
      { name: "addedBy", label: "Added by", type: "member", options: memberOptions(store.all("members")) },
      { name: "notes", label: "Notes", maxLength: 140, placeholder: "Brand, size, or where to buy", span: "full" },
    ],
    onSubmit: (v) => {
      v.unit = v.unit || "pcs";
      rememberCategory("groceryCategories", v.category);
      if (record) {
        store.update("groceries", record.id, v);
        toast.success(`${v.name} updated.`);
      } else {
        const duplicate = store.all("groceries").find((g) => !g.purchased && g.name.toLowerCase() === v.name.toLowerCase());
        store.add("groceries", v, { activity: `${actorName()} added ${v.name} to groceries`, icon: "groceries" });
        toast.success(duplicate ? `${v.name} added. It was already on the list once, so check the quantity.` : `${v.name} added to the list.`, { title: "Added" });
      }
    },
  });
}

export function render({ el, params }) {
  const ui = {
    q: "",
    filter: ["all", "pending", "purchased"].includes(params.filter) ? params.filter : "all",
    category: params.category || "all",
    sort: "aisle",
  };

  paint(el, html`
    ${pageHeader({
      title: "Groceries",
      description: "Your shared shopping list, organised by aisle. Tick items off as they go in the basket.",
      actions: html`
        <span data-region="log"></span>
        <button type="button" class="btn btn--secondary" data-action="clear-purchased">${ic("check")}Clear purchased</button>
        <button type="button" class="btn btn--primary" data-action="add">${ic("plus")}Add item</button>`,
    })}
    <section class="stats-grid" data-region="stats" aria-label="Shopping summary"></section>
    <div class="toolbar">
      ${searchInput("Search the list…")}
      <div data-region="chips"></div>
      <span class="toolbar__spacer"></span>
      <div data-region="category"></div>
      ${toolbarSelect("sort", "Sort by", [
        { value: "aisle", label: "Group by aisle" },
        { value: "name", label: "Name (A–Z)" },
        { value: "price", label: "Price (high to low)" },
        { value: "recent", label: "Recently added" },
      ], ui.sort)}
    </div>
    <div data-region="list"></div>`);

  const $ = (r) => el.querySelector(`[data-region="${r}"]`);

  function filtered() {
    let items = store.all("groceries");
    if (ui.filter === "pending") items = items.filter((g) => !g.purchased);
    if (ui.filter === "purchased") items = items.filter((g) => g.purchased);
    if (ui.category !== "all") items = items.filter((g) => g.category === ui.category);
    if (ui.q) items = items.filter((g) => matches(`${g.name} ${g.category} ${g.notes}`, ui.q));
    return items;
  }

  function row(g) {
    const who = memberById(store.getState(), g.addedBy);
    const meta = [g.notes, who ? `Added by ${who.name.split(" ")[0]}` : "", g.purchased && g.purchasedAt ? `Bought ${timeAgo(g.purchasedAt)}` : ""].filter(Boolean);
    return html`
      <li class="${cx("list-item", g.purchased && "is-done")}" data-id="${g.id}">
        <label class="checkbox list-item__check">
          <input type="checkbox" data-action="toggle" ${g.purchased ? html`checked` : ""} aria-label="${g.purchased ? "Mark as not bought" : "Mark as bought"}: ${g.name}">
        </label>
        <div class="list-item__main">
          <p class="list-item__title">${g.name} <span class="list-item__qty">${number(g.quantity, 2)} ${g.unit}</span></p>
          ${meta.length ? html`<p class="list-item__meta">${meta.join(" · ")}</p>` : ""}
          ${g.linkType ? html`<p class="list-item__meta">${linkNote(store.getState(), g.linkType, g.linkId, g.linkType === "inventory" ? "Restocks" : "Refill for")}</p>` : ""}
        </div>
        ${g.expenseId && store.find("expenses", g.expenseId) ? html`<a class="badge badge--success badge--link" href="${href("expenses", { focus: g.expenseId })}" title="Logged as an expense">${ic("expenses", "icon--sm")}Logged</a>` : ""}
        ${ui.sort !== "aisle" ? html`<span class="badge">${g.category}</span>` : ""}
        <span class="list-item__amount numeric">${g.price ? money(g.price) : html`<span class="text-subtle">—</span>`}</span>
        <div class="list-item__actions">
          ${iconButton("edit", `Edit ${g.name}`, 'data-action="edit"')}
          ${iconButton("trash", `Delete ${g.name}`, 'data-action="delete"')}
        </div>
      </li>`;
  }

  function draw() {
    const state = store.getState();
    const s = groceryStats(state);
    paint($("stats"), html`
      ${statCard({ label: "Still to buy", value: s.pending, iconName: "groceries", meta: s.pending ? `${money(s.remainingCost)} estimated` : "All done" })}
      ${statCard({ label: "In the basket", value: `${s.purchased}/${s.total}`, iconName: "check", tone: "sage", progress: s.progress, progressTone: "success", meta: `${Math.round(s.progress * 100)}% of the list` })}
      ${statCard({ label: "List total", value: money(s.estimatedTotal), iconName: "expenses", tone: "ochre", meta: "Estimated, all items" })}`);

    const unlogged = unloggedGroceries(state);
    paint($("log"), unlogged.length ? html`<button type="button" class="btn btn--secondary" data-action="log-expense">${ic("expenses")}Log ${unlogged.length} as expense</button>` : "");

    const all = state.groceries;
    paint($("chips"), filterChips([
      { value: "all", label: "All", count: all.length },
      { value: "pending", label: "To buy", count: s.pending },
      { value: "purchased", label: "Bought", count: s.purchased },
    ], ui.filter));

    const categories = [...new Set([...state.settings.groceryCategories, ...all.map((g) => g.category)])];
    if (ui.category !== "all" && !categories.includes(ui.category)) ui.category = "all";
    paint($("category"), toolbarSelect("category", "Filter by aisle", [{ value: "all", label: "All aisles" }, ...categories.map((c) => ({ value: c, label: c }))], ui.category));

    const items = filtered();
    if (!all.length) {
      paint($("list"), html`<div class="card">${emptyState({ icon: "groceries", title: "Your shopping list is empty", message: "Add what the family needs and everyone will see the same list.", action: { id: "add", label: "Add the first item", icon: "plus" } })}</div>`);
      return;
    }
    if (!items.length) {
      paint($("list"), html`<div class="card">${emptyState({ icon: "search", title: "Nothing matches", message: "Try a different search or filter.", action: { id: "reset", label: "Clear filters", variant: "btn--secondary" }, compact: true })}</div>`);
      return;
    }

    let body;
    if (ui.sort === "aisle") {
      const order = state.settings.groceryCategories;
      const groups = groupBy(sortBy(items, (g) => `${g.purchased ? 1 : 0}${g.name.toLowerCase()}`), (g) => g.category);
      const keys = Object.keys(groups).sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999) || a.localeCompare(b));
      body = keys.map((k) => {
        const left = groups[k].filter((g) => !g.purchased).length;
        return html`<section class="card card--list" aria-labelledby="aisle-${k.replace(/\W+/g, "-")}">
          <header class="list-group__header">
            <h2 class="list-group__title" id="aisle-${k.replace(/\W+/g, "-")}">${k}</h2>
            <span class="text-sm text-muted">${left ? `${left} to buy` : "All bought"}</span>
          </header>
          <ul class="list" role="list">${groups[k].map(row)}</ul>
        </section>`;
      });
    } else {
      const sorted = ui.sort === "name" ? sortBy(items, (g) => g.name.toLowerCase())
        : ui.sort === "price" ? sortBy(items, (g) => g.price, "desc")
        : sortBy(items, (g) => g.createdAt, "desc");
      body = html`<div class="card card--list"><ul class="list" role="list">${sorted.map(row)}</ul></div>`;
    }
    paint($("list"), html`${resultCount(items.length, all.length, "items")}<div class="stack">${body}</div>`);
  }

  const setSearch = debounce((v) => { ui.q = v.trim(); draw(); }, 120);

  const off = combine(
    delegate(el, "input", "[data-search]", (e, t) => setSearch(t.value)),
    delegate(el, "change", "[data-control]", (e, t) => {
      ui[t.dataset.control] = t.value;
      if (t.dataset.control === "category") setParams({ category: t.value === "all" ? "" : t.value });
      draw();
    }),
    delegate(el, "click", "[data-filter]", (e, t) => { ui.filter = t.dataset.filter; setParams({ filter: ui.filter === "all" ? "" : ui.filter }); draw(); }),
    delegate(el, "change", '[data-action="toggle"]', (e, t) => {
      const g = store.find("groceries", t.closest("[data-id]").dataset.id);
      if (!g) return;
      const purchased = t.checked;
      store.batch(() => {
        const effects = groceryPurchaseEffects(g, purchased); // e.g. restock the linked household item
        store.update("groceries", g.id, { purchased, purchasedAt: purchased ? Date.now() : null, ...effects },
          purchased ? { activity: `${actorName()} bought ${g.name}`, icon: "groceries" } : {});
      });
    }),
    delegate(el, "click", "[data-action]", async (e, t) => {
      const action = t.dataset.action;
      const id = t.closest("[data-id]")?.dataset.id;
      const g = id ? store.find("groceries", id) : null;
      if (action === "add") openGroceryForm(null, ui.category !== "all" ? { category: ui.category } : {});
      else if (action === "edit" && g) openGroceryForm(g);
      else if (action === "delete" && g) deleteWithUndo({ collection: "groceries", record: g, label: g.name, noun: "Item", icon: "groceries", skipConfirm: true });
      else if (action === "reset") {
        ui.q = ""; ui.filter = "all"; ui.category = "all";
        el.querySelector("[data-search]").value = "";
        setParams({ filter: "", category: "" });
        draw();
      } else if (action === "clear-purchased") clearPurchased();
      else if (action === "log-expense") logGroceriesAsExpense();
    }),
    store.subscribe((ev) => { if (store.touches(ev, "groceries", "expenses", "inventory", "medicines", "members", "settings")) draw(); }),
  );

  draw();
  focusRecord(el, params.focus);
  return off;
}

async function clearPurchased() {
  const bought = store.all("groceries").filter((g) => g.purchased);
  if (!bought.length) {
    toast.info("Nothing has been marked as bought yet.");
    return;
  }
  const unlogged = bought.filter((g) => !g.expenseId && g.price > 0);
  const ok = await confirmDialog({
    title: `Clear ${bought.length} bought ${bought.length === 1 ? "item" : "items"}?`,
    message: `They'll be removed from the list. You can undo this straight after.${unlogged.length ? ` ${unlogged.length} of them ${unlogged.length === 1 ? "hasn't" : "haven't"} been logged as an expense yet. Use “Log as expense” first if you want the spending tracked.` : ""}`,
    confirmLabel: "Clear items",
  });
  if (!ok) return;
  store.batch(() => {
    bought.forEach((g) => store.remove("groceries", g.id));
    store.recordActivity(`${actorName()} cleared ${bought.length} bought groceries`, "groceries", "groceries");
  });
  toast({
    tone: "success",
    title: "List tidied",
    message: `${bought.length} bought ${bought.length === 1 ? "item" : "items"} cleared.`,
    action: { label: "Undo", onClick: () => store.batch(() => bought.forEach((g) => store.restore("groceries", g))) },
  });
}
