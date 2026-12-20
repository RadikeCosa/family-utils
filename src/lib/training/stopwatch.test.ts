import test from "node:test";
import assert from "node:assert/strict";
import { elapsedTime, emptyStopwatch, formatStopwatch, lapExtremes, MAX_LAPS, MAX_STOPWATCH_MS, stopwatchAction } from "./stopwatch.ts";
import { parseStopwatch, stopwatchKey, wakePreferenceKey, readStopwatch, writeStopwatch } from "./stopwatch-storage.ts";

test("clock controls, laps, pause and reload", () => {
  let state = stopwatchAction(emptyStopwatch(), "start", 1000);
  assert.equal(elapsedTime(state, 2500), 1500);
  state = stopwatchAction(state, "lap", 2500);
  state = stopwatchAction(state, "pause", 3500);
  assert.equal(elapsedTime(state, 9000), 2500);
  assert.deepEqual(stopwatchAction(state, "lap", 9000), state);
  state = parseStopwatch(JSON.stringify(state));
  state = stopwatchAction(state, "start", 10000);
  state = stopwatchAction(state, "lap", 11000);
  assert.deepEqual(state.laps, [{ partialMs: 1500, totalMs: 1500 }, { partialMs: 2000, totalMs: 3500 }]);
  assert.equal(elapsedTime(parseStopwatch(JSON.stringify(state)), 12000), 4500);
  assert.deepEqual(stopwatchAction(state, "reset", 12000), emptyStopwatch());
  assert.equal(elapsedTime(state, 9000), 3500);
});

test("format, bounds and chronological ties", () => {
  assert.equal(formatStopwatch(3599990), "59:59.99");
  assert.equal(formatStopwatch(3600000), "1:00:00.00");
  assert.equal(formatStopwatch(MAX_STOPWATCH_MS + 1000), "99:59:59.99");
  assert.equal(formatStopwatch(-1), "00:00.00");
  assert.equal(lapExtremes([{ partialMs: 1, totalMs: 1 }]), null);
  assert.deepEqual(lapExtremes([{ partialMs: 2, totalMs: 2 }, { partialMs: 2, totalMs: 4 }]), { best: 0, worst: 0 });
  let state = stopwatchAction(emptyStopwatch(), "start", 0);
  for (let i = 1; i <= MAX_LAPS; i++) state = stopwatchAction(state, "lap", i);
  assert.equal(stopwatchAction(state, "lap", 1001).laps.length, MAX_LAPS);
  assert.equal(elapsedTime(state, MAX_STOPWATCH_MS * 2), MAX_STOPWATCH_MS);
});

test("reject malformed and inconsistent storage and isolate profiles", () => {
  for (const raw of ["{", "null", '{"version":2}', JSON.stringify({ ...emptyStopwatch(), status: "running" }),
    JSON.stringify({ ...emptyStopwatch(), laps: [{ partialMs: 1, totalMs: 2 }] })]) {
    assert.deepEqual(parseStopwatch(raw), emptyStopwatch());
  }
  assert.notEqual(stopwatchKey("a"), stopwatchKey("b"));
  assert.notEqual(wakePreferenceKey("a"), stopwatchKey("a"));
  const broken = { getItem() { throw Error(); }, setItem() { throw Error(); } } as unknown as Storage;
  assert.deepEqual(readStopwatch(broken, "a"), emptyStopwatch());
  assert.equal(writeStopwatch(broken, "a", emptyStopwatch()), false);
});
