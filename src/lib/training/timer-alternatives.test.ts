import test from "node:test";
import assert from "node:assert/strict";
import type { TimerGroup } from "./simple-timer.ts";
import { strengthARoutine } from "./timer-reference.ts";
import { compareAlternative, resizeStation } from "./timer-routine.ts";

test("alternatives report duration and side changes without automatic progression", () => {
  const c = strengthARoutine().children[1] as TimerGroup, original = c.children[1] as TimerGroup;
  const alternative = original.alternatives![0].node;
  assert.equal(compareAlternative(original, alternative).durationDeltaMs, 0);
  const resized = resizeStation(alternative, 120000);
  assert.equal(compareAlternative(original, resized).durationDeltaMs, 30000);
  const changedSide = { ...resized, children: resized.children.map(n => n.type === "step" ?
    { ...n, details: { ...n.details, side: "left" as const } } : n) };
  assert.equal(compareAlternative(original, changedSide).sideChanged, true);
});
