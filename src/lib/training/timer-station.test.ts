import test from 'node:test';
import assert from 'node:assert/strict';
import { compileTimeline } from './simple-timer.ts';
import { bikeStation, stationNode, type StationDraft } from './timer-station.ts';

const base = { id: 'core', name: 'Core', details: { exerciseName: 'Bird dog', targetRepetitions: { min: 6, max: 10 }, effortReserve: { min: 3, max: 4 } } };
test('bike intensity changes are consecutive and total 3 minutes', () => {
  const steps = compileTimeline([bikeStation()]);
  assert.equal(steps.at(-1)?.endMs, 180000);
  assert.ok(steps.every(s => s.step.kind === 'work'));
  assert.deepEqual(steps.map(s => s.step.intensity), ['easy', 'moderate', 'hard', 'moderate', 'hard', 'moderate', 'easy']);
});
test('sides compile 40 + 10 + 40 with destination only on transition', () => {
  for (const firstSide of ['left', 'right'] as const) {
    const steps = compileTimeline([stationNode({ ...base, mode: 'sides', durationMs: 90000, changeMs: 10000, firstSide, window: true })]);
    assert.deepEqual(steps.map(s => s.endMs - s.startMs), [40000, 10000, 40000]);
    assert.equal(steps[0].step.details?.side, firstSide);
    assert.equal(steps[1].step.sideChange?.to, firstSide === 'left' ? 'right' : 'left');
    assert.equal(steps[0].step.sideChange, undefined);
    assert.equal(steps[2].step.sideChange, undefined);
  }
});
test('internal intervals retain the last rest and free or bilateral work has no side change', () => {
  const intervals = stationNode({ ...base, mode: 'intervals', leadMs: 15000, workMs: 10000, restMs: 20000, cycles: 2 });
  const timeline = compileTimeline([intervals]);
  assert.equal(timeline.at(-1)?.endMs, 75000);
  assert.equal(timeline.at(-1)?.step.kind, 'rest');
  for (const side of ['alternating', 'bilateral'] as const) {
    const steps = compileTimeline([stationNode({ ...base, details: { side }, mode: 'timed', durationMs: 90000 })]);
    assert.equal(steps.length, 1); assert.equal(steps[0].step.sideChange, undefined);
  }
});
test('invalid durations, side changes, repetition and RIR ranges are rejected', () => {
  const invalid: StationDraft[] = [
    { ...base, mode: 'timed', durationMs: 0 },
    { ...base, mode: 'sides', durationMs: 1000, changeMs: 1000, firstSide: 'left' },
    { ...base, mode: 'sides', durationMs: 1000, changeMs: 0, firstSide: 'left' },
    { ...base, mode: 'window', durationMs: 1000, details: { targetRepetitions: { min: 0, max: 3 } } },
    { ...base, mode: 'window', durationMs: 1000, details: { effortReserve: { min: 4, max: 2 } } },
    { ...base, mode: 'intervals', leadMs: 0, workMs: 1000, restMs: -1, cycles: 1 },
  ];
  for (const draft of invalid) assert.throws(() => stationNode(draft));
});
