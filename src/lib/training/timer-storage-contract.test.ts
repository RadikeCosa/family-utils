import test from "node:test";
import assert from "node:assert/strict";
import { compileTimeline, createTimer, simpleSequence, startTimer, pauseTimer, timerSnapshot } from "./simple-timer.ts";
import { applyAdjustment } from "./timer-adjustments.ts";
import { parseRoutineNodes, parseCheckpoint, recoverCheckpoint, routineName, storageId } from "./timer-storage-contract.ts";

const clock = (wall: number) => ({ wall, monotonic: wall, visible: true });
const id = "11111111-1111-4111-8111-111111111111";
function checkpoint() {
  const nodes = simpleSequence({ workSeconds: 30, restSeconds: 10, preparationSeconds: 0, rounds: 3 });
  const run = createTimer(compileTimeline(nodes), nodes);
  startTimer(run, clock(0)); pauseTimer(run, clock(10000));
  return { schemaVersion: 1 as const, sessionId: id, source: null, run, uncertain: true };
}
test("routine tree and checkpoint round trip without accruing absence", () => {
  const value = checkpoint();
  assert.deepEqual(parseRoutineNodes(value.run.nodes), value.run.nodes);
  const restored = recoverCheckpoint(parseCheckpoint(JSON.parse(JSON.stringify(value))));
  assert.equal(restored.status, "paused"); assert.equal(restored.lastSample, null);
  assert.equal(timerSnapshot(restored).remainingMs, 20000);
});
test("adjustments survive recovery", () => {
  const value = checkpoint();
  applyAdjustment(value.run, { type: "skip" }, clock(10000));
  applyAdjustment(value.run, { type: "extendRest", addedMs: 15000 }, clock(10000));
  const restored = recoverCheckpoint(JSON.parse(JSON.stringify(value)));
  assert.equal(timerSnapshot(restored).remainingMs, 25000);
});
test("reject malformed trees, oversized data and invalid identities", () => {
  assert.throws(() => storageId("not-an-id"));
  assert.equal(routineName("  Rutina   A "), "Rutina A");
  assert.throws(() => parseRoutineNodes([{ type: "step", id: "a", name: "A", kind: "work", durationMs: -1 }]));
  assert.throws(() => parseRoutineNodes([{ type: "step", id: "a", name: "A", kind: "work", durationMs: 1, extra: true }]));
  const value = checkpoint();
  assert.throws(() => parseCheckpoint({ ...value, sessionId: "bad" }));
  assert.throws(() => parseCheckpoint({ ...value, extra: "x".repeat(3 * 1024 * 1024) }));
  assert.throws(() => parseCheckpoint({ ...value, run: { ...value.run, elapsedMs: -1 } }));
});

test("all reference routines can be saved without changing their structure", async () => {
  const { thursdayRoutine, strengthARoutine, bikeOnlyRoutine, shortRoutine } = await import("./timer-reference.ts");
  for (const root of [thursdayRoutine(), strengthARoutine(), bikeOnlyRoutine(), shortRoutine()])
    assert.deepEqual(parseRoutineNodes([root]), [root]);
});
test("malformed event payloads cannot be restored", () => {
  const value = checkpoint();
  assert.throws(() => parseCheckpoint({ ...value, run: { ...value.run, log: [{ type: "phaseChanged", timestamp: 0, from: null, to: {} }] } }));
  assert.throws(() => parseCheckpoint({ ...value, run: { ...value.run, log: [{ type: "stepSkipped", timestamp: 0 }] } }));
});
