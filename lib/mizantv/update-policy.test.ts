import assert from "node:assert/strict";
import test from "node:test";
import { canStartUpdate, getReleaseUrgency } from "./update-policy";

const defaults = {
  now: new Date("2026-12-15T05:00:00Z"),
  timezone: "America/New_York",
  installedBuild: 37,
  release: { buildNumber: 38, urgent: true },
};

test("nightly urgent eligibility uses the masjid timezone through DST", () => {
  assert.equal(canStartUpdate(defaults), true);
  assert.equal(canStartUpdate({ ...defaults, now: new Date("2026-07-15T04:00:00Z") }), true);
  assert.equal(canStartUpdate({ ...defaults, now: new Date("2026-07-15T05:00:00Z") }), false);
  assert.equal(canStartUpdate({ ...defaults, lastNightlyCheckDate: "2026-12-15" }), false);
  assert.equal(canStartUpdate({ ...defaults, timezone: "invalid" }), false);
});

test("regular releases require approval of the exact newer build", () => {
  const regular = { ...defaults, release: { buildNumber: 38, urgent: false } };
  assert.equal(canStartUpdate(regular), false);
  assert.equal(canStartUpdate({ ...regular, approvedBuild: 38 }), true);
  assert.equal(canStartUpdate({ ...regular, approvedBuild: 39 }), false);
  assert.equal(canStartUpdate({ ...regular, approvedBuild: 38, installedBuild: 39 }), false);
});

test("urgency requires a single explicit release marker", () => {
  assert.equal(getReleaseUrgency("Android versionCode: 38\r\nMizanTV urgency: urgent"), true);
  assert.equal(getReleaseUrgency("This is urgent"), false);
  assert.equal(getReleaseUrgency("MizanTV urgency: urgent\nMizanTV urgency: normal"), false);
});
