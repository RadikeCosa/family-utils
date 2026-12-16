import { replaceRoutineSelection, type RoutineCircuit, type RoutineTimerConfig, type TimerExercise } from "./routine-timer.ts";

export function assertRoutineCircuits(config: RoutineTimerConfig) {
  if (!config.circuits.length) throw new Error("Agregá al menos un circuito.");
}
export function addRoutineCircuit(config: RoutineTimerConfig): RoutineTimerConfig {
  if (config.circuits.length >= 50) throw new Error("La rutina admite hasta 50 circuitos.");
  const copy = structuredClone(config);
  copy.circuits.push(newRoutinePart(`Circuito ${copy.circuits.length + 1}`));
  return copy;
}
export function duplicateRoutineCircuit(config: RoutineTimerConfig, id: string, newId = () => crypto.randomUUID()): RoutineTimerConfig {
  const copy = structuredClone(config), index = copy.circuits.findIndex(c => c.id === id);
  if (index < 0) throw new Error("Circuito inexistente.");
  const source = copy.circuits[index];
  if (routineParts(copy).reduce((n, c) => n + c.blocks.length, 0) + source.blocks.length > 50 || copy.circuits.length >= 50) throw new Error("La copia supera el límite de bloques o circuitos.");
  const blockIds = new Map(source.blocks.map(b => [b.id, newId()]));
  const duplicate: RoutineCircuit = { ...source, id: newId(), name: (source.name + " (copia)").slice(0, 120),
    blocks: source.blocks.map(b => ({ ...b, id: blockIds.get(b.id)! })),
    rounds: source.rounds.map(r => ({ id: newId(), selections: Object.fromEntries(Object.entries(r.selections).filter(([key]) => blockIds.has(key)).map(([key, value]) => [blockIds.get(key)!, structuredClone(value)])) })) };
  copy.circuits.splice(index + 1, 0, duplicate);
  return copy;
}
export function removeRoutineCircuit(config: RoutineTimerConfig, id: string): RoutineTimerConfig {
  if (config.circuits.length <= 1) throw new Error("Conservá al menos un circuito.");
  const copy = structuredClone(config);
  copy.circuits = copy.circuits.filter(c => c.id !== id);
  return copy;
}
export function moveRoutineCircuit(config: RoutineTimerConfig, id: string, direction: -1 | 1): RoutineTimerConfig {
  const copy = structuredClone(config), index = copy.circuits.findIndex(c => c.id === id), target = index + direction;
  if (index >= 0 && target >= 0 && target < copy.circuits.length) [copy.circuits[index], copy.circuits[target]] = [copy.circuits[target], copy.circuits[index]];
  return copy;
}
export function newRoutine(id = crypto.randomUUID()): RoutineTimerConfig {
  return { schemaVersion: 2, id, name: "Nueva rutina", warmup: null, cooldown: null, circuits: [newRoutinePart("Circuito")] };
}
export function newRoutinePart(name: string): RoutineCircuit { return { id: crypto.randomUUID(), name, blocks: [], rounds: [{ id: crypto.randomUUID(), selections: {} }] }; }
export function routineParts(config: RoutineTimerConfig) { return [config.warmup, ...config.circuits, config.cooldown].filter((part): part is RoutineCircuit => part !== null); }
export function editRoutinePart(config: RoutineTimerConfig, id: string, edit: (part: RoutineCircuit) => void): RoutineTimerConfig {
  assertRoutineCircuits(config); const copy = structuredClone(config), part = routineParts(copy).find(item => item.id === id);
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
  if (!config.circuits.some(c => c.id === partId) && count !== 1) throw new Error("Entrada en calor y cierre se ejecutan una sola vez.");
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
export function routineTotalSeconds(config: RoutineTimerConfig) { return routineParts(config).reduce((sum, part) => sum + part.blocks.reduce((n, block) => n + block.durationSeconds, 0) * part.rounds.length, 0); }
