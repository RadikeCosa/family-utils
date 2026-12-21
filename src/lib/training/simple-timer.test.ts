import test from "node:test";
import assert from "node:assert/strict";
import {
  compileTimeline, createTimer, DEFAULT_TIMER_CONFIG, pauseTimer, recompileTimer, resetTimer,
  restoreTimer, resumeTimer, sampleTimer, simpleSequence, startTimer, timerSnapshot,
  validateTimerConfig, type Intensity, type TimerGroup, type TimerNode, type TimerStep,
} from "./simple-timer.ts";

const clock = (monotonic: number, wall = monotonic, visible = true) => ({ monotonic, wall, visible });
const step = (id: string, seconds: number, intensity?: Intensity): TimerStep =>
  ({ type: "step", id, name: id, kind: "work", durationMs: seconds * 1000, intensity });
const group = (children: TimerNode[], repeats: number): TimerGroup =>
  ({ type: "group", id: "rounds", name: "Circuito", children, repeats });
const make = (workSeconds = 30, restSeconds = 10, preparationSeconds = 5, rounds = 3) =>
  createTimer(compileTimeline(simpleSequence({ workSeconds, restSeconds, preparationSeconds, rounds })));

test("01–02: 5 + 3 × 30 + 2 × 10 = 1:55; no final rest", () => {
  const run = make();
  assert.deepEqual(run.timeline.map(x => [x.step.kind, x.startMs, x.endMs]), [
    ["preparation", 0, 5000], ["work", 5000, 35000], ["rest", 35000, 45000],
    ["work", 45000, 75000], ["rest", 75000, 85000], ["work", 85000, 115000],
  ]);
  assert.equal(timerSnapshot(run).totalMs, 115000);
  const single = make(30, 10, 0, 1);
  assert.equal(timerSnapshot(single).totalMs, 30000);
  assert.equal(single.timeline.length, 1);
  assert.equal(make(1, 0, 0, 100).timeline.length, 100);
  assert.deepEqual(validateTimerConfig(DEFAULT_TIMER_CONFIG), {});
  assert.ok(validateTimerConfig({ ...DEFAULT_TIMER_CONFIG, workSeconds: 0 }).workSeconds);
  assert.ok(validateTimerConfig({ ...DEFAULT_TIMER_CONFIG, workSeconds: 3601 }).workSeconds);
  assert.ok(validateTimerConfig({ ...DEFAULT_TIMER_CONFIG, rounds: 101 }).rounds);
  assert.ok(validateTimerConfig({ ...DEFAULT_TIMER_CONFIG, workSeconds: 3600, rounds: 5 }).total);
  assert.deepEqual(validateTimerConfig({ workSeconds: 3600, restSeconds: 0, preparationSeconds: 0, rounds: 4 }), {});
});
test("clock jumps, visibility, manual pause and restoration", () => {
  const run = make(100, 0, 0, 1);
  startTimer(run, clock(0, 10_000_000));
  sampleTimer(run, clock(1000, 10_001_000));
  sampleTimer(run, clock(2000, 6_401_000)); // one hour backwards
  assert.equal(run.elapsedMs, 2000);
  sampleTimer(run, clock(3000, 9_999_999)); // visible system clock correction
  assert.equal(run.elapsedMs, 3000);
  sampleTimer(run, clock(9000, 10_005_999, false)); // long gap uses wall
  assert.equal(run.elapsedMs, 9000);
  pauseTimer(run, clock(9100, 10_006_099, false));
  const frozen = run.elapsedMs;
  sampleTimer(run, clock(70000, 10_066_999, false));
  assert.equal(run.elapsedMs, frozen);
  resumeTimer(run, clock(80000, 10_076_999));
  sampleTimer(run, clock(80250, 10_077_249));
  assert.equal(run.elapsedMs, frozen + 250);
  // A forward wall-clock change while visible must also be ignored.
  const visible = make(100, 0, 0, 1);
  startTimer(visible, clock(0, 100000));
  sampleTimer(visible, clock(1000, 3700000));
  assert.equal(visible.elapsedMs, 1000);
  const restored = JSON.parse(JSON.stringify(run));
  restoreTimer(restored, clock(1, 10_078_249));
  assert.equal(restored.elapsedMs, run.elapsedMs + 1000);
  sampleTimer(restored, clock(2, 10_000_000, false));
  assert.equal(restored.elapsedMs, run.elapsedMs + 1000);
});
test("manual pauses, boundaries, omitted steps and finish are distinct in the log", () => {
  const run = make();
  assert.deepEqual(startTimer(run, clock(0)).map(e => e.type), ["started", "phaseChanged"]);
  pauseTimer(run, clock(2500));
  resumeTimer(run, clock(5000));
  const events = sampleTimer(run, clock(117500, 117500, false));
  assert.deepEqual(events.map(e => e.type), ["finished"]);
  assert.equal(run.status, "finished");
  const completed = run.log.filter(e => e.type === "stepCompleted");
  assert.equal(completed.length, 6);
  assert.deepEqual(completed.filter(e => e.step.step.kind === "rest").map(e => e.step.iterationPath[0]), [1, 2]);
  const zero = make(1, 0, 0, 2);
  startTimer(zero, clock(0));
  sampleTimer(zero, clock(2000));
  assert.deepEqual(zero.log.filter(e => e.type === "stepCompleted").map(e => e.step.step.kind), ["work", "work"]);
  assert.equal(run.log.filter(e => e.type === "paused").length, 1);
  assert.equal(run.log.filter(e => e.type === "resumed").length, 1);
  assert.deepEqual(sampleTimer(run, clock(120000)), []);
  resetTimer(run, clock(120000));
  assert.equal(run.status, "idle");
  assert.equal(run.log.at(-1)?.type, "reset");
});
test("countdown cues are unique and delayed samples do not replay them", () => {
  const run = make(5, 0, 0, 2);
  startTimer(run, clock(0));
  assert.deepEqual(sampleTimer(run, clock(2000)).map(e => e.type), ["countdown"]);
  assert.deepEqual(sampleTimer(run, clock(2100)), []);
  const events = sampleTimer(run, clock(6500, 6500, false));
  assert.deepEqual(events.map(e => e.type), ["phaseChanged"]);
  assert.equal(events.filter(e => e.type === "countdown").length, 0);
  assert.equal(timerSnapshot(run).round, 2);
});
test("09: Thursday bike intensity segments sum to 3:00 with no extra transitions", () => {
  const bike = [step("suave 1", 30, "easy"), step("moderado 1", 30, "moderate"),
    step("intenso 1", 15, "hard"), step("moderado 2", 30, "moderate"),
    step("intenso 2", 15, "hard"), step("moderado 3", 30, "moderate"), step("suave 2", 30, "easy")];
  const timeline = compileTimeline(bike);
  assert.equal(timeline.at(-1)?.endMs, 180000);
  assert.deepEqual(timeline.map(s => s.step.intensity), ["easy", "moderate", "hard", "moderate", "hard", "moderate", "easy"]);
});
test("12: coordination includes the final internal pause, 1:15", () => {
  const timeline = compileTimeline([step("ensayo", 15), group([step("golpes", 10),
    { ...step("pausa", 20), kind: "rest" }], 2)]);
  assert.equal(timeline.at(-1)?.endMs, 75000);
  assert.equal(timeline.at(-1)?.step.id, "pausa");
});
test("14: Thursday complete, optional final circuit rest", () => {
  const circuit = [180, 90, 90, 60, 180, 60, 90, 75, 45].map((seconds, i) => step("station" + i, seconds));
  circuit[8].kind = "rest";
  const plan: TimerNode[] = [step("warmup", 300), group(circuit, 6), step("cooldown", 180)];
  assert.equal(compileTimeline(plan).at(-1)?.endMs, 95 * 60 * 1000);
  (plan[1] as TimerGroup).finalRestId = "station8";
  assert.equal(compileTimeline(plan).at(-1)?.endMs, (94 * 60 + 15) * 1000);
});
test("15: Fuerza A can use two rounds without changing the five-round template", () => {
  const circuit = [120, 90, 90, 90, 120, 90, 90, 75, 45].map((seconds, i) => step("station" + i, seconds));
  const template = group(circuit, 5);
  const plan = (repeats: number): TimerNode[] => [step("warmup", 300), { ...template, repeats }, step("cooldown", 180)];
  assert.equal(compileTimeline(plan(5)).at(-1)?.endMs, 4530000);
  assert.equal(compileTimeline(plan(2)).at(-1)?.endMs, 2100000);
  assert.equal(template.repeats, 5);
});
test("22: synthetic partial record keeps confirmed times separate from clock and pauses", () => {
  const record = { completedRounds: 2, plannedRounds: 4, workSeconds: 600, restSeconds: 90,
    changeSeconds: 20, pausedSeconds: 40, effort: 4 };
  assert.equal(record.workSeconds + record.restSeconds, 690);
  assert.equal(record.completedRounds, 2);
  assert.equal(record.changeSeconds, 20);
  assert.equal("exitTimestamp" in record, false);
});
test("18: replace only round two, preserve completed history and partial round three", () => {
  const original = group([step("exercise", 30)], 6);
  const run = createTimer(compileTimeline([original]));
  startTimer(run, clock(0));
  sampleTimer(run, clock(35000, 35000, false));
  const replacement = { ...original, patches: { 2: { exercise: { ...step("exercise", 30), name: "Alternativa" } } } };
  recompileTimer(run, [replacement]);
  assert.equal(timerSnapshot(run).current?.step.name, "Alternativa");
  assert.equal(timerSnapshot(run).position?.elapsedInStepMs, 5000);
  sampleTimer(run, clock(75000, 75000, false));
  pauseTimer(run, clock(75000, 75000, false));
  assert.equal(run.log.filter(e => e.type === "stepCompleted").length, 2);
  assert.equal(timerSnapshot(run).round, 3);
  assert.equal(timerSnapshot(run).position?.elapsedInStepMs, 15000);
  assert.throws(() => recompileTimer(run, [group([step("different", 30)], 6)]));
  assert.throws(() => recompileTimer(run, [group([step("exercise", 10)], 6)]));
});
test("nested groups, zero durations and per-round overrides have stable unique identities", () => {
  const inner: TimerGroup = { type: "group", id: "inner", children: [step("a", 1), step("zero", 0)], repeats: 2 };
  const outer = group([inner], 2);
  outer.patches = { 2: { inner: { ...step("inner", 2), name: "b" } } };
  const timeline = compileTimeline([outer]);
  assert.deepEqual(timeline.map(s => s.iterationPath), [[1, 1], [1, 2], [2]]);
  assert.equal(new Set(timeline.map(s => s.occurrenceId)).size, 3);
  assert.throws(() => compileTimeline([group([step("a", 1), step("a", 2)], 1)]));
});
test("05–06: pausing with 20 seconds left preserves them after one minute", () => {
  const run = make(30, 10, 0, 3);
  startTimer(run, clock(0, 100000));
  pauseTimer(run, clock(10000, 110000));
  sampleTimer(run, clock(70000, 170000, false));
  resumeTimer(run, clock(70000, 170000));
  assert.equal(timerSnapshot(run).remainingMs, 20000);
  assert.equal(run.log.filter(e => e.type === "stepCompleted").length, 0);
  sampleTimer(run, clock(90000, 190000, false));
  assert.equal(timerSnapshot(run).current?.step.kind, "rest");
  assert.equal(run.log.filter(e => e.type === "stepCompleted").length, 1);
});
