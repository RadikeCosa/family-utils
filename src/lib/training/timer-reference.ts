import { compileTimeline, type Intensity, type Side, type TimerGroup, type TimerNode, type TimerStep } from "./simple-timer.ts";
import { stationNode } from "./timer-station.ts";

const step = (id: string, name: string, seconds: number, kind: TimerStep["kind"] = "work"): TimerStep =>
  ({ type: "step", id, name, kind, durationMs: seconds * 1000 });
const section = (id: string, name: string, children: TimerNode[]): TimerGroup =>
  ({ type: "group", id, name, role: "section", repeats: 1, children });
const station = (id: string, block: string, exercise: string, seconds: number, side: Side = "bilateral"): TimerGroup => {
  const group = stationNode({ id, name: exercise, mode: "window", durationMs: seconds * 1000,
    details: { blockName: block, exerciseName: exercise, side } });
  return { ...group, role: "station", expectedDurationMs: seconds * 1000 };
};
function bike(id: string, segments: [number, Intensity][]): TimerGroup {
  return { type: "group", id, name: "Bici", role: "station", repeats: 1,
    expectedDurationMs: segments.reduce((sum, [seconds]) => sum + seconds * 1000, 0),
    children: segments.map(([seconds, intensity], index) => ({
      ...step("segment-" + index, "Bici", seconds), activity: "bike", intensity,
      details: { blockName: "Bici", exerciseName: "Bici", material: "Bicicleta" },
    })) };
}
function coordination(exercise: string): TimerGroup {
  const details = { blockName: "Coordinación", exerciseName: exercise };
  return { type: "group", id: "coordination", name: exercise, role: "station", repeats: 1, expectedDurationMs: 75000,
    children: [{ ...step("prepare", "Ensayo", 15, "preparation"), details },
      { ...step("practice", exercise, 45), details },
      { ...step("pause", "Pausa", 15, "rest"), details }] };
}
function withAlternative(group: TimerGroup, exercise: string, equipment: string[], side: Side = "bilateral"): TimerGroup {
  const duration = compileTimeline([group]).at(-1)!.endMs / 1000;
  const first = compileTimeline([group])[0].step;
  const alternative = station(group.id, first.details?.blockName ?? group.name ?? "", exercise, duration, side);
  return { ...group, alternatives: [{ node: alternative, objective: first.details?.blockName ?? "Movimiento",
    equipment, toleranceNote: "Si molesta el apoyo, considerar esta alternativa." }] };
}
const thursdayBike: [number, Intensity][] = [[30, "easy"], [30, "moderate"], [15, "hard"],
  [30, "moderate"], [15, "hard"], [30, "moderate"], [30, "easy"]];
const forceBike: [number, Intensity][] = [[45, "easy"], [45, "moderate"], [30, "easy"]];

function routine(id: string, name: string, children: TimerNode[], rounds: number, seconds: number): TimerGroup {
  const circuit: TimerGroup = { type: "group", id: "circuit", name: "Circuito", role: "circuit",
    repeats: rounds, children: [...children, step("rest", "Descanso", 45, "rest")],
    expectedDurationMs: seconds * 1000 };
  const result: TimerGroup = { type: "group", id, name, role: "routine", repeats: 1, children: [
    section("warmup", "Calentamiento", [step("mobility", "Movilidad", 120, "preparation"), step("march", "Marcha", 180, "preparation")]),
    circuit, section("cooldown", "Cierre", [{ ...step("bike", "Bici suave", 180), activity: "bike", intensity: "easy",
      details: { exerciseName: "Bici", material: "Bicicleta" } }]),
  ] };
  return result;
}
function referenceAlternatives(nodes: TimerNode[]): TimerNode[] {
  const options: Record<string, [string, string[], Side]> = {
    "Bird dog": ["Dead bug", ["Colchoneta"], "alternating"],
    "Dead bug": ["Bird dog", ["Colchoneta"], "alternating"],
    "Sentadilla TRX": ["Sentarse y levantarse", ["Silla firme"], "bilateral"],
    "Rumano con kettlebell": ["Bisagra con bastón", ["Bastón"], "bilateral"],
    "Rumano": ["Bisagra con bastón", ["Bastón"], "bilateral"],
    "Flexión elevada": ["Press en piso", ["Mancuernas"], "bilateral"],
    "Almeja con banda": ["Abducción acostado de lado", ["Colchoneta"], "alternating"],
    "Golpes 1–2": ["Marcha normal", [], "alternating"],
  };
  return nodes.map(node => {
    if (node.type !== "group") return node;
    const option = options[node.name ?? ""];
    return option ? withAlternative(node, ...option) : node;
  });
}
function applyRows(circuit: TimerGroup, rows: TimerNode[][]): void {
  const base = new Map(circuit.children.map(node => [node.id, JSON.stringify(node)]));
  for (let i = 1; i < rows.length; i++) {
    const patch = Object.fromEntries(rows[i].filter(node => JSON.stringify(node) !== base.get(node.id)).map(node => [node.id, node]));
    if (Object.keys(patch).length) circuit.patches = { ...circuit.patches, [i + 1]: patch };
  }
}
export function thursdayRoutine(): TimerGroup {
  const core = ["Abdominal corto", "Oblicuos alternados", "Encogimiento inverso"];
  const hip = ["Almeja con banda", "Extensión de cadera de pie", "Elevación de talones"];
  const legs = ["Sentarse y levantarse", "Bisagra con bastón", "Puente bilateral"];
  const upper = ["Remo sentado con banda", "Rotación externa con banda", "Apertura de banda"];
  const arms = ["Curl con banda", "Patada de tríceps", "Extensión de muñecas"];
  const coord = ["Golpes 1–2", "Adentro–adentro–afuera–afuera", "Tabla de equilibrio"];
  const row = (i: number): TimerNode[] => referenceAlternatives([
    bike("bike-1", thursdayBike),
    station("core", "Core", core[i % 3], 90, i % 3 === 1 ? "alternating" : "bilateral"),
    station("hip", "Cadera / gemelos", hip[i % 3], 90, i % 3 === 2 ? "bilateral" : "each"),
    station("legs", "Cuádriceps / isquios", legs[i % 3], 60),
    bike("bike-2", thursdayBike),
    station("upper", "Espalda / hombros", upper[i % 3], 60),
    station("arms", "Bíceps / tríceps / muñecas", arms[i % 3], 90, i % 3 === 0 ? "bilateral" : "each"),
    coordination(coord[i % 3]),
  ]);
  const result = routine("thursday", "Jueves", row(0), 6, 870);
  const circuit = result.children[1] as TimerGroup;
  applyRows(circuit, Array.from({ length: 6 }, (_, index) => row(index)));
  return result;
}
export function strengthARoutine(): TimerGroup {
  const rows = [
    ["Bird dog", "Abducción de pie", "Sentadilla TRX", "Flexión elevada", "Curl con banda", "Dentro–dentro–fuera–fuera"],
    ["Encogimiento inverso", "Gemelos", "Rumano con kettlebell", "Remo con banda", "Tríceps con banda", "Entrada y salida lateral"],
    ["Dead bug", "Extensión de cadera", "Sentadilla TRX", "Press en piso", "Extensión de muñeca", "Golpes 1–2"],
    ["Bird dog", "Abducción de pie", "Rumano con kettlebell", "Remo con banda", "Curl martillo", "Dentro–dentro–fuera–fuera"],
    ["Encogimiento inverso", "Gemelos", "Sentadilla TRX", "Press en piso", "Tríceps con banda", "Golpes 1–2"],
  ];
  const blocks = ["Core", "Cadera / gemelos", "Cuádriceps / isquios", "Tren superior", "Bíceps / tríceps / muñecas", "Coordinación"];
  const ids = ["core", "hip", "legs", "upper", "arms", "coordination"];
  const row = (i: number): TimerNode[] => referenceAlternatives([
    bike("bike-1", forceBike),
    ...rows[i].slice(0, 3).map((name, j) => station(ids[j], blocks[j], name, 90, j === 1 && i !== 1 ? "each" : "bilateral")),
    bike("bike-2", forceBike),
    ...rows[i].slice(3, 5).map((name, j) => station(ids[j + 3], blocks[j + 3], name, 90)),
    coordination(rows[i][5]),
  ]);
  const result = routine("strength-a", "Fuerza A", row(0), 5, 810);
  const circuit = result.children[1] as TimerGroup;
  applyRows(circuit, Array.from({ length: 5 }, (_, index) => row(index)));
  return result;
}

export function bikeOnlyRoutine(): TimerGroup {
  return { type: "group", id: "bike-only", name: "Bici sola", role: "routine", repeats: 1,
    children: [bike("bike", thursdayBike)] };
}
export function shortRoutine(): TimerGroup {
  return { type: "group", id: "short", name: "Sesión corta", role: "routine", repeats: 1,
    children: [section("warmup", "Calentamiento", [step("march", "Marcha", 300, "preparation")]),
      station("core", "Core", "Bird dog", 90, "alternating"),
      section("cooldown", "Cierre", [step("cool", "Marcha suave", 180)])] };
}
