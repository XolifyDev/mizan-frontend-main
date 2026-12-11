import assert from "node:assert/strict";
import test from "node:test";
import { isContentScheduled } from "./content-schedule";

const timezone = "America/New_York";
const timings = [
  { day: "2026-12-11", prayers: null, iqamah: { jumuahI: "1:30 PM", jumuahII: "2:45 PM" } },
  { day: "2026-12-12", prayers: null, iqamah: { jumuahI: "1:30 PM" } },
];
const content = {
  timeType: "Salah Jumuah 1",
  dayType: "Friday",
  startDate: new Date("2026-12-10"),
  endDate: new Date("2026-12-11"),
  startTime: "0",
  endTime: "80",
  duration: 10,
};
const shows = (at: string, overrides = {}) =>
  isContentScheduled({ ...content, ...overrides }, new Date(at), timezone, timings);

test("first Jumuah starts at 1:30 PM and ends exactly 80 minutes later", () => {
  assert.equal(shows("2026-12-11T18:29:59Z"), false);
  assert.equal(shows("2026-12-11T18:30:00Z"), true);
  assert.equal(shows("2026-12-11T19:49:59Z"), true);
  assert.equal(shows("2026-12-11T19:50:00Z"), false);
});

test("second Jumuah uses its own start and end offsets", () => {
  const second = { timeType: "Salah Jumuah 2", startTime: "10", endTime: "80" };
  assert.equal(shows("2026-12-11T18:30:00Z", second), false);
  assert.equal(shows("2026-12-11T19:54:59Z", second), false);
  assert.equal(shows("2026-12-11T19:55:00Z", second), true);
  assert.equal(shows("2026-12-11T21:05:00Z", second), false);
});

test("Jumuah requires a Friday slot inside the date range", () => {
  assert.equal(shows("2026-12-12T18:30:00Z", { dayType: "Daily", endDate: null }), false);
  assert.equal(shows("2026-12-11T18:30:00Z", { endDate: "2026-12-10" }), false);
  assert.equal(shows("2026-12-11T18:30:00Z", { timeType: "Salah Jumuah 3" }), false);
});

test("an eligible Friday slot can finish after midnight on the last scheduled date", () => {
  const late = [{ day: "2026-12-11", prayers: null, iqamah: { jumuahI: "11:30 PM" } }];
  assert.equal(isContentScheduled(content, new Date("2026-12-12T05:10:00Z"), timezone, late), true);
  assert.equal(isContentScheduled(content, new Date("2026-12-12T05:50:00Z"), timezone, late), false);
});
