import type { TimerGroup, TimerNode } from "./simple-timer.ts";

export type EditScope = "round" | "remaining" | "all";

/** Edit one station slot. Existing patches for other slots remain intact. */
export function editStation(circuit: TimerGroup, id: string, replacement: TimerNode | null,
  round: number, scope: EditScope): TimerGroup {
  if (circuit.role !== "circuit" || !Number.isInteger(round) || round < 1 || round > circuit.repeats ||
      !circuit.children.some(child => child.id === id) || id === circuit.finalRestId ||
      (replacement !== null && replacement.id !== id)) throw new Error("Edición de estación inválida.");
  if (scope === "all" && replacement === null) {
    const children = circuit.children.filter(child => child.id !== id);
    const patches = Object.fromEntries(Object.entries(circuit.patches ?? {}).map(([key, patch]) => {
      const next = { ...patch }; delete next[id]; return [key, next];
    }).filter(([, patch]) => Object.keys(patch).length));
    return { ...circuit, children, patches };
  }
  const patches = structuredClone(circuit.patches ?? {});
  if (scope === "all") {
    for (const [key, patch] of Object.entries(patches)) {
      delete patch[id];
      if (!Object.keys(patch).length) delete patches[Number(key)];
    }
    return { ...circuit, children: circuit.children.map(child => child.id === id ? structuredClone(replacement!) : child), patches };
  }
  const last = scope === "remaining" ? circuit.repeats : round;
  for (let i = round; i <= last; i++) patches[i] = { ...patches[i], [id]: structuredClone(replacement) };
  return { ...circuit, patches };
}

/** Select a prefix for execution without changing the source template. */
export function selectCircuitRounds(circuit: TimerGroup, rounds: number): TimerGroup {
  if (circuit.role !== "circuit" || !Number.isInteger(rounds) || rounds < 1 || rounds > circuit.repeats)
    throw new Error("Cantidad de vueltas inválida.");
  return { ...structuredClone(circuit), repeats: rounds,
    patches: Object.fromEntries(Object.entries(circuit.patches ?? {}).filter(([round]) => Number(round) <= rounds)) };
}

export function stationInRound(circuit: TimerGroup, id: string, round: number): TimerNode | null {
  const base = circuit.children.find(child => child.id === id);
  if (!base || round < 1 || round > circuit.repeats) throw new Error("Estación o vuelta inválida.");
  const patch = circuit.patches?.[round];
  return patch && Object.hasOwn(patch, id) ? patch[id] : base;
}
