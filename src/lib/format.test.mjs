import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatIncidentDate,
  formatLongDate,
  formatMonth,
  formatShortDate,
} from "./format.js";

test("formats a stored date", () => {
  assert.equal(formatShortDate("2024-03-05T12:00:00Z"), "Mar 5, 2024");
  assert.equal(formatLongDate("2024-03-05T12:00:00Z"), "March 5, 2024");
});

test("keeps the calendar day of a date-only value west of UTC", () => {
  const previousTimeZone = process.env.TZ;
  process.env.TZ = "America/Chicago";
  try {
    assert.equal(formatShortDate("2026-07-30"), "Jul 30, 2026");
    assert.equal(formatLongDate("2026-07-30"), "July 30, 2026");
  } finally {
    process.env.TZ = previousTimeZone;
  }
});

test("formats an incident date in UTC west of UTC", () => {
  const previousTimeZone = process.env.TZ;
  process.env.TZ = "America/Los_Angeles";
  try {
    assert.equal(formatIncidentDate("2026-07-30T00:00:00Z"), "Jul 30, 2026");
    // 03:00Z is the previous evening in Los Angeles; the UTC day is kept.
    assert.equal(formatIncidentDate("2026-07-31T03:00:00Z"), "Jul 31, 2026");
  } finally {
    process.env.TZ = previousTimeZone;
  }
});

for (const value of [null, undefined, ""]) {
  test(`fails loudly on a missing date (${String(value)})`, () => {
    assert.throws(() => formatShortDate(value), /missing date/);
    assert.throws(() => formatLongDate(value), /missing date/);
    assert.throws(() => formatIncidentDate(value), /missing date/);
  });
}

test("fails loudly on an invalid date", () => {
  assert.throws(() => formatShortDate("not a date"), /invalid date/);
});

for (const timeZone of [undefined, "America/Chicago", "Asia/Tokyo"]) {
  test(`formats a stored month as month and year (TZ ${String(timeZone)})`, () => {
    const previousTimeZone = process.env.TZ;
    if (timeZone !== undefined) process.env.TZ = timeZone;
    try {
      assert.equal(formatMonth("2020-01"), "January 2020");
      assert.equal(formatMonth("2026-12"), "December 2026");
    } finally {
      if (previousTimeZone === undefined) delete process.env.TZ;
      else process.env.TZ = previousTimeZone;
    }
  });
}

for (const value of ["2020-13", "2020", undefined]) {
  test(`fails loudly on an invalid month (${value})`, () => {
    assert.throws(
      () => formatMonth(value),
      new Error(`Cannot format invalid month ${value}.`),
    );
  });
}
