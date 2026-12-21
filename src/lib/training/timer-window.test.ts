import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compileTimeline, confirmWindow, createTimer, pauseTimer, projectTimer, resumeTimer,
  sampleTimer, startTimer, timerSnapshot, stepTimeCategory,
} from './simple-timer.ts';
import { stationNode } from './timer-station.ts';

const clock = (monotonic: number, wall = monotonic, visible = true) => ({ monotonic, wall, visible });
function sides() {
  const run = createTimer(compileTimeline([stationNode({
    id: 'sides', name: 'Core', mode: 'sides', durationMs: 90000, changeMs: 10000, firstSide: 'left', window: true,
  })]));
  startTimer(run, clock(0));
  return run;
}
test('early confirmation rests to the original side boundary and survives JSON projection', () => {
  const run = sides(), id = timerSnapshot(run).position!.occurrenceId;
  const events = confirmWindow(run, id, clock(15000, 15000, false));
  assert.deepEqual(events.map(e => e.type), ['windowFinished', 'phaseChanged']);
  const event = events[0];
  assert.equal(event.type, 'windowFinished');
  if (event.type === 'windowFinished') {
    assert.equal(event.elapsedBeforeConfirmationMs, 15000); assert.equal(event.remainingWindowMs, 25000); assert.equal(event.category, "windowRemainder");
  }
  const copy = JSON.parse(JSON.stringify(run));
  assert.deepEqual(projectTimer(copy.timeline, copy.log, copy.elapsedMs, copy.status), timerSnapshot(run));
  assert.equal(timerSnapshot(run).current?.step.kind, 'rest');
  assert.equal(stepTimeCategory(timerSnapshot(run).current!.step), "windowRemainder");
  assert.equal(timerSnapshot(run).remainingMs, 25000);
  assert.deepEqual(confirmWindow(run, id, clock(15000)), []);
  pauseTimer(run, clock(16000, 16000, false));
  assert.deepEqual(confirmWindow(run, id, clock(20000)), []);
  resumeTimer(run, clock(76000, 76000, false));
  const late = sampleTimer(run, clock(126000, 126000, false));
  assert.deepEqual(late.map(e => e.type), ['phaseChanged']);
  assert.equal(timerSnapshot(run).current?.step.details?.side, 'right');
  assert.equal(timerSnapshot(run).remainingMs, 24000);
  assert.equal(run.log.filter(e => e.type === 'windowFinished').length, 1);
});
test('preparation, transition and timed steps cannot confirm repetitions', () => {
  const run = createTimer(compileTimeline([
    { type: 'step', id: 'prep', name: 'Preparación', kind: 'preparation', durationMs: 5000 },
    { type: 'step', id: 'work', name: 'Trabajo', kind: 'work', durationMs: 5000 },
  ]));
  startTimer(run, clock(0));
  assert.deepEqual(confirmWindow(run, timerSnapshot(run).position!.occurrenceId, clock(1000)), []);
  sampleTimer(run, clock(5000));
  assert.deepEqual(confirmWindow(run, timerSnapshot(run).position!.occurrenceId, clock(5000)), []);
  assert.equal(run.log.some(e => e.type === 'windowFinished'), false);
});
test('expired windows are unknown and stale clicks cannot confirm the next side', () => {
  const run = sides(), id = timerSnapshot(run).position!.occurrenceId;
  confirmWindow(run, id, clock(55000, 55000, false));
  assert.equal(timerSnapshot(run).current?.step.details?.side, 'right');
  assert.equal(run.log.some(e => e.type === 'windowFinished'), false);
  assert.ok(run.log.some(e => e.type === 'windowEnded' && !e.confirmed));
  sampleTimer(run, clock(90000, 90000, false));
  assert.equal(run.log.filter(e => e.type === 'windowEnded' && !e.confirmed).length, 2);
  assert.equal(run.log.filter(e => e.type === 'stepCompleted' && e.step.step.kind === 'work').length, 0);
});

test("confirmation while manually paused is ignored until resume", () => {
  const run = sides(), id = timerSnapshot(run).position!.occurrenceId;
  pauseTimer(run, clock(10000));
  const before = JSON.stringify(run);
  assert.deepEqual(confirmWindow(run, id, clock(70000)), []);
  assert.equal(JSON.stringify(run), before);
  resumeTimer(run, clock(70000));
  assert.equal(confirmWindow(run, id, clock(71000))[0].type, "windowFinished");
  assert.equal(timerSnapshot(run).remainingMs, 29000);
});

test("preparation, rest, transition and timed work ignore confirmation", () => {
  const run = createTimer(compileTimeline((["preparation", "rest", "transition", "work"] as const)
    .map(kind => ({ type: "step" as const, id: kind, name: kind, kind, durationMs: 5000 }))));
  startTimer(run, clock(0));
  for (const [index, kind] of ["preparation", "rest", "transition", "work"].entries()) {
    sampleTimer(run, clock(index * 5000));
    const snapshot = timerSnapshot(run);
    assert.equal(snapshot.current?.step.kind, kind);
    assert.deepEqual(confirmWindow(run, snapshot.position!.occurrenceId, clock(index * 5000)), []);
  }
  assert.equal(run.log.some(event => event.type === "windowFinished"), false);
});

test("time categories distinguish station, scheduled rest and both transition types", () => {
  const timeline = compileTimeline([stationNode({ id: "s", name: "S", mode: "sides",
    durationMs: 90000, changeMs: 10000, firstSide: "left" }),
    { type: "step", id: "rest", name: "Rest", kind: "rest", durationMs: 1000 },
    { type: "step", id: "transition", name: "Transition", kind: "transition", durationMs: 1000 }]);
  assert.deepEqual(timeline.map(item => stepTimeCategory(item.step)),
    ["station", "includedChange", "station", "scheduledRest", "additionalTransition"]);
});
