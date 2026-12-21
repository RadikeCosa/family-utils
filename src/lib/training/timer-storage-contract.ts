import { compileTimeline, MAX_TIMER_MS, type TimerNode, type TimerRun, type TimelineStep } from "./simple-timer.ts";

export const TIMER_STORAGE_SCHEMA = 1;
export const ROUTINE_BYTES = 512 * 1024;
export const CHECKPOINT_BYTES = 2 * 1024 * 1024;
export type StoredRoutine = { id: string; name: string; version: number; updatedAt: string };
export type RoutineVersion = StoredRoutine & { nodes: TimerNode[] };
export type SessionCheckpoint = {
  schemaVersion: 1; sessionId: string; source: { id: string; version: number } | null;
  run: TimerRun; savedAt: string; uncertain: boolean;
};
export type CheckpointInput = Omit<SessionCheckpoint, "savedAt">;
export type CheckpointRecord = { checkpoint: SessionCheckpoint; version: number };
export type TimerLibrary = { routines: StoredRoutine[]; checkpoint: CheckpointRecord | null };
const fail = (): never => { throw new Error("Los datos del temporizador son inválidos."); };
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return fail();
  return value as Record<string, unknown>;
}
function keys(value: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(value).some(key => !allowed.includes(key))) fail();
}
function string(value: unknown, max = 2000): string {
  if (typeof value !== "string" || !value.trim() || value.length > max || /[\u0000-\u0008\u000b-\u001f]/.test(value)) return fail();
  return value;
}
export function storageId(value: unknown): string {
  const id = string(value, 36);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return fail();
  return id;
}
export function storageVersion(value: unknown, zero = false): number {
  if (!Number.isSafeInteger(value) || Number(value) < (zero ? 0 : 1) || Number(value) > 2147483646) return fail();
  return Number(value);
}
export function routineName(value: unknown) {
  return string(value, 120).trim().replace(/\s+/g, " ");
}
function size(value: unknown, max: number) {
  if (new TextEncoder().encode(JSON.stringify(value)).byteLength > max) fail();
}
function checkNode(value: unknown, depth: number, budget: { count: number }) {
  if (depth > 12 || ++budget.count > 5000) fail();
  const n = record(value);
  string(n.id, 120);
  if (n.type === "step" || n.name !== undefined) string(n.name, 200);
  if (n.type === "step") {
    keys(n, ["type","id","name","kind","durationMs","intensity","timeCategory","activity","details","completion","sideChange"]);
    if (!["preparation","work","rest","transition"].includes(String(n.kind)) ||
      !Number.isSafeInteger(n.durationMs) || Number(n.durationMs) < 0 || Number(n.durationMs) > 3600000) fail();
    if (n.intensity !== undefined && !["easy","moderate","hard"].includes(String(n.intensity))) fail();
    if (n.timeCategory !== undefined && !["station","scheduledRest","includedChange","additionalTransition","windowRemainder","manualRestExtension"].includes(String(n.timeCategory))) fail();
    if (n.activity !== undefined && n.activity !== "bike") fail();
    if (n.completion !== undefined && !["timed","repetitions"].includes(String(n.completion))) fail();
    if (n.details !== undefined) {
      const d = record(n.details); keys(d, ["blockName","exerciseName","instruction","side","load","targetRepetitions","effortReserve","material"]);
      for (const key of ["blockName","exerciseName","instruction","load","material"]) if (d[key] !== undefined && d[key] !== "") string(d[key]);
      if (d.side !== undefined && !["left","right","alternating","bilateral","each"].includes(String(d.side))) fail();
      for (const key of ["targetRepetitions","effortReserve"]) if (d[key] !== undefined) {
        const range = record(d[key]); keys(range, ["min","max"]);
        if (!Number.isInteger(range.min) || !Number.isInteger(range.max) || Number(range.min) < (key === "effortReserve" ? 0 : 1) || Number(range.max) < Number(range.min) || Number(range.max) > 1000) fail();
      }
    }
    if (n.sideChange !== undefined) {
      const side = record(n.sideChange); keys(side, ["to"]);
      if (!["left","right"].includes(String(side.to))) fail();
    }
  } else if (n.type === "group") {
    keys(n, ["type","id","name","children","repeats","role","patches","finalRestId","expectedDurationMs","alternatives"]);
    if (!Array.isArray(n.children) || n.children.length > 100 || !Number.isInteger(n.repeats) || Number(n.repeats) < 1 || Number(n.repeats) > 100) fail();
    if (n.role !== undefined && !["routine","section","circuit","station"].includes(String(n.role))) fail();
    if (n.finalRestId !== undefined) string(n.finalRestId, 120);
    if (n.expectedDurationMs !== undefined && (!Number.isSafeInteger(n.expectedDurationMs) || Number(n.expectedDurationMs) < 0)) fail();
    for (const child of n.children as unknown[]) checkNode(child, depth + 1, budget);
    if (n.patches !== undefined) for (const [round, patch] of Object.entries(record(n.patches))) {
      if (!/^[1-9]\d*$/.test(round) || Number(round) > Number(n.repeats)) fail();
      for (const child of Object.values(record(patch))) if (child !== null) checkNode(child, depth + 1, budget);
    }
    if (n.alternatives !== undefined) {
      if (!Array.isArray(n.alternatives) || n.alternatives.length > 30) fail();
      for (const raw of n.alternatives as unknown[]) {
        const alt = record(raw); keys(alt, ["node","objective","equipment","toleranceNote"]);
        checkNode(alt.node, depth + 1, budget); string(alt.objective, 200);
        if (!Array.isArray(alt.equipment) || alt.equipment.length > 30) fail();
        for (const item of alt.equipment as unknown[]) string(item, 200);
        if (alt.toleranceNote !== undefined) string(alt.toleranceNote);
      }
    }
  } else fail();
}
export function parseRoutineNodes(value: unknown): TimerNode[] {
  size(value, ROUTINE_BYTES);
  if (!Array.isArray(value) || !value.length || value.length > 100) return fail();
  const budget = { count: 0 };
  for (const node of value) checkNode(node, 0, budget);
  const nodes = value as TimerNode[];
  const timeline = compileTimeline(nodes);
  if (timeline.length > 10000 || timeline.at(-1)!.endMs > MAX_TIMER_MS) fail();
  return structuredClone(nodes);
}
export function parseLibraryNodes(value: unknown): TimerNode[] {
  const nodes = parseRoutineNodes(value);
  if (nodes.length !== 1 || nodes[0].type !== "group" || nodes[0].role !== "routine") return fail();
  return nodes;
}
function checkTimeline(value: unknown): asserts value is TimelineStep[] {
  if (!Array.isArray(value) || !value.length || value.length > 10000) fail();
  let end = 0;
  const ids = new Set<string>();
  for (const raw of value as unknown[]) {
    const step = record(raw);
    keys(step, ["occurrenceId","sourceOccurrenceId","partial","step","startMs","endMs","iterationPath","groups"]);
    const id = string(step.occurrenceId, 1000);
    if (ids.has(id) || step.startMs !== end || !Number.isSafeInteger(step.endMs) || Number(step.endMs) <= end ||
        Number(step.endMs) > MAX_TIMER_MS) fail();
    ids.add(id); end = Number(step.endMs);
    checkNode(step.step, 0, { count: 0 });
    if (record(step.step).type !== "step") fail();
    if (step.sourceOccurrenceId !== undefined) string(step.sourceOccurrenceId, 1000);
    if (step.partial !== undefined && typeof step.partial !== "boolean") fail();
    if (!Array.isArray(step.iterationPath) || !step.iterationPath.every(x => Number.isInteger(x) && x >= 1 && x <= 100)) fail();
    if (step.groups !== undefined) {
      if (!Array.isArray(step.groups) || step.groups.length > 20) fail();
      for (const rawGroup of step.groups as unknown[]) {
        const g = record(rawGroup); keys(g, ["id","name","role","round","rounds","siblingIndex","siblingCount"]);
        string(g.id, 120);
        if (g.name !== undefined) string(g.name, 200);
        if (g.role !== undefined && !["routine","section","circuit","station"].includes(String(g.role))) fail();
        for (const key of ["round","rounds","siblingIndex","siblingCount"])
          if (!Number.isInteger(g[key]) || Number(g[key]) < 0 || Number(g[key]) > 100) fail();
        if (Number(g.round) < 1 || Number(g.round) > Number(g.rounds)) fail();
      }
    }
  }
}
export function parseCheckpoint(value: unknown): CheckpointInput {
  size(value, CHECKPOINT_BYTES);
  const c = record(value); keys(c, ["schemaVersion","sessionId","source","run","uncertain"]);
  if (c.schemaVersion !== 1 || typeof c.uncertain !== "boolean") return fail();
  storageId(c.sessionId);
  if (c.source !== null) {
    const s = record(c.source); keys(s, ["id","version"]); storageId(s.id); storageVersion(s.version);
  }
  const r = record(c.run);
  keys(r, ["timeline","nodes","status","elapsedMs","lastSample","log"]);
  checkTimeline(r.timeline);
  if (r.nodes !== undefined) parseRoutineNodes(r.nodes);
  if (!["running","paused","finished"].includes(String(r.status)) || !Number.isFinite(r.elapsedMs) ||
      Number(r.elapsedMs) < 0 || Number(r.elapsedMs) > MAX_TIMER_MS || !Array.isArray(r.log) || r.log.length > 5000) fail();
  if (r.status === "running" && r.lastSample === null) fail();
  if (r.lastSample !== null) {
    const clock = record(r.lastSample); keys(clock, ["wall","monotonic","visible"]);
    if (!Number.isFinite(clock.wall) || !Number.isFinite(clock.monotonic) || typeof clock.visible !== "boolean") fail();
  }
  const eventTypes = ["started","paused","resumed","finished","reset","stepCompleted","stepSegmentEnded","roundEnded",
    "windowFinished","windowEnded","phaseChanged","countdown","stepSkipped","restExtended","exerciseReplaced",
    "steppedBack","finishRoundRequested","passedToClosure","closureSkipped","finishedEarly","planRecompiled"];
  const adjustments = new Set(["stepSkipped","restExtended","exerciseReplaced","steppedBack","finishRoundRequested",
    "passedToClosure","closureSkipped","finishedEarly","planRecompiled"]);
  const number = (value: unknown) => {
    if (!Number.isFinite(value) || Number(value) < 0 || Number(value) > MAX_TIMER_MS) fail();
  };
  const single = (value: unknown) => {
    const item = record(value);
    number(item.startMs); number(item.endMs);
    if (Number(item.endMs) <= Number(item.startMs)) fail();
    checkTimeline([{ ...item, startMs: 0, endMs: Number(item.endMs) - Number(item.startMs) }]);
  };
  const ids = (value: unknown) => {
    if (!Array.isArray(value) || value.length > 10000) fail();
    for (const id of value as unknown[]) string(id, 1000);
  };
  let lastElapsed = 0;
  for (const raw of r.log as unknown[]) {
    const e = record(raw);
    if (!eventTypes.includes(String(e.type)) || e.type === "countdown" || !Number.isFinite(e.timestamp)) fail();
    if (adjustments.has(String(e.type)) !== (e.revision !== undefined)) fail();
    switch (e.type) {
      case "started": case "paused": case "resumed": case "finished": case "reset":
        keys(e, ["type","timestamp"]); break;
      case "stepCompleted": case "stepSegmentEnded":
        keys(e, ["type","timestamp","step"]); single(e.step); break;
      case "phaseChanged":
        keys(e, ["type","timestamp","from","to"]); if (e.from !== null) single(e.from); single(e.to); break;
      case "roundEnded":
        keys(e, ["type","timestamp","circuitId","round","outcome"]); string(e.circuitId, 120);
        if (!Number.isInteger(e.round) || Number(e.round) < 1 || Number(e.round) > 100 || !["completed","partial"].includes(String(e.outcome))) fail();
        break;
      case "windowFinished":
        keys(e, ["type","timestamp","occurrenceId","elapsedBeforeConfirmationMs","remainingWindowMs","category"]);
        string(e.occurrenceId, 1000); number(e.elapsedBeforeConfirmationMs); number(e.remainingWindowMs);
        if (e.category !== "windowRemainder") fail(); break;
      case "windowEnded":
        keys(e, ["type","timestamp","occurrenceId","confirmed"]); string(e.occurrenceId, 1000);
        if (typeof e.confirmed !== "boolean") fail(); break;
      case "stepSkipped":
        keys(e, ["type","timestamp","atElapsedMs","revision","occurrenceId","elapsedInStepMs"]);
        string(e.occurrenceId, 1000); number(e.elapsedInStepMs); break;
      case "restExtended":
        keys(e, ["type","timestamp","atElapsedMs","revision","occurrenceId","addedMs"]);
        string(e.occurrenceId, 1000); number(e.addedMs); if (!e.addedMs) fail(); break;
      case "exerciseReplaced":
        keys(e, ["type","timestamp","atElapsedMs","revision","stationId","round","before","after","elapsedInStepMs"]);
        string(e.stationId, 120); number(e.elapsedInStepMs); checkNode(e.before, 0, { count: 0 }); checkNode(e.after, 0, { count: 0 });
        if (!Number.isInteger(e.round) || Number(e.round) < 1 || Number(e.round) > 100) fail(); break;
      case "steppedBack":
        keys(e, ["type","timestamp","atElapsedMs","revision","fromOccurrenceId","toOccurrenceId"]);
        string(e.fromOccurrenceId, 1000); string(e.toOccurrenceId, 1000); break;
      case "finishRoundRequested":
        keys(e, ["type","timestamp","atElapsedMs","revision","circuitId","round","skippedOccurrenceIds"]);
        string(e.circuitId, 120); ids(e.skippedOccurrenceIds);
        if (!Number.isInteger(e.round) || Number(e.round) < 1 || Number(e.round) > 100) fail(); break;
      case "passedToClosure":
        keys(e, ["type","timestamp","atElapsedMs","revision","circuitId","round","outcome","skippedOccurrenceIds"]);
        string(e.circuitId, 120); ids(e.skippedOccurrenceIds);
        if (e.outcome !== "partial" || !Number.isInteger(e.round) || Number(e.round) < 1 || Number(e.round) > 100) fail(); break;
      case "closureSkipped":
        keys(e, ["type","timestamp","atElapsedMs","revision","occurrenceIds"]); ids(e.occurrenceIds); break;
      case "finishedEarly":
        keys(e, ["type","timestamp","atElapsedMs","revision","occurrenceId","elapsedInStepMs"]);
        if (e.occurrenceId !== null) string(e.occurrenceId, 1000); number(e.elapsedInStepMs); break;
      case "planRecompiled": keys(e, ["type","timestamp","atElapsedMs","revision"]); break;
      default: fail();
    }
    if (e.revision !== undefined) {
      const revision = record(e.revision); keys(revision, ["timeline","cursorMs","returns","nodes"]);
      checkTimeline(revision.timeline);
      if (revision.nodes !== undefined) parseRoutineNodes(revision.nodes);
      const end = (revision.timeline as TimelineStep[]).at(-1)!.endMs;
      if (!Number.isFinite(revision.cursorMs) || Number(revision.cursorMs) < 0 || Number(revision.cursorMs) > end ||
          !Array.isArray(revision.returns) || revision.returns.length > 100) fail();
      for (const rawPoint of revision.returns as unknown[]) {
        const p = record(rawPoint); keys(p, ["atMs","resumeMs"]);
        if (![p.atMs,p.resumeMs].every(n => Number.isFinite(n) && Number(n) >= 0 && Number(n) <= end)) fail();
      }
      if (!Number.isFinite(e.atElapsedMs) || Number(e.atElapsedMs) < lastElapsed || Number(e.atElapsedMs) > Number(r.elapsedMs)) fail();
      lastElapsed = Number(e.atElapsedMs);
    }
  }
  return structuredClone(c) as CheckpointInput;
}
/** A recovered session never accrues time while disconnected. */
export function recoverCheckpoint(input: CheckpointInput): TimerRun {
  const checkpoint = parseCheckpoint(input);
  const run = structuredClone(checkpoint.run);
  if (run.status !== "finished") run.status = "paused";
  run.lastSample = null;
  return run;
}
