const formatDate = (value, options) => {
  if (!value) {
    throw new Error("Cannot format a missing date.");
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Cannot format invalid date ${String(value)}.`);
  }
  const calendarDate =
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
  return new Intl.DateTimeFormat("en-US", {
    ...options,
    ...(calendarDate ? { timeZone: "UTC" } : {}),
  }).format(date);
};

export const formatShortDate = (value) =>
  formatDate(value, { month: "short", day: "numeric", year: "numeric" });

export const formatLongDate = (value) =>
  formatDate(value, { month: "long", day: "numeric", year: "numeric" });

// An incident date is shown as its UTC calendar day (owner, 2026-12-22):
// intake stores a date-only incident as UTC midnight.
export const formatIncidentDate = (value) =>
  formatDate(value, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

// A stored month is `YYYY-MM`; it is shown as month and year
// (owner, 2026-12-28: "January 2020 everywhere").
export const formatMonth = (value) => {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    throw new Error(`Cannot format invalid month ${String(value)}.`);
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}-01T00:00:00Z`));
};

export const formatCount = (value) => value.toLocaleString("en-US");
