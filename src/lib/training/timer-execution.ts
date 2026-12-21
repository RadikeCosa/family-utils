import type { TimerEvent, TimerNode, TimelineStep } from "./simple-timer.ts";

export type ReturnPoint = { atMs: number; resumeMs: number };
export type ExecutionRevision = {
  timeline: TimelineStep[];
  cursorMs: number;
  returns: ReturnPoint[];
  nodes?: TimerNode[];
};
type AdjustmentBase = { timestamp: number; atElapsedMs: number; revision: ExecutionRevision };
export type AdjustmentEvent = AdjustmentBase & (
  | { type: "stepSkipped"; occurrenceId: string; elapsedInStepMs: number }
  | { type: "restExtended"; occurrenceId: string; addedMs: number }
  | { type: "exerciseReplaced"; stationId: string; round: number; before: TimerNode; after: TimerNode; elapsedInStepMs: number }
  | { type: "steppedBack"; fromOccurrenceId: string; toOccurrenceId: string }
  | { type: "finishRoundRequested"; circuitId: string; round: number; skippedOccurrenceIds: string[] }
  | { type: "passedToClosure"; circuitId: string; round: number; outcome: "partial"; skippedOccurrenceIds: string[] }
  | { type: "closureSkipped"; occurrenceIds: string[] }
  | { type: "finishedEarly"; occurrenceId: string | null; elapsedInStepMs: number }
  | { type: "planRecompiled" }
);

export type Execution = ExecutionRevision & { remainingTotalMs: number };
export type Crossing = { step: TimelineStep; to: TimelineStep | null; offsetMs: number };

export function stepAt(timeline: readonly TimelineStep[], cursorMs: number): TimelineStep | null {
  return timeline.find(step => step.startMs <= cursorMs && cursorMs < step.endMs) ?? null;
}

function normalize(cursorMs: number, returns: ReturnPoint[]) {
  while (returns.length && cursorMs >= returns[returns.length - 1].atMs) cursorMs = returns.pop()!.resumeMs;
  return cursorMs;
}

/** Advance through a flat timeline, following return points after replaying a step. */
export function advanceExecution(timeline: readonly TimelineStep[], cursorMs: number, points: readonly ReturnPoint[], deltaMs: number) {
  const returns = points.map(point => ({ ...point }));
  let cursor = normalize(cursorMs, returns), left = Math.max(0, deltaMs), offset = 0;
  const crossed: Crossing[] = [];
  while (left > 0) {
    const step = stepAt(timeline, cursor);
    if (!step) break;
    const distance = step.endMs - cursor;
    if (left < distance) { cursor += left; offset += left; left = 0; break; }
    cursor = step.endMs; left -= distance; offset += distance;
    cursor = normalize(cursor, returns);
    crossed.push({ step, to: stepAt(timeline, cursor), offsetMs: offset });
  }
  return { cursorMs: cursor, returns, crossed, advancedMs: offset };
}

/** The clock measures active time. Revisions independently anchor the playhead. */
export function projectExecution(base: readonly TimelineStep[], log: readonly TimerEvent[], elapsedMs: number,
  baseNodes?: TimerNode[]): Execution {
  const last = [...log].reverse().find((event): event is AdjustmentEvent => "revision" in event);
  const revision: ExecutionRevision = last?.revision ?? {
    timeline: [...base], cursorMs: 0, returns: [], ...(baseNodes ? { nodes: baseNodes } : {}),
  };
  const delta = Math.max(0, elapsedMs - (last?.atElapsedMs ?? 0));
  const advanced = advanceExecution(revision.timeline, revision.cursorMs, revision.returns, delta);
  const end = revision.timeline.at(-1)?.endMs ?? 0;
  const remainingTotalMs = Math.max(0, end - advanced.cursorMs +
    advanced.returns.reduce((sum, point) => sum + point.atMs - point.resumeMs, 0));
  return { ...revision, cursorMs: advanced.cursorMs, returns: advanced.returns, remainingTotalMs };
}

/** Keep offsets contiguous when an adjustment inserts or removes flat steps. */
export function reoffset(steps: readonly TimelineStep[]): TimelineStep[] {
  let offset = 0;
  return steps.map(step => {
    const duration = step.endMs - step.startMs;
    const result = { ...step, startMs: offset, endMs: offset + duration };
    offset += duration;
    return result;
  });
}

export function anchorAt(timeline: readonly TimelineStep[], cursorMs: number) {
  const step = stepAt(timeline, cursorMs);
  return step ? { occurrenceId: step.occurrenceId, offsetMs: cursorMs - step.startMs } : null;
}
export function resolveAnchor(timeline: readonly TimelineStep[], anchor: ReturnType<typeof anchorAt>): number {
  if (!anchor) return timeline.at(-1)?.endMs ?? 0;
  const step = timeline.find(item => item.occurrenceId === anchor.occurrenceId);
  if (!step || anchor.offsetMs >= step.endMs - step.startMs) throw new Error("La revisión elimina la posición actual o su tiempo consumido.");
  return step.startMs + anchor.offsetMs;
}
