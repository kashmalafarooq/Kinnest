import "./setup.js";
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import * as store from "../js/core/store.js";
import { todayISO, addDaysISO, currentMonthKey } from "../js/core/format.js";
import { budgetStats, groceryStats, isLowStock, needsRefill, isOverdue, taskStats, allImportantDates, upcomingEvents, spendByCategory } from "../js/core/selectors.js";
import { agendaItems, agendaByDay } from "../js/core/agenda.js";
import { resolveLink, openGroceriesFor, activeRemindersFor, routeForCollection } from "../js/core/links.js";
import { computeNotifications } from "../js/core/notifications.js";
import { searchAll } from "../js/core/search.js";

const T = todayISO();
const day = (n) => addDaysISO(T, n);
const thisMonth = `${currentMonthKey()}-01`;

/** Load a small, known household (everything else empty). */
function household(extra = {}) {
  store.importData({
    app: "Kinnest",
    members: [
      { id: "ali", name: "Ali Khan", birthday: `2015${day(2).slice(4)}` },
      { id: "sana", name: "Sana Khan", birthday: "" },
    ],
    settings: { monthlyBudget: 1000 },
    ...extra,
  });
  return store.getState();
}

describe("selectors", () => {
  it("measures the budget", () => {
    const at = (amount) => budgetStats(household({ expenses: [{ title: "x", amount, date: thisMonth }] }));
    assert.equal(at(100).level, "ok");
    assert.equal(at(800).level, "warning");
    assert.equal(at(1000).level, "over");
    assert.equal(at(1200).remaining, -200);
    const noBudget = budgetStats(household({ settings: { monthlyBudget: 0 } }));
    assert.equal(noBudget.level, "none");
  });

  it("only counts this month's spending, largest category first", () => {
    const s = household({ expenses: [
      { title: "a", amount: 50, category: "Health", date: thisMonth },
      { title: "b", amount: 70, category: "Groceries", date: thisMonth },
      { title: "c", amount: 999, category: "Health", date: "2001-01-01" },
    ] });
    assert.equal(budgetStats(s).spent, 120);
    assert.deepEqual(spendByCategory(s).map((x) => x.category), ["Groceries", "Health"]);
  });

  it("totals the shopping list", () => {
    const s = household({ groceries: [{ name: "a", price: 10, purchased: true }, { name: "b", price: 5 }] });
    const g = groceryStats(s);
    assert.equal(g.pending, 1);
    assert.equal(g.remainingCost, 5);
    assert.equal(g.progress, 0.5);
    assert.equal(groceryStats(household()).progress, 0);
  });

  it("knows when stock is low and medicine needs a refill", () => {
    assert.ok(isLowStock({ quantity: 1, minQuantity: 2 }));
    assert.ok(!isLowStock({ quantity: 0, minQuantity: 0 }), "no minimum set means never low");
    assert.ok(needsRefill({ active: true, stock: 3, refillAt: 5, refillDate: "" }));
    assert.ok(needsRefill({ active: true, stock: 30, refillAt: 5, refillDate: day(2) }));
    assert.ok(!needsRefill({ active: false, stock: 0, refillAt: 5, refillDate: "" }), "stopped medicines are ignored");
  });

  it("knows which tasks are overdue", () => {
    assert.ok(isOverdue({ completed: false, dueDate: day(-1) }));
    assert.ok(!isOverdue({ completed: true, dueDate: day(-1) }));
    assert.ok(!isOverdue({ completed: false, dueDate: "" }));
    const s = household({ tasks: [{ title: "a", dueDate: day(-2) }, { title: "b", dueDate: T }, { title: "c", completed: true }] });
    const st = taskStats(s);
    assert.deepEqual([st.overdue, st.dueToday, st.done], [1, 1, 1]);
  });

  it("derives birthdays from member profiles without copying them", () => {
    const s = household({ dates: [{ id: "d1", title: "Anniversary", type: "anniversary", date: `2010${day(5).slice(4)}` }] });
    const list = allImportantDates(s);
    const ali = list.find((d) => d.id === "birthday_ali");
    assert.equal(ali.title, "Ali's birthday");
    assert.equal(ali.next, day(2));
    assert.equal(ali.daysLeft, 2);
    assert.equal(list[0].id, "birthday_ali", "soonest first");
    assert.equal(list.length, 2, "members without a birthday are skipped");
  });

  it("lists upcoming events in order", () => {
    const s = household({ events: [
      { title: "later", date: day(3), startTime: "09:00" },
      { title: "past", date: day(-1) },
      { title: "today late", date: T, startTime: "20:00" },
      { title: "today early", date: T, startTime: "08:00" },
    ] });
    assert.deepEqual(upcomingEvents(s).map((e) => e.title), ["today early", "today late", "later"]);
  });
});

describe("shared schedule (agenda)", () => {
  let s;
  beforeEach(() => {
    s = household({
      events: [{ id: "e1", title: "Dinner", date: T, startTime: "19:00", memberIds: ["sana"] }],
      appointments: [
        { id: "a1", title: "Dentist", date: T, time: "10:00", memberId: "ali" },
        { id: "a2", title: "Cancelled", date: T, status: "cancelled" },
        { id: "a3", title: "Done", date: T, status: "completed" },
      ],
      tasks: [{ id: "t1", title: "Homework", dueDate: T, memberIds: ["ali"] }, { id: "t2", title: "Finished", dueDate: T, completed: true }],
      reminders: [{ id: "r1", title: "Call", date: T, time: "" }],
    });
  });

  it("merges every module, all-day items first, then by time", () => {
    const items = agendaItems(s, T, T);
    assert.deepEqual(items.map((i) => i.title), ["Homework", "Call", "Dentist", "Dinner"]);
  });

  it("hides cancelled and finished items unless asked", () => {
    assert.ok(!agendaItems(s, T, T).some((i) => ["Cancelled", "Done", "Finished"].includes(i.title)));
    const all = agendaItems(s, T, T, { includeDone: true }).map((i) => i.title);
    assert.ok(all.includes("Done") && all.includes("Finished") && !all.includes("Cancelled"));
  });

  it("filters by person and by layer", () => {
    assert.deepEqual(agendaItems(s, T, T, { memberId: "ali" }).map((i) => i.title), ["Homework", "Dentist"]);
    assert.deepEqual(agendaItems(s, T, T, { layers: ["events"] }).map((i) => i.title), ["Dinner"]);
    assert.equal(agendaItems(s, T, T, { layers: [] }).length, 0);
  });

  it("places yearly dates in ranges that cross New Year", () => {
    const st = household({ members: [{ id: "m", name: "Noor", birthday: "2010-01-02" }] });
    const year = Number(T.slice(0, 4));
    const items = agendaItems(st, `${year}-12-28`, `${year + 1}-01-05`, { layers: ["dates"] });
    assert.equal(items.length, 1);
    assert.equal(items[0].date, `${year + 1}-01-02`);
    assert.deepEqual(items[0].params, { profile: "m" }, "birthdays open the member's profile");
  });

  it("never shows a yearly date before it first happened", () => {
    const st = household({ dates: [{ title: "Wedding", type: "anniversary", date: "2030-06-01" }] });
    const wedding = (from, to) => agendaItems(st, from, to, { layers: ["dates"] }).filter((i) => i.title === "Wedding");
    assert.equal(wedding("2029-01-01", "2029-12-31").length, 0);
    assert.equal(wedding("2031-01-01", "2031-12-31")[0].date, "2031-06-01");
    const listed = allImportantDates(st).find((d) => d.title === "Wedding");
    assert.equal(listed.next, "2030-06-01", "a future date is its own next occurrence");
    assert.equal(listed.turning, 0);
  });

  it("groups by day, including empty days", () => {
    const byDay = agendaByDay(s, T, day(2));
    assert.equal(Object.keys(byDay).length, 3);
    assert.equal(byDay[T].length, 4);
    assert.equal(byDay[day(1)].length, 0);
  });
});

describe("links between modules", () => {
  it("resolves a link to its live record and drops it when the source is gone", () => {
    const s = household({ inventory: [{ id: "i1", name: "Detergent" }] });
    const link = resolveLink(s, "inventory", "i1");
    assert.equal(link.title, "Detergent");
    assert.equal(link.route, "inventory");
    assert.equal(resolveLink(s, "inventory", "gone"), null);
    assert.equal(resolveLink(s, "pets", "i1"), null);
    assert.equal(resolveLink(s, "", ""), null);
  });

  it("finds open shopping items and active reminders for a record", () => {
    const s = household({
      groceries: [{ name: "a", linkType: "inventory", linkId: "i1" }, { name: "b", linkType: "inventory", linkId: "i1", purchased: true }],
      reminders: [{ title: "r", linkType: "documents", linkId: "d1" }, { title: "done", linkType: "documents", linkId: "d1", completed: true }],
    });
    assert.equal(openGroceriesFor(s, "inventory", "i1").length, 1);
    assert.equal(activeRemindersFor(s, "documents", "d1").length, 1);
  });

  it("maps every collection that logs activity to a page", () => {
    for (const c of store.COLLECTIONS.filter((c) => c !== "activity")) assert.ok(routeForCollection(c), c);
    assert.equal(routeForCollection("nothing"), "");
  });
});

describe("notifications", () => {
  it("raises the right alerts and respects preferences and dismissals", () => {
    const s = household({
      tasks: [{ id: "t1", title: "Late", dueDate: day(-1) }],
      inventory: [{ name: "Rice", quantity: 1, minQuantity: 2 }],
      documents: [{ id: "d1", title: "Passport", expiryDate: day(10) }],
      expenses: [{ title: "big", amount: 1500, date: thisMonth }],
    });
    const ids = computeNotifications(s).map((n) => n.id);
    assert.ok(ids.some((id) => id.startsWith("task-overdue-t1")));
    assert.ok(ids.some((id) => id.startsWith("lowstock-")));
    assert.ok(ids.some((id) => id.startsWith("doc-expiry-d1")));
    assert.ok(ids.includes(`budget-over-${currentMonthKey()}`));
    assert.equal(computeNotifications(s)[0].tone, "danger", "most urgent first");

    store.updateSettings({ notifications: { tasks: false }, dismissedNotifications: [`budget-over-${currentMonthKey()}`] });
    const after = computeNotifications(store.getState()).map((n) => n.id);
    assert.ok(!after.some((id) => id.startsWith("task-")));
    assert.ok(!after.some((id) => id.startsWith("budget-")));
  });
});

describe("search", () => {
  it("searches across modules and ignores very short queries", () => {
    const s = household({ groceries: [{ name: "Basmati rice" }], inventory: [{ name: "Rice cooker" }] });
    assert.deepEqual(searchAll(s, "r"), []);
    const groups = searchAll(s, "rice");
    assert.equal(groups.length, 2);
    assert.ok(searchAll(s, "ali").some((g) => g.results.some((r) => r.title.includes("Ali"))));
    assert.deepEqual(searchAll(s, "zzzz"), []);
  });
});
