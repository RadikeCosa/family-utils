import { BLOCK_TIMER_MAX_TOTAL_MS, createPhaseRun, tickBlockRun, type BlockPhase, type BlockRun, type BlockSnapshot } from "./block-timer.ts";

export type RoutineSide = "Derecho" | "Izquierdo";
export type ExerciseStage = { durationSeconds: number; instruction: string; side?: RoutineSide; rest?: boolean };
export type TimerExercise = { id: string; name: string; description: string; stages: ExerciseStage[]; alternativeIds: string[] };
export type RoutineSelection = { exercise: TimerExercise; stages: ExerciseStage[] };
export type RoutineBlock = { id: string; name: string; kind: "work" | "rest"; durationSeconds: number };
export type RoutineRound = { id: string; selections: Record<string, RoutineSelection> };
export type RoutineCircuit = { id: string; name: string; blocks: RoutineBlock[]; rounds: RoutineRound[]; changeSeconds?: number; omitFinalRest?: boolean };
export type RoutineTimerConfig = { schemaVersion: 2; id: string; name: string; warmup: RoutineCircuit | null; circuits: RoutineCircuit[]; cooldown: RoutineCircuit | null };
export type RoutineValidation = { circuit: string; round: number; block: string; exercise: string; message: string };
export type RoutinePhase = BlockPhase & {
  section: "warmup" | "circuit" | "cooldown"; circuitId: string; circuitName: string; rounds: number;
  roundId: string; blockId: string; exerciseId: string | null; description: string; instruction: string;
  blockStartMs: number; blockDurationMs: number; stageIndex: number;
};
export type RoutineSnapshot = BlockSnapshot & { phase: RoutinePhase | null; blockRemainingMs: number };

function sections(config: RoutineTimerConfig) {
  return [
    ...(config.warmup ? [{ circuit: config.warmup, section: "warmup" as const }] : []),
    ...config.circuits.map(circuit => ({ circuit, section: "circuit" as const })),
    ...(config.cooldown ? [{ circuit: config.cooldown, section: "cooldown" as const }] : []),
  ];
}
export function validateRoutine(config: RoutineTimerConfig): RoutineValidation[] {
  const errors: RoutineValidation[] = [];
  const add = (circuit: string, round: number, block: string, exercise: string, message: string) => errors.push({ circuit, round, block, exercise, message });
  if (config.schemaVersion !== 2 || !config.id || !config.name.trim()) add("Rutina", 0, "", "", "Completá el nombre de la rutina.");
  const parts = sections(config);
  if (!parts.length || parts.reduce((n, { circuit }) => n + circuit.blocks.length, 0) > 50) add("Rutina", 0, "", "", "Agregá entre 1 y 50 bloques en total.");
  let total = 0, hasWork = false;
  const circuitIds = new Set<string>();
  for (const { circuit, section } of parts) {
    if (!circuit.id || circuitIds.has(circuit.id) || !circuit.name.trim()) add(circuit.name, 0, "", "", "El circuito necesita nombre e identidad únicos.");
    circuitIds.add(circuit.id);
    if (!circuit.blocks.length || !circuit.rounds.length || circuit.rounds.length > 100 || (section !== "circuit" && circuit.rounds.length !== 1)) add(circuit.name, 0, "", "", "Usá 1–100 vueltas; calentamiento y cierre se ejecutan una sola vez.");
    if (circuit.changeSeconds !== undefined && (!Number.isInteger(circuit.changeSeconds) || circuit.changeSeconds < 0 || circuit.changeSeconds > 60)) add(circuit.name, 0, "", "", "El tiempo entre pasos admite 0–60 segundos.");
    if (circuit.omitFinalRest !== undefined && typeof circuit.omitFinalRest !== "boolean") add(circuit.name, 0, "", "", "Revisá el descanso final.");
    const omitted = circuit.omitFinalRest && circuit.blocks.at(-1)?.kind === "rest" ? circuit.blocks.at(-1)!.durationSeconds : 0;
    total -= omitted;
    const steps = circuit.blocks.length * circuit.rounds.length - (omitted ? 1 : 0);
    total += Math.max(0, steps - 1) * (circuit.changeSeconds ?? 0);
    const blockIds = new Set<string>(), roundIds = new Set<string>();
    for (const block of circuit.blocks) {
      if (!block.id || blockIds.has(block.id)) add(circuit.name, 0, block.name, "", "Identidad de bloque duplicada o ausente.");
      blockIds.add(block.id);
    }
    for (const [index, round] of circuit.rounds.entries()) {
      if (!round.id || roundIds.has(round.id)) add(circuit.name, index + 1, "", "", "Identidad de vuelta duplicada o ausente.");
      roundIds.add(round.id);
      for (const block of circuit.blocks) {
        const selection = round.selections[block.id], exercise = selection?.exercise.name ?? "Sin ejercicio";
        const error = (message: string) => add(circuit.name, index + 1, block.name, exercise, message);
        if (!block.name.trim() || Array.from(block.name).length > 80 || !["work", "rest"].includes(block.kind)) error("Completá el bloque: nombre de hasta 80 caracteres y tipo válido.");
        if (!Number.isInteger(block.durationSeconds) || block.durationSeconds < 1 || block.durationSeconds > 3600) error("La duración debe ser de 1 a 3600 segundos enteros.");
        total += block.durationSeconds;
        if (block.kind === "rest") continue;
        hasWork = true;
        if (!selection?.exercise.id || !exercise.trim() || !selection.exercise.description.trim()) { error("Elegí un ejercicio con nombre y descripción."); continue; }
        if (selection.stages.some(stage => !Number.isInteger(stage.durationSeconds) || stage.durationSeconds < 1 || !stage.instruction.trim() || (stage.side !== undefined && stage.side !== "Derecho" && stage.side !== "Izquierdo"))) error("Completá tiempos, indicaciones y lados de las etapas.");
        if (selection.stages.length && selection.stages.reduce((sum, stage) => sum + stage.durationSeconds, 0) !== block.durationSeconds) error("El reparto de etapas debe coincidir con la duración del bloque. Corregilo sin agregar tiempo.");
      }
    }
  }
  if (!hasWork) add("Rutina", 0, "", "", "Agregá al menos un ejercicio.");
  if (!Number.isFinite(total) || total * 1000 > BLOCK_TIMER_MAX_TOTAL_MS) add("Rutina", 0, "", "", "La rutina no puede superar cuatro horas.");
  return errors;
}
export function formatRoutineError(error: RoutineValidation) {
  return [error.circuit, error.round ? `vuelta ${error.round}` : "", error.block, error.exercise, error.message].filter(Boolean).join(" · ");
}
export function routineAlternatives(selection: RoutineSelection, catalog: TimerExercise[]) {
  return catalog.filter(exercise => selection.exercise.alternativeIds.includes(exercise.id));
}
export function replaceRoutineSelection(selection: RoutineSelection, exercise: TimerExercise): RoutineSelection {
  if (!selection.exercise.alternativeIds.includes(exercise.id)) throw new Error("Elegí una alternativa del ejercicio seleccionado.");
  return { exercise: structuredClone(exercise), stages: structuredClone(exercise.stages) };
}
export function applyRoutineStages(circuit: RoutineCircuit, exerciseId: string, stages: ExerciseStage[]): RoutineCircuit {
  const copy = structuredClone(circuit);
  for (const round of copy.rounds) for (const selection of Object.values(round.selections)) if (selection.exercise.id === exerciseId) selection.stages = structuredClone(stages);
  return copy;
}
export function generateRoutinePhases(config: RoutineTimerConfig): RoutinePhase[] {
  const errors = validateRoutine(config);
  if (errors.length) throw new Error(formatRoutineError(errors[0]));
  const phases: RoutinePhase[] = [];
  let cursor = 0;
  for (const { circuit, section } of sections(config)) for (const [roundIndex, round] of circuit.rounds.entries()) for (const [blockIndex, block] of circuit.blocks.entries()) {
    if (circuit.omitFinalRest && roundIndex === circuit.rounds.length - 1 && blockIndex === circuit.blocks.length - 1 && block.kind === "rest") continue;
    const selection = round.selections[block.id];
    if ((roundIndex || blockIndex) && circuit.changeSeconds) {
      phases.push({ kind: "change", durationMs: circuit.changeSeconds * 1000, round: roundIndex + 1, blockIndex, name: "Cambio", movement: block.name, nextName: block.name, section, circuitId: circuit.id, circuitName: circuit.name, rounds: circuit.rounds.length, roundId: round.id, blockId: block.id, exerciseId: null, description: "", instruction: "", blockStartMs: cursor, blockDurationMs: circuit.changeSeconds * 1000, stageIndex: 0 });
      cursor += circuit.changeSeconds * 1000;
    }
    const blockStartMs = cursor;
    const stages: ExerciseStage[] = block.kind === "rest" || !selection?.stages.length ? [{ durationSeconds: block.durationSeconds, instruction: block.kind === "rest" ? "Descansá y acomodate sin apuro." : "" }] : selection.stages;
    for (const [stageIndex, step] of stages.entries()) {
      const phase: RoutinePhase = {
        kind: block.kind === "rest" || step.rest ? "rest" : "work", durationMs: step.durationSeconds * 1000,
        round: roundIndex + 1, blockIndex, name: block.name, nextName: null,
        stage: section === "warmup" ? "warmup" : "exercise", group: block.name,
        movement: block.kind === "rest" ? block.name : selection.exercise.name, side: step.side,
        section, circuitId: circuit.id, circuitName: circuit.name, rounds: circuit.rounds.length, roundId: round.id, blockId: block.id,
        exerciseId: block.kind === "rest" ? null : selection.exercise.id,
        description: block.kind === "rest" ? "El descanso está incluido en la rutina." : selection.exercise.description,
        instruction: step.instruction, blockStartMs, blockDurationMs: block.durationSeconds * 1000, stageIndex,
      };
      phases.push(phase); cursor += phase.durationMs;
    }
  }
  for (let i = 0; i < phases.length; i++) phases[i].nextName = phases[i + 1]?.movement ?? null;
  return phases;
}
export function createRoutineRun(config: RoutineTimerConfig, monotonicNow: number): BlockRun {
  // Reuse the monotonic clock; this compatibility config never enters the v1 API.
  return createPhaseRun({ blocks: [], rounds: 1, changeSeconds: 0, omitFinalRest: false }, generateRoutinePhases(config), monotonicNow, true);
}
export function routineSnapshot(snapshot: BlockSnapshot): RoutineSnapshot {
  const phase = snapshot.phase as RoutinePhase | null;
  return { ...snapshot, phase, blockRemainingMs: phase ? Math.max(0, phase.blockStartMs + phase.blockDurationMs - snapshot.elapsedMs) : 0,
    // No countdown pressure before a change of position or side.
    sounds: snapshot.sounds.filter(sound => !sound.startsWith("count-")),
  };
}
export function tickRoutineRun(run: BlockRun, monotonicNow: number, wallNow: number) {
  return routineSnapshot(tickBlockRun(run, monotonicNow, wallNow));
}
