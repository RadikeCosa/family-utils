import { advanceExecution, projectExecution, stepAt } from "./timer-execution.ts";
import type { TimerEvent, TimerRun, TimelineStep } from "./simple-timer.ts";

export type SessionTimes = {
  stationMs: number; scheduledRestMs: number; includedChangeMs: number;
  additionalTransitionMs: number; windowRemainderMs: number; manualRestExtensionMs: number;
  manualPauseMs: number; unclassifiedMs: number; activeMs: number; clockMs: number; recordedMs: number;
};
export type RoundReview = { circuitId: string; round: number };
export type SessionSummary = {
  plannedRounds: number; completedRounds: RoundReview[]; partialRound: RoundReview | null;
  exit: { occurrenceId: string; name: string; elapsedInStepMs: number } | null;
  replacements: { stationId: string; round: number; before: string; after: string }[];
  skipped: string[]; times: SessionTimes;
  bike: { plannedMs: number; moderatePlannedMs: number; timedMs: number };
};
const title = (node: import("./simple-timer.ts").TimerNode): string => node.name ?? node.id;
const roundKey = (r: RoundReview) => r.circuitId + ":" + r.round;

/** Reconstruct active intervals between revisions. Replayed steps contribute elapsed
 * time, but a circuit round is counted only once. Pauses use wall timestamps. */
export function summarizeTimer(run: TimerRun): SessionSummary {
  const times: SessionTimes = { stationMs: 0, scheduledRestMs: 0, includedChangeMs: 0,
    additionalTransitionMs: 0, windowRemainderMs: 0, manualRestExtensionMs: 0,
    manualPauseMs: 0, unclassifiedMs: 0, activeMs: run.elapsedMs, clockMs: 0, recordedMs: 0 };
  const bike = { plannedMs: 0, moderatePlannedMs: 0, timedMs: 0 };
  const rounds = new Map<string, RoundReview>();
  for (const step of run.timeline) {
    const circuit = step.groups?.find(g => g.role === "circuit");
    if (circuit) { const r = { circuitId: circuit.id, round: circuit.round }; rounds.set(roundKey(r), r); }
    const duration = step.endMs - step.startMs;
    if (step.step.activity === "bike") {
      bike.plannedMs += duration;
      if (step.step.intensity === "moderate") bike.moderatePlannedMs += duration;
    }
  }
  const confirmations = new Map(run.log.filter(e => e.type === "windowFinished")
    .map(e => [e.occurrenceId, e.elapsedBeforeConfirmationMs]));
  function add(step: TimelineStep, offset: number, duration: number) {
    if (duration <= 0) return;
    const confirmed = confirmations.get(step.occurrenceId);
    const remainder = confirmed === undefined ? 0 : Math.max(0, offset + duration - Math.max(offset, confirmed));
    const normal = duration - remainder;
    times.windowRemainderMs += remainder;
    const category = step.step.timeCategory ?? (step.step.kind === "rest" ? "scheduledRest" :
      step.step.kind === "transition" ? "additionalTransition" : "station");
    // Preparation is clock time, outside recorded station and rest time.
    if (step.step.kind !== "preparation") {
      if (category === "scheduledRest") times.scheduledRestMs += normal;
      else if (category === "includedChange") times.includedChangeMs += normal;
      else if (category === "additionalTransition") times.additionalTransitionMs += normal;
      else if (category === "manualRestExtension") times.manualRestExtensionMs += normal;
      else if (category === "windowRemainder") times.windowRemainderMs += normal;
      else times.stationMs += normal;
    }
    if (step.step.activity === "bike") bike.timedMs += normal;
  }
  const prefix: TimerEvent[] = [];
  let elapsed = 0;
  function interval(until: number) {
    const delta = Math.max(0, until - elapsed);
    const execution = projectExecution(run.timeline, prefix, elapsed, run.nodes);
    const result = advanceExecution(execution.timeline, execution.cursorMs, execution.returns, delta);
    let previous = 0, current = stepAt(execution.timeline, execution.cursorMs);
    let offset = current ? execution.cursorMs - current.startMs : 0;
    for (const cross of result.crossed) {
      add(cross.step, offset, cross.offsetMs - previous);
      previous = cross.offsetMs; current = cross.to; offset = 0;
    }
    if (current && result.advancedMs > previous) add(current, offset, result.advancedMs - previous);
    elapsed = until;
  }
  let start: number | null = null, end: number | null = null, paused: number | null = null;
  const completed = new Map<string, RoundReview>();
  let partialRound: RoundReview | null = null, exit: SessionSummary["exit"] = null;
  const replacements: SessionSummary["replacements"] = [], skipped: string[] = [];
  for (const event of run.log) {
    if ("atElapsedMs" in event) interval(Math.min(run.elapsedMs, event.atElapsedMs));
    if (event.type === "started") start = event.timestamp;
    if (event.type === "paused") paused = event.timestamp;
    if (event.type === "resumed" && paused !== null) {
      times.manualPauseMs += Math.max(0, event.timestamp - paused); paused = null;
    }
    if (event.type === "finished" || event.type === "finishedEarly") end = event.timestamp;
    if (event.type === "roundEnded") {
      const r = { circuitId: event.circuitId, round: event.round };
      if (event.outcome === "completed") completed.set(roundKey(r), r);
      else partialRound = r;
    }
    if (event.type === "exerciseReplaced") replacements.push({ stationId: event.stationId, round: event.round,
      before: title(event.before), after: title(event.after) });
    if (event.type === "stepSkipped") skipped.push(event.occurrenceId);
    if (event.type === "passedToClosure" || event.type === "finishRoundRequested") skipped.push(...event.skippedOccurrenceIds);
    if (event.type === "closureSkipped") skipped.push(...event.occurrenceIds);
    if (event.type === "finishedEarly" || event.type === "passedToClosure") {
      const state = projectExecution(run.timeline, prefix, "atElapsedMs" in event ? event.atElapsedMs : elapsed, run.nodes);
      const step = stepAt(state.timeline, state.cursorMs);
      if (step) {
        exit = { occurrenceId: step.occurrenceId, name: step.step.name, elapsedInStepMs: state.cursorMs - step.startMs };
        const circuit = step.groups?.find(g => g.role === "circuit");
        if (circuit) partialRound = { circuitId: circuit.id, round: circuit.round };
      }
    }
    prefix.push(event);
  }
  interval(run.elapsedMs);
  if (paused !== null && end !== null) times.manualPauseMs += Math.max(0, end - paused);
  times.clockMs = start !== null && end !== null ? Math.max(0, end - start) : run.elapsedMs + times.manualPauseMs;
  times.unclassifiedMs = Math.max(0, times.clockMs - times.activeMs - times.manualPauseMs);
  // Included changes are already inside a station window. Add once for comparison.
  times.recordedMs = times.stationMs + times.windowRemainderMs + times.includedChangeMs + times.scheduledRestMs;
  if (partialRound && completed.has(roundKey(partialRound))) partialRound = null;
  return { plannedRounds: rounds.size, completedRounds: [...completed.values()], partialRound, exit,
    replacements, skipped: [...new Set(skipped)], times, bike };
}
