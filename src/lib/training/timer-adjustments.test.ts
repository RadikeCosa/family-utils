import test from "node:test";
import assert from "node:assert/strict";
import { applyAdjustment } from "./timer-adjustments.ts";
import { projectExecution } from "./timer-execution.ts";
import { compileTimeline, createTimer, pauseTimer, resumeTimer, sampleTimer, startTimer, timerSnapshot,
  MAX_TIMER_MS, type TimerGroup, type TimerNode, type TimerStep } from "./simple-timer.ts";

const clock = (wall: number, visible = true) => ({ wall, monotonic: wall, visible });
const step = (id: string, durationMs: number, kind: TimerStep["kind"] = "work"): TimerStep =>
  ({ type: "step", id, name: id, durationMs, kind });
function fixture() {
  const station = (id: string, name: string): TimerGroup => ({
    type: "group", id, name, role: "station", repeats: 1,
    children: [{ ...step("work", 30000), completion: "repetitions", details: { exerciseName: name } }],
  });
  const a = station("a", "A");
  a.alternatives = [{ node: station("a", "Alternativa"), objective: "Movimiento", equipment: [] }];
  const root: TimerGroup = { type: "group", id: "routine", role: "routine", repeats: 1, children: [
    { type: "group", id: "circuit", role: "circuit", repeats: 3, children: [a, step("rest", 10000, "rest")], finalRestId: "rest" },
    { type: "group", id: "cooldown", role: "section", repeats: 1, children: [step("cool", 15000)] },
  ] };
  const run = createTimer(compileTimeline([root]), [root]); startTimer(run, clock(0));
  return run;
}
const current = (run: ReturnType<typeof fixture>) => timerSnapshot(run);
const round = (run: ReturnType<typeof fixture>) => current(run).current?.groups?.find(g => g.role === "circuit")?.round;
test("replace only round two and finish midway through three preserves two completed rounds and partial exit", () => {
  const run = fixture();
  sampleTimer(run, clock(40000));
  applyAdjustment(run, { type: "replace", alternativeId: "a" }, clock(45000));
  assert.equal(current(run).current?.step.details?.exerciseName, "Alternativa");
  sampleTimer(run, clock(80000));
  assert.equal(round(run), 3);
  assert.equal(current(run).current?.step.details?.exerciseName, "A");
  applyAdjustment(run, { type: "finish" }, clock(90000));
  assert.deepEqual(run.log.filter(e => e.type === "roundEnded").map(e => [e.round, e.outcome]),
    [[1, "completed"], [2, "completed"], [3, "partial"]]);
  assert.equal(run.log.filter(e => e.type === "exerciseReplaced").length, 1);
  assert.equal(current(run).status, "finished");
});
test("pause with twenty seconds left and resume one minute later", () => {
  const run = fixture(); pauseTimer(run, clock(10000)); resumeTimer(run, clock(70000));
  assert.equal(current(run).remainingMs, 20000);
  sampleTimer(run, clock(71000)); assert.equal(current(run).remainingMs, 19000);
});
test("adjustments while paused remain paused and do not advance active time", () => {
  const run = fixture(); pauseTimer(run, clock(35000));
  applyAdjustment(run, { type: "extendRest", addedMs: 15000 }, clock(100000));
  assert.equal(current(run).status, "paused"); assert.equal(run.elapsedMs, 35000);
  assert.equal(current(run).remainingMs, 20000);
  resumeTimer(run, clock(120000)); sampleTimer(run, clock(125000));
  assert.equal(current(run).current?.step.timeCategory, "manualRestExtension");
  assert.equal(current(run).remainingMs, 15000);
});
test("extension has separate category and a long gap discards stale audio cues", () => {
  const run = fixture(); sampleTimer(run, clock(31000));
  applyAdjustment(run, { type: "extendRest", addedMs: 15000 }, clock(31000));
  const events = sampleTimer(run, clock(57000, false));
  assert.ok(events.every(e => e.type !== "countdown"));
  assert.equal(round(run), 2);
  assert.equal(run.log.filter(e => e.type === "stepCompleted" && e.step.step.timeCategory === "manualRestExtension").length, 0);
  assert.ok(run.log.some(e => e.type === "stepSegmentEnded" && e.step.step.timeCategory === "manualRestExtension"));
});
test("extension rejects four-hour overflow atomically", () => {
  const nodes: TimerNode[] = [step("rest", MAX_TIMER_MS, "rest")];
  const run = createTimer(compileTimeline(nodes), nodes); startTimer(run, clock(0));
  const before = structuredClone(run);
  assert.throws(() => applyAdjustment(run, { type: "extendRest", addedMs: 15000 }, clock(0)), /4 horas/);
  assert.deepEqual(run, before);
});
test("finish round completes current round then closure, skipping future rounds", () => {
  const run = fixture(); applyAdjustment(run, { type: "finishRound" }, clock(10000));
  assert.equal(current(run).totalMs, 55000);
  sampleTimer(run, clock(40000)); assert.equal(current(run).current?.step.id, "cool");
  assert.deepEqual(run.log.filter(e => e.type === "roundEnded").map(e => [e.round, e.outcome]), [[1, "completed"]]);
  assert.equal(run.log.filter(e => e.type === "stepCompleted").length, 1);
});
test("closure now leaves a partial round without completing skipped steps", () => {
  const run = fixture(); applyAdjustment(run, { type: "closureNow" }, clock(10000));
  assert.equal(current(run).current?.step.id, "cool");
  assert.equal(run.log.filter(e => e.type === "stepCompleted").length, 0);
  assert.ok(run.log.some(e => e.type === "roundEnded" && e.outcome === "partial"));
});
test("skip closure and finish immediately do not complete omitted work", () => {
  const run = fixture(); applyAdjustment(run, { type: "skipClosure" }, clock(1000));
  assert.ok(run.log.some(e => e.type === "closureSkipped"));
  applyAdjustment(run, { type: "finish" }, clock(2000));
  assert.equal(run.log.filter(e => e.type === "stepCompleted").length, 0);
});
test("back repeats the previous step from its start then resumes the interrupted position", () => {
  const run = fixture(); sampleTimer(run, clock(35000));
  applyAdjustment(run, { type: "back" }, clock(35000));
  assert.equal(current(run).remainingMs, 30000);
  sampleTimer(run, clock(65000)); assert.equal(current(run).remainingMs, 5000);
  assert.equal(current(run).current?.step.kind, "rest");
});
test("skip does not complete a step and invalid actions leave the run unchanged", () => {
  const run = fixture(); applyAdjustment(run, { type: "skip" }, clock(1000));
  assert.equal(run.log.filter(e => e.type === "stepCompleted").length, 0);
  const before = structuredClone(run);
  assert.throws(() => applyAdjustment(run, { type: "replace", alternativeId: "missing" }, clock(1000)));
  assert.deepEqual(run, before);
});
test("serialized revisions project identically after a clock gap", () => {
  const run = fixture(); sampleTimer(run, clock(31000));
  applyAdjustment(run, { type: "extendRest", addedMs: 30000 }, clock(31000));
  const restored = JSON.parse(JSON.stringify(run)) as typeof run;
  assert.deepEqual(projectExecution(restored.timeline, restored.log, restored.elapsedMs, restored.nodes),
    projectExecution(run.timeline, run.log, run.elapsedMs, run.nodes));
});

test("replacement rejects a shorter or incompatible current step without changing the session", () => {
  const run = fixture();
  const root = run.nodes![0] as TimerGroup;
  const circuit = root.children[0] as TimerGroup;
  const station = circuit.children[0] as TimerGroup;
  const alternative = station.alternatives![0].node;
  (alternative.children[0] as TimerStep).durationMs = 5000;
  const before = structuredClone(run);
  assert.throws(() => applyAdjustment(run, { type: "replace", alternativeId: "a" }, clock(10000)), /tiempo consumido/);
  assert.deepEqual(run, before);
});

test("recompilation after a long gap emits no stale countdown or phase cues", () => {
  const run = fixture();
  const events = applyAdjustment(run, { type: "replace", alternativeId: "a" }, clock(45000, false));
  assert.equal(events.filter(e => e.type === "countdown").length, 0);
  assert.ok(events.filter(e => e.type === "phaseChanged").length <= 1);
  assert.equal(round(run), 2);
});

test("skipping an extended rest skips its extra segments without completing them", () => {
  const run = fixture(); sampleTimer(run, clock(31000));
  applyAdjustment(run, { type: "extendRest", addedMs: 15000 }, clock(31000));
  assert.equal(current(run).remainingMs, 24000);
  applyAdjustment(run, { type: "skip" }, clock(31000));
  assert.equal(round(run), 2);
  assert.equal(run.log.filter(e => e.type === "stepCompleted" && e.step.step.kind === "rest").length, 0);
});

test("finishing a round while paused keeps the clock paused", () => {
  const run = fixture(); pauseTimer(run, clock(10000));
  applyAdjustment(run, { type: "finishRound" }, clock(70000));
  assert.equal(current(run).status, "paused"); assert.equal(current(run).remainingMs, 20000);
  resumeTimer(run, clock(80000)); sampleTimer(run, clock(100000));
  assert.equal(current(run).current?.step.kind, "rest");
});

test("a long gap within an extended rest does not play a stale countdown", () => {
  const run = fixture(); sampleTimer(run, clock(31000));
  applyAdjustment(run, { type: "extendRest", addedMs: 15000 }, clock(31000));
  const events = sampleTimer(run, clock(54000, false));
  assert.equal(current(run).remainingMs, 1000);
  assert.deepEqual(events, []);
});
