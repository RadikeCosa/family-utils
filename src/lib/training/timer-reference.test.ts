import test from "node:test";
import assert from "node:assert/strict";
import { compileTimeline, type TimerGroup } from "./simple-timer.ts";
import { thursdayRoutine, strengthARoutine } from "./timer-reference.ts";
import { selectCircuitRounds } from "./timer-routine.ts";

const circuit = (root: TimerGroup) => root.children[1] as TimerGroup;
const replaceCircuit = (root: TimerGroup, next: TimerGroup): TimerGroup =>
  ({ ...root, children: root.children.map(node => node.id === next.id ? next : node) });
const duration = (root: TimerGroup) => compileTimeline([root]).at(-1)!.endMs;

test("Thursday totals, distinct bikes and optional final rest", () => {
  const root = thursdayRoutine(), c = circuit(root), timeline = compileTimeline([root]);
  assert.equal(duration(root), 5700000);
  assert.equal(duration(replaceCircuit(root, { ...c, finalRestId: "rest" })), 5655000);
  assert.deepEqual(c.children.slice(0, 5).filter(n => n.id.startsWith("bike")).map(n => n.id), ["bike-1", "bike-2"]);
  const circuitBike = timeline.filter(s => s.step.activity === "bike" && s.groups?.some(g => g.role === "circuit"));
  assert.equal(circuitBike.reduce((sum, s) => sum + s.endMs - s.startMs, 0), 2160000);
  assert.equal(circuitBike.filter(s => s.step.intensity === "hard").reduce((sum, s) => sum + s.endMs - s.startMs, 0), 360000);
});
test("Strength A five and two rounds preserve the five-round template", () => {
  const root = strengthARoutine(), c = circuit(root);
  assert.equal(duration(root), 4530000);
  assert.equal(duration(replaceCircuit(root, selectCircuitRounds(c, 2))), 2100000);
  assert.equal(c.repeats, 5);
  assert.equal(duration(replaceCircuit(root, selectCircuitRounds(c, 5))), 4530000);
});
