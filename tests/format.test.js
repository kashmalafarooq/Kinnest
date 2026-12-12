import "./setup.js";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseISODate, isISODate, isTime, toISODate, addDaysISO, daysUntil, todayISO, nextOccurrence,
  yearsAt, formatTime, formatDate, relativeDay, relativePhrase, timeAgo, formatMonthKey,
  nextRepeatDate, nextRepeatFrom, dayOfMonth, money, configureFormat, toTimestamp,
} from "../js/core/format.js";

describe("dates", () => {
  it("parses real dates and rejects impossible ones", () => {
    assert.equal(toISODate(parseISODate("2026-12-31")), "2026-12-31");
    assert.equal(toISODate(parseISODate("2028-02-29")), "2028-02-29"); // leap year
    assert.equal(parseISODate("2026-02-29"), null);
    assert.equal(parseISODate("2026-02-31"), null); // would roll over to 3 March
    assert.equal(parseISODate("2026-13-01"), null);
    assert.equal(parseISODate("tomorrow"), null);
    assert.equal(parseISODate(""), null);
    assert.equal(parseISODate(null), null);
  });

  it("validates ISO dates and 24-hour times", () => {
    assert.ok(isISODate("2026-01-05"));
    assert.ok(!isISODate("2026-1-5"));
    assert.ok(!isISODate("05/01/2026"));
    assert.ok(isTime("00:00") && isTime("23:59") && isTime("09:30"));
    assert.ok(!isTime("24:00") && !isTime("9:30") && !isTime("08:00 PM") && !isTime(""));
  });

  it("adds days across month and year ends", () => {
    assert.equal(addDaysISO("2026-12-31", 1), "2027-01-01");
    assert.equal(addDaysISO("2026-03-01", -1), "2026-02-28");
    assert.equal(addDaysISO("2026-03-28", 7), "2026-04-04"); // crosses a DST change in many zones
    assert.equal(addDaysISO("", 3), "");
    assert.equal(addDaysISO("not a date", 3), "");
  });

  it("counts days from today", () => {
    assert.equal(daysUntil(todayISO()), 0);
    assert.equal(daysUntil(addDaysISO(todayISO(), 10)), 10);
    assert.equal(daysUntil(addDaysISO(todayISO(), -3)), -3);
    assert.equal(daysUntil(""), null);
  });

  it("finds the next yearly occurrence, today included", () => {
    const today = todayISO();
    const lastYear = `${Number(today.slice(0, 4)) - 30}${today.slice(4)}`;
    assert.equal(nextOccurrence(lastYear), today);
    const yesterday = addDaysISO(today, -1);
    const next = nextOccurrence(`1990${yesterday.slice(4)}`);
    assert.ok(next > today, "a date that passed this year moves to next year");
    assert.equal(nextOccurrence("bad"), null);
    const future = addDaysISO(today, 900);
    assert.equal(nextOccurrence(future), future, "a date that hasn't happened yet is its own next occurrence");
  });

  it("keeps 29 February birthdays on 28 February in other years", () => {
    const next = nextOccurrence("2000-02-29");
    const y = Number(next.slice(0, 4));
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    assert.equal(next.slice(5), leap ? "02-29" : "02-28");
  });

  it("works out ages", () => {
    assert.equal(yearsAt("2012-12-16", "2026-12-16"), 14);
    assert.equal(yearsAt("", "2026-12-16"), null);
  });
});

describe("repeating items", () => {
  it("repeats daily and weekly", () => {
    assert.equal(nextRepeatDate("2026-12-31", "daily"), "2027-01-01");
    assert.equal(nextRepeatDate("2026-12-28", "weekly"), "2027-01-04");
  });

  it("keeps the chosen day for monthly repeats instead of drifting", () => {
    let d = "2027-01-31";
    const seen = [];
    for (let i = 0; i < 4; i++) { d = nextRepeatDate(d, "monthly", 31); seen.push(d); }
    assert.deepEqual(seen, ["2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
  });

  it("falls back to the date's own day without an anchor", () => {
    assert.equal(nextRepeatDate("2026-01-15", "monthly"), "2026-02-15");
    assert.equal(nextRepeatDate("2026-12-15", "monthly"), "2027-01-15");
  });

  it("never returns a date in the past, and never loops on bad input", () => {
    const old = addDaysISO(todayISO(), -400);
    assert.ok(nextRepeatFrom(old, "daily") >= todayISO());
    assert.ok(nextRepeatFrom(old, "monthly", dayOfMonth(old)) >= todayISO());
    assert.equal(nextRepeatFrom("", "daily"), "");
    assert.equal(nextRepeatFrom("2026-01-01", "none"), "");
    assert.equal(nextRepeatFrom("2026-01-01", "yearly"), "");
  });
});

describe("formatting", () => {
  it("formats times in 12- and 24-hour styles", () => {
    configureFormat({ timeFormat: "12h" });
    assert.equal(formatTime("00:30"), "12:30 AM");
    assert.equal(formatTime("12:00"), "12:00 PM");
    assert.equal(formatTime("18:05"), "6:05 PM");
    assert.equal(formatTime(""), "");
    configureFormat({ timeFormat: "24h" });
    assert.equal(formatTime("9:05"), "09:05");
    configureFormat({ timeFormat: "12h" });
  });

  it("formats dates in every supported style", () => {
    const cases = { "DD MMM YYYY": "5 Jan 2027", "MMM DD, YYYY": "Jan 5, 2027", "DD/MM/YYYY": "05/01/2027", "MM/DD/YYYY": "01/05/2027", "YYYY-MM-DD": "2027-01-05" };
    for (const [format, expected] of Object.entries(cases)) {
      configureFormat({ dateFormat: format });
      assert.equal(formatDate("2027-01-05"), expected, format);
    }
    configureFormat({ dateFormat: "DD MMM YYYY" });
    assert.equal(formatDate("garbage"), "");
  });

  it("describes nearby days in words", () => {
    const t = todayISO();
    assert.equal(relativeDay(t), "Today");
    assert.equal(relativeDay(addDaysISO(t, 1)), "Tomorrow");
    assert.equal(relativeDay(addDaysISO(t, -1)), "Yesterday");
    assert.equal(relativeDay(addDaysISO(t, 4)), "In 4 days");
    assert.equal(relativeDay(addDaysISO(t, -4)), "4 days ago");
    assert.equal(relativePhrase(addDaysISO(t, 4)), "in 4 days");
    assert.match(relativePhrase(addDaysISO(t, 30)), /^on \w{3}, /);
  });

  it("describes how long ago something happened", () => {
    const now = Date.now();
    assert.equal(timeAgo(now - 10_000), "just now");
    assert.equal(timeAgo(now - 5 * 60_000), "5 min ago");
    assert.equal(timeAgo(now - 60 * 60_000), "1 hour ago");
    assert.equal(timeAgo(now - 2 * 86_400_000), "2 days ago");
    assert.equal(timeAgo("nonsense"), "");
  });

  it("names months and survives bad month keys", () => {
    assert.equal(formatMonthKey("2026-12"), "December 2026");
    assert.equal(formatMonthKey("garbage"), "");
    assert.equal(formatMonthKey(undefined), "");
  });

  it("builds timestamps from a date and optional time", () => {
    assert.ok(toTimestamp("2026-12-12", "09:30") > toTimestamp("2026-12-12"));
    assert.ok(Number.isNaN(toTimestamp("")));
  });

  it("formats money and never throws on an unknown currency", () => {
    configureFormat({ currency: "USD" });
    assert.match(money(1234.5), /1,234\.5/);
    assert.match(money("not a number"), /0/);
    configureFormat({ currency: "NOT-A-CURRENCY" });
    assert.doesNotThrow(() => money(10));
    configureFormat({ currency: "PKR" });
  });
});
