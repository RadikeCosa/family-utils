import test from "node:test";
import assert from "node:assert/strict";
import { analyticsRanges, analyticsPeriod, activityMetrics, dayCount } from "./analytics.ts";
test("28 days compare exactly the preceding 28", () => {
  const r = analyticsRanges("4-semanas", "2026-12-13", "2020-01-01");
  assert.deepEqual(r.range, { start: "2026-11-16", end: "2026-12-13" });
  assert.deepEqual(r.previous, { start: "2026-10-19", end: "2026-11-15" });
  assert.equal(dayCount(r.range), 28);
});
test("Monday compares one day; Sunday compares seven", () => {
  assert.deepEqual(analyticsRanges("semana", "2026-12-07", "2020-01-01").previous, { start: "2026-11-30", end: "2026-11-30" });
  assert.deepEqual(analyticsRanges("semana", "2026-12-13", "2020-01-01").previous, { start: "2026-11-30", end: "2026-12-06" });
});
test("first day and shorter previous months including leap February", () => {
  for (const [today, end] of [["2026-03-01", "2026-02-01"], ["2026-03-31", "2026-02-28"], ["2024-03-31", "2024-02-29"], ["2026-05-31", "2026-04-30"], ["2026-02-28", "2026-01-28"], ["2026-01-01", "2025-12-01"]]) {
    assert.equal(analyticsRanges("mes", today, "2020-01-01").previous?.end, end);
  }
});
test("no partial prehistory comparisons; exact first day is allowed", () => {
  for (const first of [null, "2026-11-01", "2026-11-16"]) assert.equal(analyticsRanges("4-semanas", "2026-12-13", first).previous, null);
  assert.ok(analyticsRanges("4-semanas", "2026-12-13", "2026-10-19").previous);
  assert.equal(analyticsRanges("todo", "2026-12-13", "2026-11-01").comparisonOmitted, "all");
});
test("coverage excludes missing duration from averages, preserves seconds", () => {
  assert.deepEqual(activityMetrics({ sessions: 3, active_days: 2, duration_sessions: 2, duration_seconds: "121" }), { sessions: 3, activeDays: 2, durationSessions: 2, durationSeconds: 121, averageSeconds: 60.5 });
  assert.equal(activityMetrics({}).averageSeconds, null);
  assert.equal(analyticsPeriod(null), "4-semanas"); assert.throws(() => analyticsPeriod("invalid"));
});
