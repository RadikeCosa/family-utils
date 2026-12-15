import type { ExerciseStage, RoutineCircuit, RoutineSelection, RoutineTimerConfig, TimerExercise } from "./routine-timer.ts";

export const SIDE_GUIDANCE = "Los tiempos por lado incluyen acomodarse, cambiar de posición y descansar si hace falta. No son trabajo continuo obligatorio. Priorizá la técnica; no hace falta completar una repetición antes del aviso.";
export const PRESS_CHANGE_GUIDANCE = "Dejá la pesa en un lugar estable antes de cambiar de rodilla y brazo. Acomodate sin apuro; el cambio está incluido en el tiempo.";
const sides = (seconds: number, pause = 0, extra = ""): ExerciseStage[] => [
  { durationSeconds: seconds, side: "Derecho", instruction: `Lado derecho. ${SIDE_GUIDANCE} ${extra}`.trim() },
  { durationSeconds: seconds, side: "Izquierdo", instruction: `Lado izquierdo. ${SIDE_GUIDANCE} ${extra}`.trim() },
  ...(pause ? [{ durationSeconds: pause, instruction: "Pausa y cambios incluidos. Descansá y acomodate sin apuro.", rest: true }] : []),
];
const exercise = (id: string, name: string, description: string, stages: ExerciseStage[] = [], alternativeIds: string[] = []): TimerExercise => ({ id, name, description, stages, alternativeIds });
const core = " Hasta 45–50 segundos efectivos. Una serie controlada y descanso sobrante, sin llegar al fallo.";
const strength = " Una serie controlada y descanso sobrante, sin llegar al fallo.";
const coordination = " Hasta 40–45 segundos efectivos; el resto del intervalo permite colocación y descanso.";
export const ROUTINE_EXERCISES: TimerExercise[] = [
  exercise("mobility", "Movilidad general", "Movilizá hombros, brazos, codos, muñecas, cadera y tobillos, con pequeñas flexiones cómodas de rodilla."),
  exercise("march", "Marchas", "Una pasada: marcha normal hacia delante y atrás; en puntas hacia delante con regreso normal; sobre talones hacia delante con regreso normal; caminata lateral sin cruzar pies. Completá el tiempo con marcha normal."),
  exercise("bike", "Bici", "La velocidad del reloj es una referencia personal, sin mínimo obligatorio ni velocidad final que alcanzar. Aumentá gradualmente, sin sprint.", [
    { durationSeconds: 45, instruction: "Ritmo medio." }, { durationSeconds: 45, instruction: "Aumentá gradualmente el ritmo, sin sprint." }, { durationSeconds: 30, instruction: "Ritmo suave." },
  ]),
  exercise("bike-easy", "Bici suave", "Pedaleá suave durante el cierre, sin aumentos de ritmo."),
  exercise("bird-dog", "Bird dog", "Sobre manos y rodillas, extendé brazo y pierna contrarios, alternando lados con sostén breve y pelvis estable." + core),
  exercise("sapo", "Sapo Pepe", "Boca arriba, flexioná el tronco y acercá talones a glúteos separando las rodillas; volvé controlado." + core),
  exercise("obliques", "Oblicuos alternados", "Acostado, acercá rodilla y codo contrario alternando lados." + core),
  exercise("reverse-crunch", "Encogimiento inverso", "Con rodillas flexionadas, acercalas y despegá suavemente la pelvis, sin impulso." + core),
  exercise("halo", "Halo con core bag", "Pasá el core bag alrededor de la cabeza, alternando sentido y manteniendo estable el tronco." + core),
  exercise("russian-twist", "Giro ruso", "Sentado algo inclinado, con pies apoyados y carga habitual, realizá el giro con movimiento controlado." + core),
  exercise("hip-extension", "Extensión de cadera de pie con apoyo", "Llevá la pierna hacia atrás sin arquear la espalda. Banda suave opcional; retirala si la fatiga altera la técnica." + strength, sides(30, 15)),
  exercise("hip-abduction", "Abducción de cadera de pie con apoyo", "Separá la pierna lateralmente sin inclinar el tronco. Banda suave opcional; retirala si la fatiga altera la técnica." + strength, sides(30, 15)),
  exercise("calf", "Elevación de talones", "Con ambos pies y apoyo firme, elevá los talones sin rebotes." + strength),
  exercise("squat-trx", "Sentadilla parcial asistida con TRX", "Usá el TRX como asistencia, sin forzar profundidad." + strength),
  exercise("rdl", "Peso muerto rumano con kettlebell", "Llevá la cadera hacia atrás, con rodillas ligeramente flexionadas y carga cerca de las piernas." + strength),
  exercise("step", "Subida al cajón", "Usá el cajón en su altura mínima, con apoyo y bajada controlada. Es una prueba: altura exacta y tolerancia pendientes de registrar. En la vuelta 6, según tolerancia de la primera prueba." + strength, sides(45)),
  exercise("push-knees", "Flexiones con rodillas apoyadas", "Realizá flexiones con rodillas apoyadas. Si molesta el apoyo, elegí la alternativa con manos sobre una superficie elevada firme." + strength, [], ["push-elevated"]),
  exercise("push-elevated", "Flexiones con apoyo elevado", "Apoyá las manos sobre una superficie elevada firme para realizar las flexiones." + strength, [], ["push-knees"]),
  exercise("row", "Remo serrucho con kettlebell", "Apoyá la mano libre en un apoyo firme y realizá el remo sin girar el tronco." + strength, sides(45)),
  exercise("press-kneeling", "Press en media rodilla", "Apoyá la rodilla del mismo lado del brazo que trabaja y el pie contrario delante; empujá arriba sin arquear la espalda. Alternativa sentado si molesta la rodilla. " + PRESS_CHANGE_GUIDANCE + strength, sides(45, 0, PRESS_CHANGE_GUIDANCE), ["press-seated"]),
  exercise("press-seated", "Press sentado", "Sentado, realizá el press unilateral con kettlebell sin arquear la espalda. Apoyá la pesa en un lugar estable antes de cambiar de brazo y acomodate sin apuro." + strength, sides(45), ["press-kneeling"]),
  exercise("curl-band", "Curl con TheraBand", "Flexioná los codos con TheraBand, sin balancear el tronco." + strength),
  exercise("hammer", "Curl martillo con mancuernas", "Realizá el curl con palmas enfrentadas." + strength),
  exercise("triceps", "Tríceps con banda en reja", "Usá la banda fijada a una reja en tu montaje habitual, con movimiento parecido a un lateral de fútbol. Esta banda no es el TRX." + strength),
  exercise("wrist-extension", "Extensión de muñecas", "Con resistencia suave y antebrazo apoyado, palma hacia abajo, elevá el dorso de la mano." + strength, sides(20, 20)),
  exercise("wrist-flexion", "Flexión de muñecas", "Con resistencia suave y antebrazo apoyado, palma hacia arriba, realizá la flexión de muñeca." + strength, sides(20, 20)),
  exercise("ladder-in-out", "Adentro–adentro–afuera–afuera", "Avanzá a lo largo de una escalera imaginaria con la secuencia adentro–adentro–afuera–afuera." + coordination),
  exercise("ladder-lateral", "Entrada/salida con avance lateral", "Al costado de la escalera imaginaria, entrá hacia delante, salí hacia atrás y desplazate lateralmente al siguiente casillero, sin girar el cuerpo." + coordination),
  exercise("balance", "Pases de cintura sobre tabla", "Realizá pases de kettlebell alrededor de la cintura sobre la tabla de propiocepción. Mantené la variante y carga habituales, sin aumentar dificultad." + coordination),
];
function selection(id: string): RoutineSelection {
  const value = ROUTINE_EXERCISES.find(item => item.id === id);
  if (!value) throw new Error(`Ejercicio inicial ausente: ${id}`);
  return { exercise: structuredClone(value), stages: structuredClone(value.stages) };
}
function once(id: string, name: string, steps: [string, number][]): RoutineCircuit {
  return { id, name, blocks: steps.map(([exerciseId, durationSeconds], i) => ({ id: `${id}-${i}`, name: ROUTINE_EXERCISES.find(item => item.id === exerciseId)!.name, kind: "work", durationSeconds })),
    rounds: [{ id: `${id}-round`, selections: Object.fromEntries(steps.map(([exerciseId], i) => [`${id}-${i}`, selection(exerciseId)])) }] };
}
const assignments = [
  ["bird-dog", "hip-extension", "squat-trx", "push-knees", "curl-band", "ladder-in-out"],
  ["sapo", "hip-abduction", "rdl", "row", "triceps", "ladder-lateral"],
  ["obliques", "calf", "step", "press-kneeling", "wrist-extension", "balance"],
  ["reverse-crunch", "hip-extension", "squat-trx", "push-knees", "hammer", "ladder-in-out"],
  ["halo", "hip-abduction", "rdl", "row", "triceps", "ladder-lateral"],
  ["russian-twist", "calf", "step", "press-kneeling", "wrist-flexion", "balance"],
];
export function strengthRoutine(): RoutineTimerConfig {
  const ids = ["core", "hips", "legs", "upper", "arms", "coordination"];
  return {
    schemaVersion: 2, id: "strength-80-v1", name: "Rutina de fuerza — 80 minutos",
    warmup: once("warmup", "Entrada en calor", [["mobility", 120], ["march", 180]]),
    circuits: [{ id: "strength", name: "Circuito de fuerza", blocks: [
      { id: "bike-a", name: "Bici", kind: "work", durationSeconds: 120 },
      { id: "core", name: "Core", kind: "work", durationSeconds: 60 },
      { id: "hips", name: "Cadera/gemelos", kind: "work", durationSeconds: 75 },
      { id: "legs", name: "Cuádriceps/isquios", kind: "work", durationSeconds: 90 },
      { id: "bike-b", name: "Bici", kind: "work", durationSeconds: 120 },
      { id: "upper", name: "Pecho/espalda/hombros", kind: "work", durationSeconds: 90 },
      { id: "arms", name: "Bíceps/tríceps/muñecas", kind: "work", durationSeconds: 60 },
      { id: "coordination", name: "Agilidad/coordinación/propiocepción", kind: "work", durationSeconds: 60 },
      { id: "rest", name: "Descanso", kind: "rest", durationSeconds: 45 },
    ], rounds: assignments.map((exercises, i) => ({ id: `strength-round-${i + 1}`, selections: {
      "bike-a": selection("bike"), "bike-b": selection("bike"), ...Object.fromEntries(ids.map((id, index) => [id, selection(exercises[index])])),
    } })) }],
    cooldown: once("cooldown", "Cierre", [["bike-easy", 180]]),
  };
}
