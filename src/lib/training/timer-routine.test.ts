import test from "node:test";
import assert from "node:assert/strict";
import { compileTimeline, type TimerGroup, type TimerStep } from "./simple-timer.ts";
import { editStation, selectCircuitRounds, stationInRound } from "./timer-routine.ts";

const step = (id: string, name = id, kind: TimerStep["kind"] = "work"): TimerStep =>
  ({ type: "step", id, name, kind, durationMs: 1000 });
const circuit = (): TimerGroup => ({ type: "group", id: "c", role: "circuit", repeats: 5,
  children: [step("a"), step("b"), step("rest", "Rest", "rest")], finalRestId: "rest" });

test("a round patch survives an all-round edit of another station", () => {
  const original = circuit();
  const first = editStation(original, "a", step("a", "A2"), 2, "round");
  const edited = editStation(first, "b", step("b", "B all"), 1, "all");
  assert.equal(stationInRound(edited, "a", 2)?.type, "step");
  assert.deepEqual(stationInRound(edited, "a", 2), step("a", "A2"));
  assert.deepEqual(stationInRound(edited, "b", 2), step("b", "B all"));
  assert.deepEqual(stationInRound(edited, "a", 1), step("a"));
  assert.deepEqual(stationInRound(original, "b", 2), step("b"));
});
test("remaining edits and all edits only affect the selected station", () => {
  const first = editStation(circuit(), "a", null, 2, "remaining");
  assert.equal(stationInRound(first, "a", 1)?.id, "a");
  assert.equal(stationInRound(first, "a", 5), null);
  const all = editStation(first, "a", step("a", "New"), 1, "all");
  assert.deepEqual(all.patches, {});
  assert.equal(stationInRound(all, "a", 5)?.id, "a");
});
test("selecting fewer rounds and restoring the original preserves template and patches", () => {
  const original = editStation(circuit(), "a", step("a", "A5"), 5, "round");
  const short = selectCircuitRounds(original, 2);
  assert.equal(short.repeats, 2);
  assert.deepEqual(short.patches, {});
  assert.equal(original.repeats, 5);
  const restored = selectCircuitRounds(original, 5);
  assert.deepEqual(stationInRound(restored, "a", 5), step("a", "A5"));
  assert.equal(compileTimeline([short]).at(-1)?.endMs, 5000);
  assert.equal(compileTimeline([restored]).at(-1)?.endMs, 14000);
});
test("final rest uses only finalRestId and invalid patches are rejected", () => {
  const c = circuit();
  assert.equal(compileTimeline([c]).filter(x => x.step.kind === "rest").length, 4);
  assert.throws(() => editStation(c, "rest", null, 1, "round"));
  assert.throws(() => compileTimeline([{ ...c, patches: { 2: { missing: null } } }]));
  assert.throws(() => compileTimeline([{ ...c, patches: { 6: { a: null } } }]));
  assert.throws(() => compileTimeline([{ ...c, patches: { 2: { a: step("b") } } }]));
  assert.throws(() => compileTimeline([{ ...c, finalRestId: "a" }]));
});
