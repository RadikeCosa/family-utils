import {
  compileTimeline, MAX_TIMER_MS, sampleTimer, timerSnapshot, type ClockSample, type TimerEvent,
  type TimerGroup, type TimerNode, type TimerRun, type TimelineStep,
} from "./simple-timer.ts";
import {
  anchorAt, projectExecution, reoffset, resolveAnchor, type AdjustmentEvent, type ExecutionRevision,
} from "./timer-execution.ts";
import { editStation, stationInRound } from "./timer-routine.ts";

export type TimerAdjustment =
  | { type: "skip" | "back" | "finishRound" | "closureNow" | "skipClosure" | "finish" }
  | { type: "extendRest"; addedMs: number }
  | { type: "replace"; alternativeId: string };

function group(step: TimelineStep | null, role: "circuit" | "station") {
  return step?.groups?.find(item => item.role === role);
}
function closure(step: TimelineStep) {
  return step.groups?.some(item => item.role === "section" && item.id === "cooldown") ?? false;
}
function findGroup(nodes: readonly TimerNode[], id: string): TimerGroup | undefined {
  for (const node of nodes) {
    if (node.type !== "group") continue;
    if (node.id === id) return node;
    const found = findGroup(node.children, id);
    if (found) return found;
  }
}
function replaceGroup(nodes: readonly TimerNode[], id: string, replacement: TimerGroup): TimerNode[] {
  return nodes.map(node => node.type !== "group" ? node : node.id === id ? replacement :
    { ...node, children: replaceGroup(node.children, id, replacement) });
}
export function adjustmentOptions(run: TimerRun) {
  const snapshot = timerSnapshot(run);
  const execution = projectExecution(run.timeline, run.log, run.elapsedMs, run.nodes);
  const current = execution.timeline[snapshot.position?.timelineIndex ?? -1] ?? null;
  const circuit = group(current, "circuit"), station = group(current, "station");
  const source = circuit && execution.nodes ? findGroup(execution.nodes, circuit.id) : undefined;
  const slot = source && station ? stationInRound(source, station.id, circuit!.round) : null;
  const alternatives = slot?.type === "group" ? slot.alternatives ?? [] : [];
  return {
    rest: snapshot.current?.step.kind === "rest",
    canBack: run.log.some(event => event.type === "stepCompleted" || event.type === "windowEnded" || event.type === "stepSegmentEnded"),
    canFinishRound: !!circuit && execution.timeline.some((step, i) => i > (snapshot.position?.timelineIndex ?? -1) && closure(step)),
    hasClosure: execution.timeline.some((step, i) => i >= (snapshot.position?.timelineIndex ?? 0) && closure(step)),
    alternatives: alternatives.map(item => ({ id: item.node.id, name: item.node.name ?? item.node.id })),
  };
}

/** Apply atomically to a sampled copy. Rejected commands leave the original untouched. */
export function applyAdjustment(run: TimerRun, action: TimerAdjustment, now: ClockSample): TimerEvent[] {
  const draft = structuredClone(run);
  sampleTimer(draft, now);
  if (draft.status !== "running" && draft.status !== "paused") throw new Error("No hay una sesión activa.");
  const execution = projectExecution(draft.timeline, draft.log, draft.elapsedMs, draft.nodes);
  const snapshot = timerSnapshot(draft), position = snapshot.position;
  if (!position) throw new Error("No hay un paso actual.");
  const current = execution.timeline[position.timelineIndex];
  const circuit = group(current, "circuit"), station = group(current, "station");
  let revision: ExecutionRevision = { timeline: execution.timeline, cursorMs: execution.cursorMs,
    returns: execution.returns, ...(execution.nodes ? { nodes: execution.nodes } : {}) };
  const base = { timestamp: now.wall, atElapsedMs: draft.elapsedMs };
  let event: AdjustmentEvent;
  const remap = (timeline: TimelineStep[]) => {
    const map = (ms: number) => resolveAnchor(timeline, anchorAt(execution.timeline, ms));
    revision = { ...revision, timeline, cursorMs: map(execution.cursorMs),
      returns: execution.returns.map(point => ({ atMs: map(point.atMs), resumeMs: map(point.resumeMs) })) };
  };
  switch (action.type) {
    case "extendRest": {
      if (!snapshot.current || snapshot.current.step.kind !== "rest" || !Number.isSafeInteger(action.addedMs) ||
          action.addedMs <= 0) throw new Error("Solo se puede ampliar un descanso con una duración positiva.");
      if (draft.elapsedMs + execution.remainingTotalMs + action.addedMs > MAX_TIMER_MS)
        throw new Error("La sesión no puede superar 4 horas.");
      const extension: TimelineStep = { ...current, occurrenceId: "manual-rest:" + draft.log.length,
        partial: true, step: { type: "step", id: "manual-rest", name: "Descanso ampliado",
          kind: "rest", timeCategory: "manualRestExtension", durationMs: action.addedMs },
        startMs: 0, endMs: action.addedMs };
      const timeline = [...execution.timeline];
      timeline.splice(position.timelineIndex + 1, 0, extension);
      remap(reoffset(timeline));
      // A return at the old boundary must include the extension before resuming.
      revision.returns = execution.returns.map(point => point.atMs === current.endMs
        ? { ...revision.returns[execution.returns.indexOf(point)], atMs: current.endMs + action.addedMs }
        : revision.returns[execution.returns.indexOf(point)]);
      event = { ...base, type: "restExtended", occurrenceId: current.occurrenceId, addedMs: action.addedMs, revision };
      break;
    }
    case "skip": {
      let end = position.timelineIndex;
      while (execution.timeline[end + 1]?.step.timeCategory === "manualRestExtension") end++;
      revision.cursorMs = execution.timeline[end].endMs;
      event = { ...base, type: "stepSkipped", occurrenceId: current.occurrenceId, elapsedInStepMs: position.elapsedInStepMs, revision };
      break;
    }
    case "back": {
      const previous = [...draft.log].reverse().find(item =>
        item.type === "stepCompleted" || item.type === "windowEnded" || item.type === "stepSegmentEnded");
      const id = previous?.type === "windowEnded" ? previous.occurrenceId :
        previous && "step" in previous ? previous.step.occurrenceId : null;
      const index = execution.timeline.findIndex(step => step.occurrenceId === id);
      if (index < 0 || index >= position.timelineIndex) throw new Error("No hay un paso anterior que se pueda repetir.");
      const prior = execution.timeline[index], retryId = prior.occurrenceId + ":retry:" + draft.log.length;
      const timeline = execution.timeline.map((step, i) => i === index
        ? { ...step, occurrenceId: retryId, sourceOccurrenceId: prior.sourceOccurrenceId ?? prior.occurrenceId } : step);
      revision = { ...revision, timeline, cursorMs: prior.startMs,
        returns: [...execution.returns, { atMs: prior.endMs, resumeMs: execution.cursorMs }] };
      if (draft.elapsedMs + projectExecution(draft.timeline, [{ ...base, type: "planRecompiled", revision }], draft.elapsedMs).remainingTotalMs > MAX_TIMER_MS)
        throw new Error("La sesión no puede superar 4 horas.");
      event = { ...base, type: "steppedBack", fromOccurrenceId: current.occurrenceId, toOccurrenceId: retryId, revision };
      break;
    }
    case "replace": {
      if (!circuit || !station || !execution.nodes) throw new Error("No hay una estación reemplazable.");
      const source = findGroup(execution.nodes, circuit.id);
      const before = source && stationInRound(source, station.id, circuit.round);
      const alternative = before?.type === "group" ? before.alternatives?.find(item => item.node.id === action.alternativeId) : undefined;
      if (!source || !before || !alternative) throw new Error("La alternativa no está disponible.");
      if (draft.log.some(item => item.type === "windowFinished" && item.occurrenceId === current.occurrenceId))
        throw new Error("No se puede cambiar una ventana ya confirmada.");
      const after = { ...alternative.node, id: station.id };
      const nodes = replaceGroup(execution.nodes, circuit.id, editStation(source, station.id, after, circuit.round, "round"));
      const compiled = compileTimeline(nodes);
      const id = current.sourceOccurrenceId ?? current.occurrenceId;
      const candidate = compiled.find(step => step.occurrenceId === id);
      if (!candidate || candidate.step.kind !== current.step.kind ||
          candidate.step.details?.side !== current.step.details?.side ||
          candidate.endMs - candidate.startMs <= position.elapsedInStepMs)
        throw new Error("La alternativa elimina el paso actual, cambia su lado o no cubre el tiempo consumido.");
      const candidates = new Map(compiled.map(step => [step.occurrenceId, step]));
      const timeline = reoffset(execution.timeline.map((step, index) => {
        if (index < position.timelineIndex || !step.groups?.some(g => g.role === "circuit" && g.id === circuit.id && g.round === circuit.round) ||
            !step.groups.some(g => g.role === "station" && g.id === station.id)) return step;
        const replacement = candidates.get(step.sourceOccurrenceId ?? step.occurrenceId);
        if (!replacement) throw new Error("La alternativa elimina un paso pendiente de la estación.");
        return { ...replacement, occurrenceId: step.occurrenceId, ...(index === position.timelineIndex && position.elapsedInStepMs > 0 ? { partial: true } : {}),
          startMs: 0, endMs: replacement.endMs - replacement.startMs };
      }));
      remap(timeline);
      revision.nodes = nodes;
      if (draft.elapsedMs + projectExecution(draft.timeline, [{ ...base, type: "planRecompiled", revision }], draft.elapsedMs).remainingTotalMs > MAX_TIMER_MS)
        throw new Error("La sesión no puede superar 4 horas.");
      event = { ...base, type: "exerciseReplaced", stationId: station.id, round: circuit.round, before, after,
        elapsedInStepMs: position.elapsedInStepMs, revision };
      break;
    }
    case "finishRound": {
      const end = execution.timeline.findIndex((step, i) => i > position.timelineIndex && closure(step));
      if (!circuit || end < 0) throw new Error("No hay un cierre disponible para esta vuelta.");
      let last = position.timelineIndex;
      while (last + 1 < end && group(execution.timeline[last + 1], "circuit")?.id === circuit.id &&
        group(execution.timeline[last + 1], "circuit")?.round === circuit.round) last++;
      const removed = execution.timeline.slice(last + 1, end);
      const timeline = reoffset([...execution.timeline.slice(0, last + 1), ...execution.timeline.slice(end)]);
      remap(timeline);
      revision.returns = [];
      event = { ...base, type: "finishRoundRequested", circuitId: circuit.id, round: circuit.round,
        skippedOccurrenceIds: removed.map(step => step.occurrenceId), revision };
      break;
    }
    case "closureNow": {
      const index = execution.timeline.findIndex((step, i) => i >= position.timelineIndex && closure(step));
      if (!circuit || index < 0) throw new Error("No hay un cierre disponible desde esta vuelta.");
      revision.cursorMs = execution.timeline[index].startMs; revision.returns = [];
      event = { ...base, type: "passedToClosure", circuitId: circuit.id, round: circuit.round, outcome: "partial",
        skippedOccurrenceIds: execution.timeline.slice(position.timelineIndex, index).map(step => step.occurrenceId), revision };
      break;
    }
    case "skipClosure": {
      const removed = execution.timeline.filter(closure);
      if (!removed.length || !execution.timeline.slice(position.timelineIndex).some(closure)) throw new Error("No hay cierre pendiente.");
      const timeline = reoffset(execution.timeline.filter(step => !closure(step)));
      if (closure(current)) {
        revision = { ...revision, timeline, cursorMs: timeline.at(-1)?.endMs ?? 0, returns: [] };
        draft.status = "finished"; draft.lastSample = null;
      } else remap(timeline);
      event = { ...base, type: "closureSkipped", occurrenceIds: removed.map(step => step.occurrenceId), revision };
      break;
    }
    case "finish":
      revision.returns = [];
      event = { ...base, type: "finishedEarly", occurrenceId: current.occurrenceId,
        elapsedInStepMs: position.elapsedInStepMs, revision };
      draft.status = "finished"; draft.lastSample = null;
      break;
  }
  draft.log.push(event);
  if (action.type === "skip" && revision.cursorMs >= (revision.timeline.at(-1)?.endMs ?? 0) && !revision.returns.length) {
    draft.status = "finished"; draft.lastSample = null;
  }
  if (action.type === "skip" && circuit) {
    const after = timerSnapshot(draft);
    const nextCircuit = group(after.current, "circuit");
    if (!nextCircuit || nextCircuit.id !== circuit.id || nextCircuit.round !== circuit.round)
      draft.log.push({ type: "roundEnded", timestamp: now.wall, circuitId: circuit.id, round: circuit.round, outcome: "partial" });
  }
  if ((action.type === "closureNow" || action.type === "finish") && circuit)
    draft.log.push({ type: "roundEnded", timestamp: now.wall, circuitId: circuit.id, round: circuit.round, outcome: "partial" });
  const events: TimerEvent[] = [event];
  if (draft.status === "finished") {
    const finished: TimerEvent = { type: "finished", timestamp: now.wall };
    draft.log.push(finished); events.push(finished);
  } else {
    const after = timerSnapshot(draft);
    if (after.current && after.current.occurrenceId !== snapshot.current?.occurrenceId)
      events.push({ type: "phaseChanged", timestamp: now.wall, from: snapshot.current, to: after.current });
  }
  Object.assign(run, draft);
  return events;
}
