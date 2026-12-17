import { replaceRoutineSelection, type RoutineCircuit, type RoutineTimerConfig, type TimerExercise } from "./routine-timer.ts";

export function assertSingleCircuit(config: RoutineTimerConfig) {
  if (config.circuits.length !== 1) throw new Error("Esta rutina tiene varios circuitos. Podés ejecutarla; su edición estará disponible en la próxima entrega.");
}
export function newRoutine(id = crypto.randomUUID()): RoutineTimerConfig {
  return { schemaVersion: 2, id, name: "Nueva rutina", warmup: null, cooldown: null, circuits: [newRoutinePart("Circuito")] };
}
export function newRoutinePart(name: string): RoutineCircuit { return { id: crypto.randomUUID(), name, blocks: [], rounds: [{ id: crypto.randomUUID(), selections: {} }] }; }
export function routineParts(config: RoutineTimerConfig) { return [config.warmup, ...config.circuits, config.cooldown].filter((part): part is RoutineCircuit => part !== null); }
export function editRoutinePart(config: RoutineTimerConfig, id: string, edit: (part: RoutineCircuit) => void): RoutineTimerConfig {
  const copy = structuredClone(config), part = routineParts(copy).find(item => item.id === id);
  if (!part) throw new Error("No encontramos esa parte de la rutina."); edit(part); return copy;
}
export function addRoutineBlock(config: RoutineTimerConfig, partId: string, kind: "work" | "rest", id = crypto.randomUUID()) {
  if (routineParts(config).reduce((sum, part) => sum + part.blocks.length, 0) >= 50) throw new Error("La rutina admite hasta 50 bloques en total.");
  return editRoutinePart(config, partId, part => { part.blocks.push({ id, kind, name: kind === "work" ? "Ejercicio" : "Descanso", durationSeconds: 60 }); });
}
export function removeRoutineBlock(config: RoutineTimerConfig, partId: string, blockId: string) {
  return editRoutinePart(config, partId, part => { part.blocks = part.blocks.filter(b => b.id !== blockId); for (const round of part.rounds) delete round.selections[blockId]; });
}
export function moveRoutineBlock(config: RoutineTimerConfig, partId: string, blockId: string, direction: -1 | 1) {
  return editRoutinePart(config, partId, part => { const index = part.blocks.findIndex(b => b.id === blockId), target = index + direction; if (index < 0 || target < 0 || target >= part.blocks.length) return; [part.blocks[index], part.blocks[target]] = [part.blocks[target], part.blocks[index]]; });
}
export function routineRounds(config: RoutineTimerConfig, partId: string, count: number, newId = () => crypto.randomUUID()) {
  if (!Number.isInteger(count) || count < 1 || count > 100) throw new Error("Usá entre 1 y 100 vueltas.");
  if (!config.circuits.some(part => part.id === partId) && count !== 1) throw new Error("Entrada en calor y cierre se ejecutan una sola vez.");
  return editRoutinePart(config, partId, part => {
    while (part.rounds.length < count) part.rounds.push({ id: newId(), selections: structuredClone(part.rounds.at(-1)?.selections ?? {}) });
    part.rounds = part.rounds.slice(0, count);
  });
}
export function chooseRoutineExercise(config: RoutineTimerConfig, partId: string, roundId: string, blockId: string, exercise: TimerExercise) {
  return editRoutinePart(config, partId, part => {
    const round = part.rounds.find(item => item.id === roundId), block = part.blocks.find(item => item.id === blockId);
    if (!round || block?.kind !== "work") throw new Error("Elegí una vuelta y un bloque de ejercicio.");
    const previous = round.selections[blockId];
    round.selections[blockId] = previous ? replaceRoutineSelection(previous, exercise) : { exercise: structuredClone(exercise), stages: structuredClone(exercise.stages) };
  });
}
export function routineTotalSeconds(config: RoutineTimerConfig) { return routineParts(config).reduce((sum, part) => sum + part.blocks.reduce((n, block) => n + block.durationSeconds, 0) * part.rounds.length - (part.omitFinalRest && part.blocks.at(-1)?.kind === "rest" ? part.blocks.at(-1)!.durationSeconds : 0) + Math.max(0, part.blocks.length * part.rounds.length - (part.omitFinalRest && part.blocks.at(-1)?.kind === "rest" ? 1 : 0) - 1) * (part.changeSeconds ?? 0), 0); }
