import { libraryConfig } from "./routine-library.ts";
import { object, onlyKeys, integer, TrainingValidationError } from "./rules.ts";
import type { RoutineCircuit, RoutineTimerConfig } from "./routine-timer.ts";
import { validateRoutine, formatRoutineError } from "./routine-timer.ts";
import { routineRounds } from "./routine-editor.ts";
import type { BlockTimerDraftConfig } from "./timer-config.ts";
export type TimerVisibility = "personal" | "family";
export function unifiedConfig(raw: unknown, complete = true): RoutineTimerConfig {
  const value = object(raw); onlyKeys(value, ["schemaVersion", "id", "name", "warmup", "circuits", "cooldown"]);
  const extras = new Map<string, { changeSeconds?: number; omitFinalRest?: boolean }>();
  function part(raw: unknown) {
    if (raw === null) return null;
    const p = object(raw); onlyKeys(p, ["id", "name", "blocks", "rounds", "changeSeconds", "omitFinalRest"]);
    if (p.omitFinalRest !== undefined && typeof p.omitFinalRest !== "boolean") throw new TrainingValidationError("Descanso final inválido.");
    extras.set(String(p.id), { ...(p.changeSeconds === undefined ? {} : { changeSeconds: integer(p.changeSeconds, "Cambio", 60, complete ? 0 : -1) }), ...(p.omitFinalRest === undefined ? {} : { omitFinalRest: p.omitFinalRest as boolean }) });
    const { changeSeconds: _change, omitFinalRest: _omit, ...base } = p; void _change; void _omit;
    return base;
  }
  if (!Array.isArray(value.circuits)) throw new TrainingValidationError("Agregá un bloque.");
  const config = libraryConfig({ ...value, circuits: value.circuits.map(part), warmup: part(value.warmup), cooldown: part(value.cooldown) }, false);
  for (const p of [config.warmup, ...config.circuits, config.cooldown]) if (p) Object.assign(p, extras.get(p.id));
  if (complete) { const errors = validateRoutine(config); if (errors.length) throw new TrainingValidationError(formatRoutineError(errors[0])); }
  return config;
}
export function simplePart(name = "Bloque", id = crypto.randomUUID()): RoutineCircuit {
  return { id, name, blocks: [], rounds: [{ id: crypto.randomUUID(), selections: {} }] };
}
export function addSimpleStep(part: RoutineCircuit, kind: "work" | "rest"): RoutineCircuit {
  const copy = structuredClone(part), id = crypto.randomUUID(), name = kind === "work" ? "Ejercicio" : "Descanso";
  copy.blocks.push({ id, name, kind, durationSeconds: 60 });
  if (kind === "work") for (const round of copy.rounds) round.selections[id] = { exercise: { id: crypto.randomUUID(), name, description: name, stages: [], alternativeIds: [] }, stages: [] };
  return copy;
}
export function newUnifiedTimer(): RoutineTimerConfig {
  return { schemaVersion: 2, id: crypto.randomUUID(), name: "Nuevo temporizador", warmup: null, cooldown: null, circuits: [addSimpleStep(simplePart(), "work")] };
}
export function clonePart(part: RoutineCircuit): RoutineCircuit {
  const ids = new Map(part.blocks.map(b => [b.id, crypto.randomUUID()]));
  return { ...structuredClone(part), id: crypto.randomUUID(), blocks: part.blocks.map(b => ({ ...b, id: ids.get(b.id)! })), rounds: part.rounds.map(r => ({ id: crypto.randomUUID(), selections: Object.fromEntries(Object.entries(r.selections).map(([id, selection]) => [ids.get(id)!, structuredClone(selection)])) })) };
}
export function legacyTimerConfig(config: BlockTimerDraftConfig, id: string, name: string): RoutineTimerConfig {
  const part: RoutineCircuit = { id: `${id}-block`, name: "Bloque", blocks: config.blocks.map((b, i) => ({ ...b, id: `${id}-step-${i}`, durationSeconds: b.durationSeconds ?? 0 })), rounds: [], changeSeconds: config.changeSeconds ?? -1, omitFinalRest: config.omitFinalRest };
  part.rounds = Array.from({ length: config.rounds ?? 0 }, (_, i) => ({ id: `${id}-round-${i}`, selections: Object.fromEntries(part.blocks.filter(b => b.kind === "work").map(b => [b.id, { exercise: { id: b.id, name: b.name, description: b.name, stages: [], alternativeIds: [] }, stages: [] }])) }));
  return { schemaVersion: 2, id, name, warmup: null, cooldown: null, circuits: [part] };
}

/** Repair an incomplete legacy draft only after the user chooses its round count. */
export function unifiedRounds(config: RoutineTimerConfig, partId: string, count: number) {
  const next = routineRounds(config, partId, count), part = next.circuits.find(p => p.id === partId);
  if (part) for (const round of part.rounds) for (const block of part.blocks) if (block.kind === "work" && !round.selections[block.id]) round.selections[block.id] = { exercise: { id: crypto.randomUUID(), name: block.name, description: block.name, stages: [], alternativeIds: [] }, stages: [] };
  return next;
}
