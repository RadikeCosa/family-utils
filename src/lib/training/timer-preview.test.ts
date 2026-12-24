import test from "node:test";
import assert from "node:assert/strict";
import type { TimerGroup } from "./simple-timer.ts";
import { strengthARoutine } from "./timer-reference.ts";
import { editStation, resizeStation } from "./timer-routine.ts";
import { routinePreview } from "./timer-preview.ts";

test("preview recalculates edits and separates included changes from additional transitions", () => {
  const root = strengthARoutine(), c = root.children[1] as TimerGroup, station = c.children[1] as TimerGroup;
  const resized = resizeStation(station, 100000);
  const changed = { ...root, children: [root.children[0], editStation(c, station.id, resized, 2, "round"), root.children[2]] };
  const preview = routinePreview(changed);
  assert.equal(preview.totalMs, 4540000);
  assert.ok(preview.warnings.some(w => w.includes("tiempo previsto")));
  const times = routinePreview({ type: "group", id: "test", repeats: 1, children: [
    { type: "step", id: "work", name: "Trabajo", kind: "work", durationMs: 40000 },
    { type: "step", id: "change", name: "Cambio", kind: "transition", timeCategory: "includedChange", durationMs: 10000 },
    { type: "step", id: "extra", name: "Transición", kind: "transition", durationMs: 5000 },
  ] });
  assert.equal(times.totalMs, 55000);
  assert.equal(times.categories.includedChange, 10000);
  assert.equal(times.categories.additionalTransition, 5000);
});
