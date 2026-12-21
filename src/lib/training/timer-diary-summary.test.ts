import test from "node:test";
import assert from "node:assert/strict";
import { compileTimeline, createTimer, startTimer, sampleTimer, pauseTimer, resumeTimer, confirmWindow, timerSnapshot, type TimerGroup } from "./simple-timer.ts";
import { applyAdjustment } from "./timer-adjustments.ts";
import { summarizeTimer } from "./timer-diary-summary.ts";

const clock = (wall: number) => ({ wall, monotonic: wall, visible: true });
function fixture() {
  const root: TimerGroup = { type: "group", id: "root", role: "routine", repeats: 1, children: [
    { type: "group", id: "circuit", role: "circuit", repeats: 3, finalRestId: "rest", children: [
      { type: "step", id: "bike", name: "Bici", kind: "work", activity: "bike", intensity: "moderate", durationMs: 30000 },
      { type: "step", id: "rest", name: "Descanso", kind: "rest", durationMs: 10000 },
    ] },
  ] };
  const run = createTimer(compileTimeline([root]), [root]); startTimer(run, clock(0)); return run;
}
test("complete session separates stations, rest and planned bike", () => {
  const run = fixture(); sampleTimer(run, clock(110000));
  const s = summarizeTimer(run);
  assert.equal(s.completedRounds.length, 3); assert.equal(s.plannedRounds, 3);
  assert.equal(s.times.stationMs, 90000); assert.equal(s.times.scheduledRestMs, 20000);
  assert.equal(s.times.recordedMs, 110000); assert.equal(s.bike.moderatePlannedMs, 90000);
  assert.equal(s.bike.timedMs, 90000);
});
test("partial session preserves exit, pause and omitted rounds", () => {
  const run = fixture(); pauseTimer(run, clock(10000)); resumeTimer(run, clock(70000));
  sampleTimer(run, clock(140000)); applyAdjustment(run, { type: "finish" }, clock(150000));
  const s = summarizeTimer(run);
  assert.equal(s.completedRounds.length, 2); assert.equal(s.partialRound?.round, 3);
  assert.equal(s.exit?.elapsedInStepMs, 10000); assert.equal(s.times.manualPauseMs, 60000);
  assert.equal(s.times.clockMs, 150000); assert.equal(s.times.recordedMs, 90000);
});
test("window remainder and manual rest extension are separately classified", () => {
  const run = fixture(); const first = timerSnapshot(run).current!;
  first.step.completion = "repetitions"; run.timeline[0].step.completion = "repetitions";
  confirmWindow(run, first.occurrenceId, clock(10000));
  sampleTimer(run, clock(31000)); applyAdjustment(run, { type: "extendRest", addedMs: 15000 }, clock(31000));
  sampleTimer(run, clock(55000)); applyAdjustment(run, { type: "finish" }, clock(55000));
  const s = summarizeTimer(run);
  assert.equal(s.times.windowRemainderMs, 20000); assert.equal(s.times.manualRestExtensionMs, 15000);
  assert.equal(s.times.scheduledRestMs, 10000); assert.equal(s.times.recordedMs, 40000);
  assert.equal(s.bike.timedMs, 10000);
});
test("replaying counts time without counting the round twice", () => {
  const run = fixture(); sampleTimer(run, clock(45000)); applyAdjustment(run, { type: "back" }, clock(45000));
  sampleTimer(run, clock(65000)); applyAdjustment(run, { type: "finish" }, clock(65000));
  const s = summarizeTimer(run);
  assert.equal(s.completedRounds.length, 1); assert.equal(s.times.stationMs, 45000);
  assert.equal(s.times.activeMs, 65000);
});
