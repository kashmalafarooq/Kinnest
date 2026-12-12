/**
 * Kinnest: actions that connect one module to another.
 *
 *  - Low-stock household items and medicine refills go onto the shopping list
 *    with one click, linked to where they came from (no duplicates).
 *  - Ticking a linked grocery item restocks the household item it came from.
 *  - Bought groceries can be logged as a single expense.
 *  - "Remind me" on events, appointments, important dates and documents opens
 *    a reminder that is pre-filled and linked back to its source.
 */

import { html, sum } from "../core/utils.js";
import { todayISO, addDaysISO, number, money, formatDateShort } from "../core/format.js";
import * as store from "../core/store.js";
import { navigate, href } from "../core/router.js";
import { resolveLink, openGroceriesFor, activeRemindersFor } from "../core/links.js";
import { toast } from "./toast.js";
import { ic } from "./components.js";
import { actorName, currentMemberId } from "./kit.js";
import { openReminderForm } from "../pages/reminders.js";
import { openExpenseForm } from "../pages/expenses.js";

/* ------------------------------------------------------------ Shopping list --- */

const INVENTORY_TO_AISLE = { Cleaning: "Household", Toiletries: "Personal Care", Kitchen: "Pantry", Household: "Household" };
const sameUnit = (a = "", b = "") => a.trim().toLowerCase().replace(/s$/, "") === b.trim().toLowerCase().replace(/s$/, "");

/** What to buy for a source record: name, quantity, unit and aisle. */
function shoppingDraft(type, r) {
  if (type === "inventory") {
    // Enough to get comfortably back above the warning level.
    const quantity = Math.max(1, (r.minQuantity || 1) * 2 - r.quantity);
    return { name: r.name, quantity, unit: r.unit || "pcs", category: INVENTORY_TO_AISLE[r.category] ?? "Household", notes: r.location ? `For the ${r.location.toLowerCase()}` : "" };
  }
  if (type === "medicines") {
    const who = store.find("members", r.memberId);
    // "5 mg · 1 tablet" → "5 mg": the strength is what matters at the pharmacy.
    const strength = (r.dosage || "").split("·")[0].trim();
    return { name: strength && !r.name.includes(strength) ? `${r.name} ${strength}` : r.name, quantity: 1, unit: "pack", category: "Pharmacy", notes: who ? `Refill for ${who.name.split(" ")[0]}` : "Refill" };
  }
  return null;
}

/** Put a household item or medicine on the shopping list, unless it's already there. */
export function addToShoppingList(type, record) {
  const state = store.getState();
  const existing = openGroceriesFor(state, type, record.id)[0];
  if (existing) {
    toast.info(`${record.name} is already on the shopping list.`, { action: { label: "View list", onClick: () => navigate("groceries", { focus: existing.id }) } });
    return existing;
  }
  const draft = shoppingDraft(type, record);
  if (!draft) return null;
  const settings = store.getSettings();
  if (!settings.groceryCategories.includes(draft.category)) store.updateSettings({ groceryCategories: [...settings.groceryCategories, draft.category] });
  const item = store.add("groceries", { ...draft, addedBy: currentMemberId(), linkType: type, linkId: record.id }, { activity: `${actorName()} added ${draft.name} to groceries`, icon: "groceries" });
  toast({
    tone: "success",
    title: "Added to the shopping list",
    message: `${draft.name} · ${number(draft.quantity, 2)} ${draft.unit}`,
    action: { label: "Undo", onClick: () => store.remove("groceries", item.id) },
  });
  return item;
}

/**
 * Called when a grocery item is ticked or unticked. Linked household items are
 * restocked by the amount bought (and un-restocked if the tick is undone).
 * Returns extra fields to save on the grocery item.
 */
export function groceryPurchaseEffects(g, purchased) {
  const state = store.getState();
  const link = resolveLink(state, g.linkType, g.linkId);
  if (!link) return {};

  if (link.type === "inventory") {
    const inv = link.record;
    if (purchased && !g.restocked) {
      if (!sameUnit(inv.unit, g.unit)) {
        toast.info(`Bought ${g.name}. Update the stock in the inventory, since the units differ (${g.unit} vs ${inv.unit}).`, { action: { label: "Update stock", onClick: () => navigate("inventory", { focus: inv.id }) } });
        return {};
      }
      const quantity = Math.round((inv.quantity + g.quantity) * 100) / 100;
      store.update("inventory", inv.id, { quantity });
      toast.success(`${inv.name}: ${number(quantity, 2)} ${inv.unit} in stock now.`, { title: "Inventory restocked" });
      return { restocked: g.quantity };
    }
    if (!purchased && g.restocked) {
      store.update("inventory", inv.id, { quantity: Math.max(0, Math.round((inv.quantity - g.restocked) * 100) / 100) });
      return { restocked: 0 };
    }
  }

  if (link.type === "medicines" && purchased) {
    toast.success(`Bought ${g.name}. Update its stock so refill warnings stay accurate.`, {
      title: "Refill bought",
      action: { label: "Update stock", onClick: () => navigate("health", { focus: link.id, restock: "1" }) },
    });
  }
  return {};
}

/** Bought items that haven't been logged as an expense yet. */
export const unloggedGroceries = (state = store.getState()) => state.groceries.filter((g) => g.purchased && !g.expenseId);

/** Open a pre-filled expense for everything bought but not yet logged. */
export function logGroceriesAsExpense() {
  const items = unloggedGroceries();
  if (!items.length) {
    toast.info("Everything bought is already logged as an expense.");
    return;
  }
  const total = sum(items, (g) => g.price);
  const settings = store.getSettings();
  const category = settings.expenseCategories.includes("Groceries") ? "Groceries" : settings.expenseCategories[0];
  const names = items.map((g) => g.name).join(", ");
  openExpenseForm(null, {
    title: items.length === 1 ? items[0].name : `Groceries (${items.length} items)`,
    amount: total || "",
    category,
    description: names.length > 280 ? `${names.slice(0, 277)}…` : names,
  }, {
    intro: html`<p class="form-intro">${ic("groceries", "icon--sm")}<span>${items.length} bought ${items.length === 1 ? "item" : "items"}${total ? html`, estimated <strong>${money(total)}</strong>` : ""}. Change the amount to what you actually paid.</span></p>`,
    onSaved: (expense) => store.batch(() => items.forEach((g) => store.update("groceries", g.id, { expenseId: expense.id }))),
  });
}

/* --------------------------------------------------------------- Reminders --- */

const notBeforeToday = (iso) => (iso < todayISO() ? todayISO() : iso);

/** Sensible reminder defaults for each kind of source record. */
function reminderDraft(type, r) {
  switch (type) {
    case "events":
      return { title: r.title, date: notBeforeToday(addDaysISO(r.date, -1)), time: "19:00", category: "Family", memberIds: r.memberIds, notes: `${formatDateShort(r.date)}${r.location ? ` · ${r.location}` : ""}` };
    case "appointments":
      return { title: `${r.title}${r.doctor ? ` with ${r.doctor}` : ""}`, date: notBeforeToday(addDaysISO(r.date, -1)), time: "19:00", category: "Health", memberIds: r.memberId ? [r.memberId] : [], notes: [formatDateShort(r.date), r.hospital].filter(Boolean).join(" · ") };
    case "dates":
      return { title: `Get ready for ${r.title}`, date: notBeforeToday(addDaysISO(r.next ?? r.date, -3)), time: "", category: "Family", memberIds: r.memberIds ?? [] };
    case "members":
      return { title: `Get ready for ${r.name.split(" ")[0]}'s birthday`, date: notBeforeToday(addDaysISO(r.next, -3)), time: "", category: "Family", memberIds: [] };
    case "documents":
      return { title: `Renew ${r.title}`, date: notBeforeToday(addDaysISO(r.expiryDate || todayISO(), -30)), time: "", category: "Home", memberIds: r.memberId ? [r.memberId] : [], notes: r.expiryDate ? `Expires ${formatDateShort(r.expiryDate)}` : "" };
    default:
      return null;
  }
}

/**
 * "Remind me" for any record. If an open reminder already exists for it,
 * offer that one instead of making a duplicate.
 * @param {string} type   source collection (or "members" for a birthday)
 * @param {object} record source record; dates may carry `next` (next occurrence)
 */
export function remindAbout(type, record) {
  const existing = activeRemindersFor(store.getState(), type, record.id)[0];
  if (existing) {
    toast.info(`There's already a reminder for this: “${existing.title}”, ${formatDateShort(existing.date)}.`, { action: { label: "View it", onClick: () => navigate("reminders", { focus: existing.id }) } });
    return;
  }
  const draft = reminderDraft(type, record);
  if (draft) openReminderForm(null, { ...draft, linkType: type, linkId: record.id });
}

/** Small "From …" link shown on linked records. */
export function linkNote(state, type, id, verb = "From") {
  const link = resolveLink(state, type, id);
  if (!link) return "";
  return html`<a class="link-note" href="${href(link.route, link.params)}">${ic(link.icon, "icon--sm")}${verb} ${link.title}</a>`;
}
