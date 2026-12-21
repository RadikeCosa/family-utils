import { advanceExecution, projectExecution, type AdjustmentEvent } from "./timer-execution.ts";
export type StepTimeCategory = "station" | "scheduledRest" | "includedChange" | "additionalTransition" | "windowRemainder" | "manualRestExtension";
export type StepKind = "preparation" | "work" | "rest" | "transition";
export type Intensity = "easy" | "moderate" | "hard";
export type Side = "left" | "right" | "alternating" | "bilateral" | "each";
export type FixedSide = Extract<Side, "left" | "right">;
export type NumericRange = { min: number; max: number };
export type StepDetails = {
  blockName?: string; exerciseName?: string; instruction?: string; side?: Side;
  load?: string; targetRepetitions?: NumericRange; effortReserve?: NumericRange; material?: string;
};
export type TimerStep = {
  type: "step"; id: string; name: string; kind: StepKind; durationMs: number; intensity?: Intensity;
  timeCategory?: StepTimeCategory; activity?: "bike";
  details?: StepDetails; completion?: "timed" | "repetitions";
  /** Only transition steps carry the destination side. */
  sideChange?: { to: FixedSide };
};
export type TimerGroup = {
  type: "group"; id: string; name?: string; children: TimerNode[]; repeats: number;
  role?: "routine" | "section" | "circuit" | "station";
  /** One-based rounds contain station-id patches. Null omits that station. */
  patches?: Record<number, Record<string, TimerNode | null>>;
  /** Omit this explicit rest step only on the final circuit round. */
  finalRestId?: string;
  expectedDurationMs?: number;
  alternatives?: { node: TimerGroup; objective: string; equipment: string[]; toleranceNote?: string }[];
};
export type TimerNode = TimerStep | TimerGroup;
export type TimelineGroup = {
  id: string; name?: string; role?: TimerGroup["role"]; round: number; rounds: number;
  siblingIndex: number; siblingCount: number;
};
export type TimelineStep = {
  occurrenceId: string; sourceOccurrenceId?: string; partial?: boolean; step: TimerStep; startMs: number; endMs: number; iterationPath: number[];
  groups?: TimelineGroup[];
};
export type TimerPosition = { timelineIndex: number; occurrenceId: string; elapsedInStepMs: number };
export type TimerStatus = "idle" | "running" | "paused" | "finished";
export type ClockSample = { wall: number; monotonic: number; visible: boolean };
export type TimerEvent =
  | AdjustmentEvent
  | { type: "stepSegmentEnded"; timestamp: number; step: TimelineStep }
  | { type: "roundEnded"; timestamp: number; circuitId: string; round: number; outcome: "completed" | "partial" }
  | { type: "started" | "paused" | "resumed" | "finished" | "reset"; timestamp: number }
  | { type: "stepCompleted"; timestamp: number; step: TimelineStep }
  | { type: "windowFinished"; timestamp: number; occurrenceId: string;
      elapsedBeforeConfirmationMs: number; remainingWindowMs: number; category: "windowRemainder" }
  | { type: "windowEnded"; timestamp: number; occurrenceId: string; confirmed: boolean }
  | { type: "phaseChanged"; timestamp: number; from: TimelineStep | null; to: TimelineStep }
  | { type: "countdown"; timestamp: number; seconds: 3 | 2 | 1 };
export type TimerSnapshot = {
  status: TimerStatus; routine: boolean; position: TimerPosition | null; current: TimelineStep | null;
  next: TimelineStep | null; nextWork: TimelineStep | null; remainingMs: number; elapsedMs: number; totalMs: number;
  round: number; rounds: number;
};
export type TimerRun = {
  timeline: TimelineStep[]; nodes?: TimerNode[]; status: TimerStatus; elapsedMs: number; lastSample: ClockSample | null;
  log: Exclude<TimerEvent, { type: "countdown" }>[];
};
export type TimerConfig = { workSeconds: number; restSeconds: number; preparationSeconds: number; rounds: number };
export const DEFAULT_TIMER_CONFIG: TimerConfig = { workSeconds: 60, restSeconds: 30, preparationSeconds: 5, rounds: 3 };
export const MAX_TIMER_MS = 4 * 60 * 60 * 1000;

export function validateTimerConfig(config: TimerConfig): Partial<Record<keyof TimerConfig | "total", string>> {
  const errors: Partial<Record<keyof TimerConfig | "total", string>> = {};
  const limits = { workSeconds: [1, 3600], restSeconds: [0, 3600], preparationSeconds: [0, 60], rounds: [1, 100] } as const;
  for (const key of Object.keys(limits) as (keyof TimerConfig)[]) {
    const [min, max] = limits[key];
    if (!Number.isInteger(config[key]) || config[key] < min || config[key] > max)
      errors[key] = "Ingresá un entero entre " + min + " y " + max + ".";
  }
  if (!Object.keys(errors).length &&
      (config.preparationSeconds + config.workSeconds * config.rounds + config.restSeconds * (config.rounds - 1)) * 1000 > MAX_TIMER_MS)
    errors.total = "La duración total no puede superar 4 horas.";
  return errors;
}

export function simpleSequence(config: TimerConfig): TimerNode[] {
  if (Object.keys(validateTimerConfig(config)).length) throw new Error("Configuración inválida.");
  const work: TimerStep = { type: "step", id: "work", name: "Trabajo", kind: "work", durationMs: config.workSeconds * 1000 };
  const rest: TimerStep = { type: "step", id: "rest", name: "Descanso", kind: "rest", durationMs: config.restSeconds * 1000 };
  return [
    { type: "step", id: "preparation", name: "Preparación", kind: "preparation", durationMs: config.preparationSeconds * 1000 },
    { type: "group", id: "rounds", children: [work, rest], repeats: config.rounds, finalRestId: "rest" },
  ];
}

export function validateStepMetadata(step: TimerStep): void {
  const details = step.details;
  const range = (value: NumericRange | undefined, min: number) => {
    if (value && (!Number.isInteger(value.min) || !Number.isInteger(value.max) || value.min < min || value.max < value.min))
      throw new Error("Rango de repeticiones o RIR inválido.");
  };
  range(details?.targetRepetitions, 1);
  range(details?.effortReserve, 0);
  if (details?.side && !["left", "right", "alternating", "bilateral", "each"].includes(details.side))
    throw new Error("Lado inválido.");
  if (step.completion && (step.kind !== "work" || !["timed", "repetitions"].includes(step.completion)))
    throw new Error("La confirmación de repeticiones requiere un paso de trabajo.");
  if (step.sideChange && (step.kind !== "transition" || !["left", "right"].includes(step.sideChange.to)))
    throw new Error("El cambio de lado requiere un paso de transición.");
}

export function compileTimeline(nodes: readonly TimerNode[]): TimelineStep[] {
  const result: TimelineStep[] = [];
  let offset = 0, visits = 0;
  function visit(children: readonly TimerNode[], path: (string | number)[], iterations: number[], depth: number, groups: TimelineGroup[]) {
    if (depth > 32) throw new Error("Demasiados niveles.");
    const ids = new Set<string>();
    for (const node of children) {
      if (++visits > 100000 || !node.id || ids.has(node.id)) throw new Error("Identificadores o tamaño de secuencia inválidos.");
      ids.add(node.id);
      const nodePath = [...path, node.id];
      if (node.type === "step") {
        if (!Number.isSafeInteger(node.durationMs) || node.durationMs < 0 ||
            !["preparation", "work", "rest", "transition"].includes(node.kind) ||
            node.intensity !== undefined && !["easy", "moderate", "hard"].includes(node.intensity))
          throw new Error("Paso inválido.");
        validateStepMetadata(node);
        if (!node.durationMs) continue;
        const endMs = offset + node.durationMs;
        if (!Number.isSafeInteger(endMs)) throw new Error("Duración inválida.");
        result.push({ occurrenceId: JSON.stringify(nodePath), step: { ...node }, startMs: offset, endMs, iterationPath: [...iterations], groups: [...groups] });
        offset = endMs;
      } else {
        if (!Number.isInteger(node.repeats) || node.repeats < 1 || node.repeats > 100 ||
            Object.keys(node.patches ?? {}).some(key => !/^[1-9]\d*$/.test(key) || Number(key) > node.repeats))
          throw new Error("Grupo inválido.");
        const childIds = new Set(node.children.map(child => child.id));
        if (childIds.size !== node.children.length ||
            (node.finalRestId && !node.children.some(child => child.id === node.finalRestId && child.type === "step" && child.kind === "rest")))
          throw new Error("Descanso final o identificadores inválidos.");
        for (const patch of Object.values(node.patches ?? {}))
          for (const [id, child] of Object.entries(patch))
            if (!childIds.has(id) || (child !== null && child.id !== id) || id === node.finalRestId)
              throw new Error("Parche de estación inválido.");
        for (let round = 1; round <= node.repeats; round++) {
          const patch = node.patches?.[round] ?? {};
          const merged = node.children.flatMap(child => {
            if (round === node.repeats && child.id === node.finalRestId) return [];
            const replacement = Object.hasOwn(patch, child.id) ? patch[child.id] : child;
            return replacement === null ? [] : [replacement];
          });
          const siblings = children.filter(child => child.type === "group" && child.role === node.role);
          const context: TimelineGroup = { id: node.id, ...(node.name ? { name: node.name } : {}),
            ...(node.role ? { role: node.role } : {}), round, rounds: node.repeats,
            siblingIndex: siblings.findIndex(child => child.id === node.id) + 1, siblingCount: siblings.length };
          visit(merged, [...nodePath, round], [...iterations, round], depth + 1, [...groups, context]);
        }
      }
    }
  }
  visit(nodes, [], [], 0, []);
  if (!result.length) throw new Error("La secuencia debe tener pasos con duración.");
  return result;
}

export function createTimer(timeline: readonly TimelineStep[], nodes?: readonly TimerNode[]): TimerRun {
  if (!timeline.length) throw new Error("Línea de tiempo vacía.");
  return { timeline: structuredClone([...timeline]), ...(nodes ? { nodes: structuredClone([...nodes]) } : {}), status: "idle", elapsedMs: 0, lastSample: null, log: [] };
}
/** Classify elapsed timeline time without double counting.
 * A confirmed window's remainder is windowRemainder within the station duration.
 * It is separate from scheduledRest, includedChange and additionalTransition.
 * Manual rest extensions use manualRestExtension, separately from scheduled rest.
 * Manual pauses are events outside the advancing timeline, never step categories.
 * Without confirmation effective strength work remains unknown.
 */
export function stepTimeCategory(step: TimerStep): StepTimeCategory {
  return step.timeCategory ?? (step.kind === "rest" ? "scheduledRest" :
    step.kind === "transition" ? "additionalTransition" : "station");
}
function effectiveStep(step: TimelineStep, log: TimerRun["log"]): TimelineStep {
  const confirmation = log.find(event => event.type === "windowFinished" && event.occurrenceId === step.occurrenceId);
  if (!confirmation || confirmation.type !== "windowFinished") return step;
  const startMs = step.startMs + confirmation.elapsedBeforeConfirmationMs;
  return { ...step, occurrenceId: step.occurrenceId + ":remaining", startMs,
    step: { type: "step", id: step.step.id + ":remaining", name: "Descanso de la ventana",
      kind: "rest", timeCategory: "windowRemainder", durationMs: step.endMs - startMs, details: step.step.details } };
}

export function timerSnapshot(run: TimerRun): TimerSnapshot {
  const execution = projectExecution(run.timeline, run.log, run.elapsedMs, run.nodes);
  const snapshot = projectTimer(execution.timeline, run.log, execution.cursorMs, run.status);
  const remaining = run.status === "finished" ? 0 : execution.remainingTotalMs;
  let visibleRemaining = snapshot.remainingMs;
  if (snapshot.current?.step.kind === "rest" && snapshot.position) {
    for (let i = snapshot.position.timelineIndex + 1; i < execution.timeline.length; i++) {
      const extension = execution.timeline[i];
      if (extension.step.timeCategory !== "manualRestExtension") break;
      visibleRemaining += extension.endMs - extension.startMs;
    }
  }
  const next = advanceExecution(execution.timeline, execution.cursorMs, execution.returns,
    visibleRemaining || 0);
  const nextStep = next.crossed.at(-1)?.to ?? null;
  return { ...snapshot, remainingMs: visibleRemaining, elapsedMs: run.elapsedMs, totalMs: run.elapsedMs + remaining,
    next: run.status === "finished" ? null : nextStep,
    nextWork: run.status === "finished" ? null : snapshot.nextWork };

}

export function projectTimer(timeline: readonly TimelineStep[], log: TimerRun["log"],
  elapsedMs: number, status: TimerStatus): TimerSnapshot {
  const totalMs = timeline.at(-1)!.endMs;
  const index = status === "idle" || status === "finished" ? -1 : timeline.findIndex(step => elapsedMs < step.endMs);
  const original = index >= 0 ? timeline[index] : null;
  const current = original ? effectiveStep(original, log) : null;
  return { status, routine: timeline[0].groups?.some(group => group.role === "routine") ?? false, position: original ? { timelineIndex: index, occurrenceId: original.occurrenceId, elapsedInStepMs: elapsedMs - original.startMs } : null,
    current, next: status === "finished" ? null : timeline[index + 1] ?? null,
    nextWork: status === "finished" ? null : timeline.slice(index + 1).find(step => step.step.kind === "work") ?? null,
    remainingMs: current ? current.endMs - elapsedMs : 0, elapsedMs, totalMs,
    round: current?.iterationPath[0] ?? (status === "finished" ? Math.max(1, ...timeline.map(step => step.iterationPath[0] ?? 0)) : 0),
    rounds: Math.max(1, ...timeline.map(step => step.iterationPath[0] ?? 0)) };
}
function emit(run: TimerRun, event: TimerEvent): TimerEvent {
  if (event.type !== "countdown") run.log.push(structuredClone(event));
  return event;
}
export function startTimer(run: TimerRun, now: ClockSample): TimerEvent[] {
  if (run.status !== "idle") return [];
  run.elapsedMs = 0; run.status = "running"; run.lastSample = { ...now }; run.log = [];
  return [emit(run, { type: "started", timestamp: now.wall }),
    emit(run, { type: "phaseChanged", timestamp: now.wall, from: null, to: run.timeline[0] })];
}
export function sampleTimer(run: TimerRun, now: ClockSample): TimerEvent[] {
  if (run.status !== "running" || !run.lastSample) return [];
  const previous = run.lastSample, before = timerSnapshot(run);
  const execution = projectExecution(run.timeline, run.log, run.elapsedMs, run.nodes);
  const monoDelta = now.monotonic - previous.monotonic;
  const frequent = previous.visible && now.visible && monoDelta >= 0 && monoDelta <= 2000;
  const delta = Math.max(0, frequent ? monoDelta : now.wall - previous.wall);
  const advance = advanceExecution(execution.timeline, execution.cursorMs, execution.returns, delta);
  run.elapsedMs += advance.advancedMs;
  run.lastSample = { ...now };
  const events: TimerEvent[] = [];
  for (const crossing of advance.crossed) {
    const { step, to } = crossing;
    const timestamp = now.wall - Math.max(0, delta - crossing.offsetMs);
    const effective = effectiveStep(step, run.log);
    if (step.step.completion === "repetitions") {
      const confirmed = run.log.some(event => event.type === "windowFinished" && event.occurrenceId === step.occurrenceId);
      events.push(emit(run, { type: "windowEnded", timestamp, occurrenceId: step.occurrenceId, confirmed }));
    } else if (step.partial || step.step.timeCategory === "manualRestExtension") {
      events.push(emit(run, { type: "stepSegmentEnded", timestamp, step }));
    } else events.push(emit(run, { type: "stepCompleted", timestamp, step }));
    const circuit = step.groups?.find(group => group.role === "circuit");
    const nextCircuit = to?.groups?.find(group => group.role === "circuit");
    if (circuit && (!nextCircuit || nextCircuit.id !== circuit.id || nextCircuit.round !== circuit.round)) {
      const skipped = run.log.some(event => event.type === "stepSkipped" &&
        execution.timeline.some(item => item.occurrenceId === event.occurrenceId &&
          item.groups?.some(group => group.id === circuit.id && group.round === circuit.round)));
      events.push(emit(run, { type: "roundEnded", timestamp, circuitId: circuit.id, round: circuit.round,
        outcome: skipped ? "partial" : "completed" }));
    }
    if (to && !(effective.step.kind === "rest" && to.step.timeCategory === "manualRestExtension"))
      events.push(emit(run, { type: "phaseChanged", timestamp, from: effective, to }));
  }
  if (advance.advancedMs >= execution.remainingTotalMs) {
    run.status = "finished"; run.lastSample = null;
    const finished = emit(run, { type: "finished", timestamp: now.wall - Math.max(0, delta - advance.advancedMs) });
    return [finished];
  }
  // Never replay old audio cues after a delayed sample.
  if (advance.crossed.some(({ step, to }) => to &&
      !(step.step.kind === "rest" && to.step.timeCategory === "manualRestExtension"))) {
    const after = timerSnapshot(run);
    return [{ type: "phaseChanged", timestamp: now.wall, from: before.current, to: after.current! }];
  }
  if (advance.crossed.length) return [];
  const after = timerSnapshot(run);
  const oldSecond = Math.ceil(before.remainingMs / 1000), newSecond = Math.ceil(after.remainingMs / 1000);
  if (frequent && newSecond < oldSecond && newSecond >= 1 && newSecond <= 3)
    events.push({ type: "countdown", timestamp: now.wall, seconds: newSecond as 3 | 2 | 1 });
  return events;
}

/** A manual confirmation applies only to the displayed running occurrence.
 * The scheduled side-change stays at the original boundary, allowing recovery
 * until the allocated side ends. Paused and stale confirmations are ignored.
 */
export function confirmWindow(run: TimerRun, occurrenceId: string, now: ClockSample): TimerEvent[] {
  if (run.status !== "running") return [];
  const pending = sampleTimer(run, now);
  const snapshot = timerSnapshot(run);
  if (snapshot.status !== "running" || snapshot.position?.occurrenceId !== occurrenceId ||
      !snapshot.current || snapshot.current.step.completion !== "repetitions") return pending;
  const event: TimerEvent = { type: "windowFinished", timestamp: now.wall, occurrenceId,
    elapsedBeforeConfirmationMs: snapshot.position.elapsedInStepMs, remainingWindowMs: snapshot.remainingMs,
    category: "windowRemainder" };
  emit(run, event);
  const execution = projectExecution(run.timeline, run.log, run.elapsedMs, run.nodes);
  const original = execution.timeline[snapshot.position.timelineIndex];
  const rest = effectiveStep(original, run.log);
  return [event, emit(run, { type: "phaseChanged", timestamp: now.wall, from: snapshot.current, to: rest })];
}
export function pauseTimer(run: TimerRun, now: ClockSample): TimerEvent[] {
  const events = sampleTimer(run, now);
  if (run.status === "running") { run.status = "paused"; run.lastSample = null; events.push(emit(run, { type: "paused", timestamp: now.wall })); }
  return events;
}
export function resumeTimer(run: TimerRun, now: ClockSample): TimerEvent[] {
  if (run.status !== "paused") return [];
  run.status = "running"; run.lastSample = { ...now };
  return [emit(run, { type: "resumed", timestamp: now.wall })];
}
export function resetTimer(run: TimerRun, now: ClockSample): TimerEvent[] {
  run.log = [];
  const event = emit(run, { type: "reset", timestamp: now.wall });
  run.status = "idle"; run.elapsedMs = 0; run.lastSample = null;
  return [event];
}

/** Replace the future from the same occurrence. Sample the clock before calling. */
export function recompileTimer(run: TimerRun, nodes: readonly TimerNode[]): void {
  if (run.status !== "running" && run.status !== "paused") throw new Error("No hay un paso actual.");
  const execution = projectExecution(run.timeline, run.log, run.elapsedMs, run.nodes);
  const position = timerSnapshot(run).position!;
  const compiled = compileTimeline(nodes);
  const index = compiled.findIndex(step => step.occurrenceId === position.occurrenceId);
  if (index < 0 || compiled[index].endMs - compiled[index].startMs <= position.elapsedInStepMs)
    throw new Error("La edición elimina el paso actual o su tiempo consumido.");
  const prefix = execution.timeline.slice(0, position.timelineIndex);
  let offset = prefix.at(-1)?.endMs ?? 0;
  const suffix = compiled.slice(index).map(step => {
    const duration = step.endMs - step.startMs;
    const result = { ...step, startMs: offset, endMs: offset + duration };
    offset += duration;
    return result;
  });
  const revision = { timeline: [...prefix, ...suffix], cursorMs: suffix[0].startMs + position.elapsedInStepMs,
    returns: [], nodes: structuredClone([...nodes]) };
  emit(run, { type: "planRecompiled", timestamp: run.lastSample?.wall ?? run.log.at(-1)?.timestamp ?? 0,
    atElapsedMs: run.elapsedMs, revision });
}

/** Re-anchor after deserialization in a new browser clock origin. */
export function restoreTimer(run: TimerRun, now: ClockSample): TimerEvent[] {
  if (run.status !== "running" || !run.lastSample) return [];
  run.lastSample.visible = false;
  const events = sampleTimer(run, now);
  if (run.status === "running") run.lastSample = { ...now };
  return events;
}

/** Replace the mutable engine handle with a validated, paused checkpoint. */
export function hydrateTimerRun(target: TimerRun, saved: TimerRun) {
  delete target.nodes;
  Object.assign(target, structuredClone(saved));
}
