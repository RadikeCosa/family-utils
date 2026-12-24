import { integer, object, onlyKeys, TrainingValidationError } from "./rules.ts";
import { formatRoutineError, validateRoutine, type ExerciseStage, type PhasePresentation, type RoutineCircuit, type RoutineTimerConfig, type TimerExercise } from "./routine-timer.ts";

export function libraryText(value: unknown, label: string, max = 120, required = true): string {
  if (typeof value !== "string" || value.includes("\0") || /[\uD800-\uDFFF]/u.test(value)) throw new TrainingValidationError(`${label}: texto inválido.`);
  const text = value.trim();
  if ((required && !text) || Array.from(text).length > max) throw new TrainingValidationError(`${label}: hasta ${max} caracteres.`);
  return text;
}
export function libraryId(value: unknown): string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/.test(value)) throw new TrainingValidationError("Identidad inválida.");
  return value;
}
function list(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) throw new TrainingValidationError("Lista inválida o demasiado larga.");
  return value;
}
export function exerciseStages(value: unknown, complete = true): ExerciseStage[] {
  return list(value, 100).map(raw => {
    const stage = object(raw); onlyKeys(stage, ["durationSeconds", "instruction", "side", "rest", "presentation"]);
    if (stage.side !== undefined && stage.side !== "Derecho" && stage.side !== "Izquierdo") throw new TrainingValidationError("Lado inválido.");
    if (stage.rest !== undefined && typeof stage.rest !== "boolean") throw new TrainingValidationError("Descanso inválido.");
    return { durationSeconds: integer(stage.durationSeconds, "Segundos", 3600, complete ? 1 : 0), instruction: libraryText(stage.instruction, "Indicación", 2000, complete), ...(stage.side ? { side: stage.side as "Derecho" | "Izquierdo" } : {}), ...(stage.rest !== undefined ? { rest: stage.rest as boolean } : {}), ...(stage.presentation !== undefined ? { presentation: phasePresentation(stage.presentation) } : {}) };
  });
}
function phasePresentation(raw: unknown): PhasePresentation {
  const p = object(raw); onlyKeys(p, ["type", "label", "action", "intensity", "effortTarget", "equipment", "load"]);
  const result: PhasePresentation = {};
  if (p.type !== undefined) {
    if (typeof p.type !== "string" || !["preparation", "work", "transition", "rest", "side-change", "recovery"].includes(p.type)) throw new TrainingValidationError("Tipo de fase inválido.");
    result.type = p.type as PhasePresentation["type"];
  }
  for (const key of ["label", "action", "intensity", "equipment"] as const) if (p[key] !== undefined) result[key] = libraryText(p[key], key, 160);
  if (p.effortTarget !== undefined) {
    const e = object(p.effortTarget); onlyKeys(e, ["value", "qualifier"]);
    if (typeof e.value !== "number" || !Number.isFinite(e.value) || e.value < 1 || e.value > 10 || (e.qualifier !== "target" && e.qualifier !== "maximum")) throw new TrainingValidationError("Esfuerzo inválido.");
    result.effortTarget = { value: e.value, qualifier: e.qualifier };
  }
  if (p.load !== undefined) {
    const l = object(p.load); onlyKeys(l, ["value", "unit"]);
    if (typeof l.value !== "number" || !Number.isFinite(l.value) || l.value <= 0 || (l.unit !== "kg" && l.unit !== "lb")) throw new TrainingValidationError("Carga inválida.");
    result.load = { value: l.value, unit: l.unit };
  }
  return result;
}
export function libraryExercise(raw: unknown, complete = true): TimerExercise {
  const exercise = object(raw); onlyKeys(exercise, ["id", "name", "description", "stages", "alternativeIds"]);
  const id = libraryId(exercise.id), alternativeIds = list(exercise.alternativeIds, 100).map(libraryId);
  if (alternativeIds.includes(id) || new Set(alternativeIds).size !== alternativeIds.length) throw new TrainingValidationError("Alternativas duplicadas o al mismo ejercicio.");
  return { id, name: libraryText(exercise.name, "Ejercicio", 120, complete), description: libraryText(exercise.description, "Descripción", 2000, complete), stages: exerciseStages(exercise.stages, complete), alternativeIds };
}
export function libraryConfig(raw: unknown, complete = true): RoutineTimerConfig {
  const config = object(raw); onlyKeys(config, ["schemaVersion", "id", "name", "guidance", "warmup", "circuits", "cooldown"]);
  if (config.schemaVersion !== 2) throw new TrainingValidationError("Versión de rutina inválida.");
  function circuit(raw: unknown): RoutineCircuit {
    const value = object(raw); onlyKeys(value, ["id", "name", "blocks", "rounds"]);
    return { id: libraryId(value.id), name: libraryText(value.name, "Circuito", 120, complete), blocks: list(value.blocks, 150).map(raw => {
      const block = object(raw); onlyKeys(block, ["id", "name", "kind", "durationSeconds"]);
      if (block.kind !== "work" && block.kind !== "rest") throw new TrainingValidationError("Tipo de bloque inválido.");
      return { id: libraryId(block.id), name: libraryText(block.name, "Bloque", 80, complete), kind: block.kind, durationSeconds: integer(block.durationSeconds, "Segundos", 3600, complete ? 1 : 0) };
    }), rounds: list(value.rounds, 100).map(raw => {
      const round = object(raw); onlyKeys(round, ["id", "selections"]);
      const selections = object(round.selections);
      if (Object.keys(selections).length > 150) throw new TrainingValidationError("Demasiadas selecciones.");
      return { id: libraryId(round.id), selections: Object.fromEntries(Object.entries(selections).map(([id, raw]) => {
        libraryId(id); const selection = object(raw); onlyKeys(selection, ["exercise", "stages"]);
        return [id, { exercise: libraryExercise(selection.exercise, complete), stages: exerciseStages(selection.stages, complete) }];
      })) };
    }) };
  }
  const parsed: RoutineTimerConfig = { schemaVersion: 2, ...(config.guidance !== undefined ? { guidance: libraryText(config.guidance, "Indicaciones", 8000, false) } : {}), id: libraryId(config.id), name: libraryText(config.name, "Rutina", 120, complete), warmup: config.warmup === null ? null : circuit(config.warmup), circuits: list(config.circuits, 50).map(circuit), cooldown: config.cooldown === null ? null : circuit(config.cooldown) };
  if (complete) { const errors = validateRoutine(parsed); if (errors.length) throw new TrainingValidationError(formatRoutineError(errors[0])); }
  return parsed;
}
export type SelectionAddress = { circuitId: string; roundId: string; blockId: string; exerciseId: string };
export type PersonalRoutineNote = SelectionAddress & { text: string };
export function routineSelections(config: RoutineTimerConfig) {
  return [config.warmup, ...config.circuits, config.cooldown].filter((c): c is RoutineCircuit => c !== null).flatMap(c => c.rounds.flatMap(r => c.blocks.filter(b => b.kind === "work" && r.selections[b.id]).map(b => ({ circuitId: c.id, roundId: r.id, blockId: b.id, exerciseId: r.selections[b.id].exercise.id, selection: r.selections[b.id], label: `${c.name} · vuelta ${c.rounds.indexOf(r) + 1} · ${b.name}` }))));
}
export function selectionKey(address: SelectionAddress) { return JSON.stringify([address.circuitId, address.roundId, address.blockId, address.exerciseId]); }
export function personalNotes(value: unknown, config: RoutineTimerConfig): PersonalRoutineNote[] {
  const allowed = new Set(routineSelections(config).map(selectionKey)), keys = new Set<string>();
  return list(value, 5000).map(raw => {
    const note = object(raw); onlyKeys(note, ["circuitId", "roundId", "blockId", "exerciseId", "text"]);
    const parsed = { circuitId: libraryId(note.circuitId), roundId: libraryId(note.roundId), blockId: libraryId(note.blockId), exerciseId: libraryId(note.exerciseId), text: libraryText(note.text, "Nota personal", 2000, false) };
    const key = selectionKey(parsed);
    if (!allowed.has(key) || keys.has(key)) throw new TrainingValidationError("La nota no corresponde a una selección única de esta rutina.");
    keys.add(key); return parsed;
  });
}
export type LibraryRoutine = { id: string; config: RoutineTimerConfig; version: number; deletedAt: string | null };
export type LibraryExercise = { id: string; exercise: TimerExercise; version: number; deletedAt: string | null };
export type RoutineLibraryState = { scope: string; writable: boolean; editorEnabled?: boolean; routines: LibraryRoutine[]; exercises: LibraryExercise[]; notes: { routineId: string; version: number; notes: PersonalRoutineNote[] }[]; draft: { config: RoutineTimerConfig; sourceId: string | null; sourceVersion?: number | null; version: number } | null; recent: { id: string; config: RoutineTimerConfig; createdAt: string }[] };
export type RoutineRegistration = { sessionId: string; date: string; elapsedMs: number; effort: number | null; note?: string };
