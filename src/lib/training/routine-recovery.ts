import { diaryDate } from "./diary.ts";
import { personalNotes, libraryId, type PersonalRoutineNote, type RoutineRegistration } from "./routine-library.ts";
import { createRoutineRun, routineSnapshot, validateRoutine, type RoutineSnapshot, type RoutineTimerConfig, type ExerciseStage, type RoutineCircuit } from "./routine-timer.ts";
import { tickBlockRun, type BlockRun } from "./block-timer.ts";

export const ROUTINE_RECOVERY_PREFIX = "family-training-routine:v2:";
export const ROUTINE_RECOVERY_KEY = `${ROUTINE_RECOVERY_PREFIX}session`;
export type RoutineCheckpoint = {
  version: 2; scope: string; sessionId: string; config: RoutineTimerConfig;
  library?: { sourceId: string | null; notes: PersonalRoutineNote[]; persisted?: boolean }; registration?: RoutineRegistration; registeredEntryId?: string;
  elapsedMs: number; firstWorkAt: number | null; pausedMs: number; status: "run" | "summary";
};
type StorageReader = Pick<Storage, "getItem" | "removeItem">;
type StorageWriter = Pick<Storage, "setItem">;
function record(value: unknown): value is Record<string, unknown> { return value !== null && typeof value === "object" && !Array.isArray(value); }
function stages(value: unknown): boolean {
  return Array.isArray(value) && value.length <= 100 && value.every(stage => record(stage) && Number.isInteger(stage.durationSeconds) && typeof stage.instruction === "string" && stage.instruction.length <= 2000 && (stage.side === undefined || stage.side === "Derecho" || stage.side === "Izquierdo") && (stage.rest === undefined || typeof stage.rest === "boolean"));
}
function validConfig(value: unknown): value is RoutineTimerConfig {
  if (!record(value) || value.schemaVersion !== 2 || typeof value.id !== "string" || typeof value.name !== "string" || !Array.isArray(value.circuits) || value.circuits.length > 50) return false;
  const circuits = [...value.circuits, ...[value.warmup, value.cooldown].filter(item => item !== null)];
  for (const circuit of circuits) {
    if (!record(circuit) || typeof circuit.id !== "string" || typeof circuit.name !== "string" || !Array.isArray(circuit.blocks) || circuit.blocks.length > 50 || !Array.isArray(circuit.rounds) || circuit.rounds.length > 100) return false;
    if (!circuit.blocks.every(block => record(block) && typeof block.id === "string" && typeof block.name === "string" && typeof block.durationSeconds === "number" && (block.kind === "work" || block.kind === "rest"))) return false;
    for (const round of circuit.rounds) {
      if (!record(round) || typeof round.id !== "string" || !record(round.selections)) return false;
      for (const selection of Object.values(round.selections)) {
        if (!record(selection) || !record(selection.exercise) || !stages(selection.stages)) return false;
        const exercise = selection.exercise;
        if (typeof exercise.id !== "string" || typeof exercise.name !== "string" || typeof exercise.description !== "string" || !stages(exercise.stages) || !Array.isArray(exercise.alternativeIds) || !exercise.alternativeIds.every(id => typeof id === "string")) return false;
      }
    }
  }
  return validateRoutine(value as RoutineTimerConfig).length === 0;
}
function cleanConfig(config: RoutineTimerConfig): RoutineTimerConfig {
  const cleanStages = (value: ExerciseStage[]) => value.map(stage => ({ durationSeconds: stage.durationSeconds, instruction: stage.instruction, ...(stage.side ? { side: stage.side } : {}), ...(stage.rest === undefined ? {} : { rest: stage.rest }) }));
  const cleanCircuit = (circuit: RoutineCircuit): RoutineCircuit => ({
    id: circuit.id, name: circuit.name, ...(circuit.changeSeconds === undefined ? {} : { changeSeconds: circuit.changeSeconds }), ...(circuit.omitFinalRest === undefined ? {} : { omitFinalRest: circuit.omitFinalRest }),
    blocks: circuit.blocks.map(block => ({ id: block.id, name: block.name, kind: block.kind, durationSeconds: block.durationSeconds })),
    rounds: circuit.rounds.map(round => ({ id: round.id, selections: Object.fromEntries(Object.entries(round.selections).map(([id, selection]) => [id, {
      exercise: { id: selection.exercise.id, name: selection.exercise.name, description: selection.exercise.description, alternativeIds: [...selection.exercise.alternativeIds], stages: cleanStages(selection.exercise.stages) },
      stages: cleanStages(selection.stages),
    }])) })),
  });
  return { schemaVersion: 2, id: config.id, name: config.name, warmup: config.warmup ? cleanCircuit(config.warmup) : null, circuits: config.circuits.map(cleanCircuit), cooldown: config.cooldown ? cleanCircuit(config.cooldown) : null };
}
export function clearRoutineRecovery(storage?: Pick<Storage, "removeItem">) {
  try { (storage ?? window.localStorage).removeItem(ROUTINE_RECOVERY_KEY); } catch { /* The UI reports storage failure when starting a session. */ }
}
export function pruneRoutineRecovery(scope: string | null) {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(ROUTINE_RECOVERY_KEY);
    if (raw && (!scope || JSON.parse(raw).scope !== scope)) clearRoutineRecovery();
  } catch { clearRoutineRecovery(); }
}
export function readRoutineCheckpoint(storage: StorageReader, scope: string): RoutineCheckpoint | null {
  try {
    const raw = storage.getItem(ROUTINE_RECOVERY_KEY);
    if (!raw) return null;
    if (raw.length > 1024 * 1024) throw new Error("Recovery too large");
    const value: unknown = JSON.parse(raw);
    if (!record(value) || value.version !== 2 || value.scope !== scope || typeof value.sessionId !== "string" || !/^[0-9a-f-]{36}$/i.test(value.sessionId) || !validConfig(value.config)) throw new Error("Invalid recovery");
    if (typeof value.elapsedMs !== "number" || !Number.isFinite(value.elapsedMs) || value.elapsedMs < 0 || typeof value.pausedMs !== "number" || !Number.isFinite(value.pausedMs) || value.pausedMs < 0 || (value.firstWorkAt !== null && (typeof value.firstWorkAt !== "number" || !Number.isFinite(value.firstWorkAt))) || (value.status !== "run" && value.status !== "summary")) throw new Error("Invalid position");
    const total = createRoutineRun(value.config, 0).phases.reduce((n, phase) => n + phase.durationMs, 0);
    if (value.elapsedMs > total) throw new Error("Position outside routine");
    const extra: Pick<RoutineCheckpoint, "library" | "registration" | "registeredEntryId"> = {};
    if (value.library !== undefined) {
      if (!record(value.library)) throw new Error("Invalid personal session");
      if (value.library.persisted !== undefined && typeof value.library.persisted !== "boolean") throw new Error("Invalid session persistence");
      extra.library = { ...(value.library.persisted === undefined ? {} : { persisted: value.library.persisted }), sourceId: value.library.sourceId === null ? null : libraryId(value.library.sourceId), notes: personalNotes(value.library.notes, value.config) };
    }
    if (value.registration !== undefined) {
      if (!extra.library || value.status !== "summary") throw new Error("Pending registration outside personal summary");
      const r = value.registration;
      if (!record(r) || r.sessionId !== value.sessionId || typeof r.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || !Number.isSafeInteger(r.elapsedMs) || Number(r.elapsedMs) < 1 || Number(r.elapsedMs) > total || Number(r.elapsedMs) !== Math.round(value.elapsedMs) || (r.effort !== null && (!Number.isInteger(r.effort) || Number(r.effort) < 1 || Number(r.effort) > 10))) throw new Error("Invalid pending registration");
      extra.registration = { sessionId: value.sessionId, date: diaryDate(r.date), elapsedMs: Number(r.elapsedMs), effort: r.effort as number | null };
    }
    if (value.registeredEntryId !== undefined) {
      if (typeof value.registeredEntryId !== "string" || !/^[0-9a-f-]{36}$/i.test(value.registeredEntryId)) throw new Error("Invalid receipt");
      extra.registeredEntryId = value.registeredEntryId;
    }
    // Only explicit v2 fields are restored. Notes outside the personal envelope are discarded.
    return { version: 2, scope, ...extra, sessionId: value.sessionId, config: cleanConfig(value.config), elapsedMs: value.elapsedMs, pausedMs: value.pausedMs, firstWorkAt: value.firstWorkAt, status: value.status } as RoutineCheckpoint;
  } catch { clearRoutineRecovery(storage); return null; }
}
export function writeRoutineCheckpoint(storage: StorageWriter, checkpoint: RoutineCheckpoint): boolean {
  try { storage.setItem(ROUTINE_RECOVERY_KEY, JSON.stringify(checkpoint)); return true; } catch { return false; }
}
export function checkpointRoutine(scope: string, sessionId: string, config: RoutineTimerConfig, run: BlockRun, status: RoutineCheckpoint["status"], monotonicNow?: number): RoutineCheckpoint {
  return { version: 2, scope, sessionId, config: structuredClone(config), elapsedMs: run.elapsedMs, pausedMs: run.pausedMs + (run.paused && run.pausedAtMono !== null && monotonicNow !== undefined ? Math.max(0, monotonicNow - run.pausedAtMono) : 0), firstWorkAt: run.firstWorkAt, status };
}
export function restoreRoutineRun(checkpoint: RoutineCheckpoint, monotonicNow: number): { run: BlockRun; snapshot: RoutineSnapshot } {
  const run = createRoutineRun(checkpoint.config, monotonicNow);
  run.elapsedMs = checkpoint.elapsedMs; run.anchorElapsedMs = checkpoint.elapsedMs;
  run.pausedMs = checkpoint.pausedMs; run.firstWorkAt = checkpoint.firstWorkAt;
  run.paused = true; run.anchorMono = null; run.pausedAtMono = null;
  run.complete = run.elapsedMs === run.phases.reduce((n, phase) => n + phase.durationMs, 0);
  run.pausedAtMono = checkpoint.status === "run" && !run.complete ? monotonicNow : null;
  // Recompute accounting from the frozen timeline; never accrue wall time while away.
  let cursor = 0;
  for (const phase of run.phases) {
    const consumed = Math.max(0, Math.min(phase.durationMs, run.elapsedMs - cursor));
    if (phase.kind === "work") run.workMs += consumed;
    else if (phase.kind === "rest") run.restMs += consumed;
    else run.changeMs += consumed;
    cursor += phase.durationMs;
  }
  const snapshot = routineSnapshot(tickBlockRun(run, monotonicNow, 0));
  run.lastSoundPhaseIndex = snapshot.phaseIndex;
  return { run, snapshot };
}
