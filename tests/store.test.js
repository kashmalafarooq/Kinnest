import "./setup.js";
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import * as store from "../js/core/store.js";
import { createDemoData } from "../js/core/seed.js";

const KEY = store.STORAGE_KEY;
const saved = () => JSON.parse(localStorage.getItem(KEY));
const collect = () => { const events = []; const off = store.subscribe((e) => events.push(e)); return { events, off }; };

describe("first load", () => {
  it("starts with the demo family when nothing is saved, and saves it", () => {
    const info = store.init();
    assert.equal(info.source, "demo");
    assert.ok(store.getState().meta.demo);
    assert.ok(store.all("members").length > 0);
    assert.equal(saved().members.length, store.all("members").length);
  });
});

describe("demo data", () => {
  it("passes validation unchanged (no field is reset on load)", () => {
    const raw = createDemoData();
    store.importData({ app: "Kinnest", ...raw });
    for (const c of store.COLLECTIONS) {
      if (c === "activity") continue;
      raw[c].forEach((rec, i) => {
        const got = store.all(c)[i];
        for (const [k, v] of Object.entries(rec)) {
          if (["id", "createdAt", "updatedAt"].includes(k)) continue;
          assert.deepEqual(got[k], v, `${c}[${i}].${k}`);
        }
      });
    }
  });
});

describe("records", () => {
  before(() => store.loadDemoData());

  it("adds with defaults and a fresh id, and saves", () => {
    const g = store.add("groceries", { name: "Milk", id: "should-be-ignored" });
    assert.notEqual(g.id, "should-be-ignored");
    assert.equal(g.quantity, 1);
    assert.equal(g.purchased, false);
    assert.equal(saved().groceries[0].id, g.id);
  });

  it("updates without changing id or createdAt", () => {
    const g = store.add("groceries", { name: "Eggs" });
    const u = store.update("groceries", g.id, { name: "Brown eggs", id: "x", createdAt: 1 });
    assert.equal(u.id, g.id);
    assert.equal(u.createdAt, g.createdAt);
    assert.equal(u.name, "Brown eggs");
    assert.equal(store.update("groceries", "missing", { name: "x" }), null);
  });

  it("removes and restores (undo) with the same id", () => {
    const g = store.add("groceries", { name: "Bread" });
    const removed = store.remove("groceries", g.id);
    assert.equal(store.find("groceries", g.id), null);
    store.restore("groceries", removed);
    assert.equal(store.find("groceries", g.id).name, "Bread");
    assert.equal(store.restore("groceries", removed), null, "restoring twice does not duplicate");
    assert.equal(store.remove("groceries", "missing"), null);
  });

  it("rejects unknown collections", () => {
    assert.throws(() => store.add("pets", { name: "Rex" }), /Unknown collection/);
  });

  it("saves once and notifies once for a batch", () => {
    const { events, off } = collect();
    let writes = 0;
    const setItem = localStorage.setItem.bind(localStorage);
    localStorage.setItem = (k, v) => { writes++; setItem(k, v); };
    store.batch(() => {
      store.add("groceries", { name: "A" });
      store.add("groceries", { name: "B" });
    });
    localStorage.setItem = setItem;
    off();
    assert.equal(writes, 1);
    assert.equal(events.length, 1);
    assert.equal(events[0].type, "batch");
    assert.ok(store.touches(events[0], "groceries"));
    assert.ok(!store.touches(events[0], "expenses"));
  });

  it("keeps the activity feed to a fixed size", () => {
    for (let i = 0; i < 120; i++) store.recordActivity(`Entry ${i}`);
    assert.equal(store.all("activity").length, 80);
    assert.equal(store.all("activity")[0].message, "Entry 119");
  });
});

describe("validation of saved or imported data", () => {
  const load = (payload) => { store.importData({ app: "Kinnest", ...payload }); return store.getState(); };

  it("drops broken and duplicate records", () => {
    const s = load({ groceries: [null, "text", 42, { id: "g1", name: "Rice" }, { id: "g1", name: "Duplicate" }, { name: "No id" }] });
    assert.equal(s.groceries.length, 2);
    assert.equal(s.groceries[0].name, "Rice");
    assert.ok(s.groceries[1].id, "a record without an id gets one");
  });

  it("coerces types and blocks negative amounts", () => {
    const s = load({ groceries: [{ name: 12, quantity: "3", price: "abc", purchased: "yes" }], expenses: [{ title: "Bill", amount: -500, date: "2026-12-01" }] });
    const [g] = s.groceries;
    assert.equal(g.name, "12");
    assert.equal(g.quantity, 3);
    assert.equal(g.price, 0);
    assert.equal(g.purchased, true);
    assert.equal(s.expenses[0].amount, 0);
  });

  it("clears impossible dates and times instead of crashing on them", () => {
    const s = load({
      events: [{ title: "E", date: "2026-02-31", startTime: "25:00" }],
      reminders: [{ title: "R", date: "next week", time: "08:00 PM" }],
      members: [{ name: "M", birthday: "31/12/1990" }],
    });
    assert.equal(s.events[0].date, "");
    assert.equal(s.events[0].startTime, "");
    assert.equal(s.reminders[0].date, "");
    assert.equal(s.reminders[0].time, "");
    assert.equal(s.members[0].birthday, "");
  });

  it("files an undated expense under the day it was recorded, so it still counts", () => {
    const s = load({ expenses: [{ title: "No date", amount: 10, createdAt: new Date(2026, 4, 9, 15).getTime() }] });
    assert.equal(s.expenses[0].date, "2026-05-09");
  });

  it("resets unknown options to their defaults", () => {
    const s = load({
      tasks: [{ title: "T", priority: "urgent", repeat: "hourly", type: "errand", repeatDay: 99 }],
      appointments: [{ title: "A", status: "maybe" }],
      members: [{ name: "M", color: "purple" }],
      reminders: [{ title: "R", linkType: "pets", linkId: "p1" }],
    });
    assert.equal(s.tasks[0].priority, "medium");
    assert.equal(s.tasks[0].repeat, "none");
    assert.equal(s.tasks[0].type, "chore");
    assert.equal(s.tasks[0].repeatDay, 0);
    assert.equal(s.appointments[0].status, "upcoming");
    assert.equal(s.members[0].color, "terracotta");
    assert.equal(s.reminders[0].linkType, "");
    assert.equal(s.reminders[0].linkId, "");
  });

  it("cleans member lists", () => {
    const s = load({ tasks: [{ title: "T", memberIds: ["a", "a", null, "", 5, "b"] }] });
    assert.deepEqual(s.tasks[0].memberIds, ["a", "b"]);
  });

  it("repairs settings", () => {
    const s = load({ settings: { currency: "XYZ", dateFormat: "weird", timeFormat: "36h", theme: "neon", monthlyBudget: -5, weekStartsOn: 3, familyName: "  ", calendarLayers: ["events", "pets"], notifications: "off" } });
    assert.equal(s.settings.currency, "PKR");
    assert.equal(s.settings.dateFormat, "DD MMM YYYY");
    assert.equal(s.settings.timeFormat, "12h");
    assert.equal(s.settings.theme, "light");
    assert.equal(s.settings.monthlyBudget, 0);
    assert.equal(s.settings.weekStartsOn, 1);
    assert.equal(s.settings.familyName, "The Rahman Family");
    assert.deepEqual(s.settings.calendarLayers, ["events"]);
    assert.equal(s.settings.notifications.reminders, true);
  });

  it("fills in fields added in later versions", () => {
    const s = load({ groceries: [{ name: "Old item" }], settings: {} });
    assert.equal(s.groceries[0].linkType, "");
    assert.equal(s.groceries[0].expenseId, "");
    assert.deepEqual(s.settings.calendarLayers, ["events", "appointments", "dates", "tasks", "reminders"]);
  });
});

describe("backups", () => {
  it("explains why a file can't be imported", () => {
    assert.throws(() => store.validateBackup(null), /not a Kinnest backup/);
    assert.throws(() => store.validateBackup([]), /not a Kinnest backup/);
    assert.throws(() => store.validateBackup({ hello: "world" }), /does not contain Kinnest data/);
    assert.throws(() => store.validateBackup({ app: "Kinnest", version: 99 }), /newer version/);
  });

  it("counts records before importing", () => {
    const counts = store.validateBackup({ app: "Kinnest", groceries: [{}, {}], tasks: "nope" });
    assert.equal(counts.groceries, 2);
    assert.equal(counts.tasks, 0);
  });

  it("round-trips an export", () => {
    store.loadDemoData();
    const before = store.getState();
    const exported = JSON.parse(JSON.stringify(store.exportData()));
    store.clearAllRecords();
    assert.equal(store.all("members").length, 0);
    store.importData(exported);
    for (const c of store.COLLECTIONS) assert.equal(store.all(c).length, before[c].length, c);
    assert.equal(store.getState().meta.demo, false);
  });

  it("clearing records keeps preferences", () => {
    store.updateSettings({ currency: "USD", monthlyBudget: 900 });
    store.clearAllRecords();
    assert.equal(store.getSettings().currency, "USD");
    assert.equal(store.getSettings().monthlyBudget, 900);
    store.updateSettings({ currency: "PKR", monthlyBudget: 120000 });
  });
});

describe("removing a family member", () => {
  it("detaches them everywhere in one change", () => {
    store.loadDemoData();
    const m = store.add("members", { name: "Temp" });
    const t = store.add("tasks", { title: "T", memberIds: [m.id, "other"] });
    const e = store.add("expenses", { title: "E", amount: 1, date: "2026-12-01", memberId: m.id });
    const g = store.add("groceries", { name: "G", addedBy: m.id });
    const u = store.add("updates", { title: "U", authorId: m.id });
    store.updateSettings({ profile: { memberId: m.id } });
    const { events, off } = collect();
    store.removeMember(m.id);
    off();
    assert.equal(events.length, 1, "one notification for the whole removal");
    assert.equal(store.find("members", m.id), null);
    assert.deepEqual(store.find("tasks", t.id).memberIds, ["other"]);
    assert.equal(store.find("expenses", e.id).memberId, "");
    assert.equal(store.find("groceries", g.id).addedBy, "");
    assert.equal(store.find("updates", u.id).authorId, "");
    assert.equal(store.getSettings().profile.memberId, "");
    assert.equal(store.removeMember("missing"), null);
  });
});

describe("storage problems", () => {
  it("recovers from unreadable saved data and keeps one copy of it", () => {
    for (let i = 0; i < 3; i++) {
      localStorage.setItem(KEY, `{"members": [ broken ${i}`);
      const info = store.init();
      assert.equal(info.source, "recovered");
      assert.ok(store.all("members").length > 0, "the demo family is loaded instead");
    }
    const copies = [...Array(localStorage.length)].map((_, i) => localStorage.key(i)).filter((k) => k.includes(".corrupt."));
    assert.equal(copies.length, 1, "older copies are replaced, not piled up");
    assert.match(store.recoveredCopy(), /broken 2/);
  });

  it("moves data saved by the old HomeHub prototype into Kinnest", () => {
    localStorage.clear();
    localStorage.setItem("homehub_data", JSON.stringify({
      familyName: "The Khans",
      groceries: [{ name: "Milk", quantity: "2 packs", price: "180", purchased: true }],
      calendar: [{ title: "Dinner", date: "2026-12-20", time: "08:00 PM" }],
      members: [{ name: "Ayesha", phone: "Not added" }],
    }));
    const info = store.init();
    assert.equal(info.source, "migrated");
    assert.equal(store.getSettings().familyName, "The Khans");
    const [g] = store.all("groceries");
    assert.deepEqual([g.quantity, g.unit, g.price, g.purchased], [2, "packs", 180, true]);
    assert.equal(store.all("events")[0].startTime, "20:00");
    assert.equal(store.all("members")[0].phone, "");
  });

  it("reports a full browser store instead of failing silently", () => {
    const { events, off } = collect();
    localStorage.quota = 10;
    store.add("groceries", { name: "Too much" });
    localStorage.quota = Infinity;
    off();
    const error = events.find((e) => e.type === "error");
    assert.ok(error, "an error event is emitted");
    assert.match(error.message, /storage is full/);
  });
});
