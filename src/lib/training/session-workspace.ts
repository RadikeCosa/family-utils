import type { TimerExercise, RoutineTimerConfig, RoutineCircuit, ExerciseStage, PhasePresentation } from "./routine-timer.ts";
import { libraryConfig } from "./routine-library.ts";

export const CATEGORIES: Record<string, string> = { ZM: "Zona media", AG: "Fuerza antigravitatoria", TR: "Tracción", EM: "Empuje", D: "Dinámicos sin impacto", CO: "Coordinación", EQ: "Equilibrio y control", PI: "Piernas y cadera", ES: "Escápula y hombro", BR: "Brazos y antebrazo", BI: "Bicicleta" };
export function category(id: string) { return CATEGORIES[id.match(/^[A-Z]+(?=\d)/)?.[0] ?? ""] ?? "Otros"; }
const normalize = (s: string) => s.toLocaleLowerCase("es").normalize("NFD").replace(/\p{M}/gu, "").trim();
function importedPresentation(label: string, exercise: string): PhasePresentation {
  const key = normalize(label);
  const types: Record<string, PhasePresentation["type"]> = {
    preparacion: "preparation", trabajo: "work", transicion: "transition",
    pausa: "rest", descanso: "rest", "cambio de lado": "side-change", "pausa y cambio": "side-change",
    "recuperacion activa": "recovery",
  };
  const type = types[key];
  const bike = /^bici(?:cleta)?(?:\s|$)/.test(normalize(exercise));
  return { label, ...(type ? { type } : {}), ...(bike && (!type || type === "recovery") ? { intensity: label } : {}),
    ...(!bike && !type && !["derecho", "derecha", "izquierdo", "izquierda"].includes(key) ? { action: label } : {}) };
}
export function blankSession(id: string): RoutineTimerConfig {
  return { schemaVersion: 2, id, name: "Nueva sesión", warmup: null, circuits: [], cooldown: null };
}
export function importSession(raw: unknown, catalog: TimerExercise[], id: string): RoutineTimerConfig {
  if (!raw || typeof raw !== "object") throw new Error("JSON inválido.");
  const data = raw as Record<string, unknown>;
  if (data.schemaVersion === 2) return libraryConfig({ ...data, id });
  const config = blankSession(id);
  if (Array.isArray(data.indicaciones)) config.guidance = data.indicaciones.filter((v): v is string => typeof v === "string").join("\n");
  config.name = typeof data.nombre === "string" ? data.nombre.slice(0, 120) : "Sesión importada";
  type Station = { etapa?: string; ejercicio?: string; codigo?: string; indicacion?: string; duracion_s?: number; inicio_s?: number; descanso_s?: number; fases?: { fase: string; segundos: number }[] };
  function addSection(name: string, stations: Station[], rounds = 1) {
    if (!Array.isArray(stations) || !Number.isInteger(rounds) || rounds < 1 || rounds > 100) throw new Error("Bloque inválido.");
    const n = config.circuits.length, circuit: RoutineCircuit = { id: `c${n}`, name: name.slice(0, 120), blocks: [], rounds: [] };
    const selections: RoutineCircuit["rounds"][number]["selections"] = {};
    stations.forEach((station, i) => {
      const blockId = `b${i}`, rest = station.descanso_s !== undefined || normalize(station.ejercicio ?? "") === "descanso";
      const duration = station.descanso_s ?? station.duracion_s ?? station.fases?.reduce((sum, f) => sum + f.segundos, 0);
      if (!Number.isInteger(duration) || !duration || duration < 1) throw new Error(`Duración inválida en ${i + 1}.`);
      const title = station.ejercicio ?? (rest ? "Descanso" : station.codigo);
      if (!title) throw new Error("Falta el ejercicio.");
      circuit.blocks.push({ id: blockId, name: title.slice(0, 80), kind: rest ? "rest" : "work", durationSeconds: duration });
      if (rest) return;
      const found = catalog.find(e => e.id === station.codigo || normalize(e.name) === normalize(title));
      const exercise: TimerExercise = found ? { ...found, description: station.indicacion || found.description } : { id: `${id.slice(0, 75)}-e${n}-${i}`, name: title.slice(0, 120), description: station.indicacion || title, stages: [], alternativeIds: [] };
      const stages: ExerciseStage[] = (station.fases ?? []).map(f => {
        if (typeof f.fase !== "string" || !f.fase.trim()) throw new Error("Fase inválida.");
        const side = normalize(f.fase);
        return { durationSeconds: f.segundos, instruction: station.indicacion || f.fase,
          presentation: importedPresentation(f.fase, title),
          ...(/^(Pausa|Descanso)/i.test(f.fase) ? { rest: true } : {}),
          ...(side === "derecho" || side === "derecha" ? { side: "Derecho" as const } : side === "izquierdo" || side === "izquierda" ? { side: "Izquierdo" as const } : {}) };
      });
      selections[blockId] = { exercise: structuredClone(exercise), stages };
    });
    for (let r = 0; r < rounds; r++) circuit.rounds.push({ id: `r${r}`, selections: structuredClone(selections) });
    config.circuits.push(circuit);
  }
  if (Array.isArray(data.estaciones)) {
    const stations = data.estaciones as Station[];
    let group: Station[] = [], name = "", cursor = 0;
    for (const station of stations) {
      if (station.inicio_s !== undefined && station.inicio_s !== cursor) throw new Error("Los tiempos de inicio no son consecutivos.");
      cursor += station.duracion_s ?? 0;
      if (group.length && station.etapa !== name) { addSection(name, group); group = []; }
      name = station.etapa || "Sesión"; group.push(station);
    }
    if (group.length) addSection(name, group);
    if (data.duracion_s !== undefined && cursor !== data.duracion_s) throw new Error("La duración total no coincide.");
  } else if (Array.isArray(data.bloques)) {
    for (const rawBlock of data.bloques) {
      const b = rawBlock as { nombre: string; ejercicios: Station[]; vueltas?: number };
      if (!Array.isArray(b.ejercicios)) throw new Error("Faltan ejercicios.");
      addSection(b.nombre, b.ejercicios, b.vueltas);
    }
  } else throw new Error("Formato de sesión desconocido.");
  return libraryConfig(config);
}
export function exportSession(config: RoutineTimerConfig) { return JSON.stringify(config, null, 2); }
