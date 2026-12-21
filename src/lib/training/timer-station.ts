import {
  compileTimeline, MAX_TIMER_MS, validateStepMetadata,
  type FixedSide, type Intensity, type StepDetails, type TimerGroup, type TimerNode, type TimerStep,
} from "./simple-timer.ts";

type StationBase = { id: string; name: string; details?: StepDetails; intensity?: Intensity };
export type StationDraft = StationBase & (
  | { mode: "timed"; durationMs: number }
  | { mode: "window"; durationMs: number }
  | { mode: "sides"; durationMs: number; changeMs: number; firstSide: FixedSide; window?: boolean }
  | { mode: "intervals"; leadMs: number; workMs: number; restMs: number; cycles: number }
);

function positive(ms: number) {
  if (!Number.isSafeInteger(ms) || ms <= 0) throw new Error("La duración debe ser positiva.");
}

/** Produce an ordinary group that can later be embedded in a routine. */
export function stationNode(draft: StationDraft): TimerGroup {
  if (!draft.id.trim() || !draft.name.trim()) throw new Error("La estación necesita un nombre.");
  const make = (id: string, durationMs: number, extra: Partial<TimerStep> = {}): TimerStep => {
    positive(durationMs);
    const step: TimerStep = { type: "step", id, name: draft.name, kind: "work", durationMs,
      ...(draft.intensity ? { intensity: draft.intensity } : {}), ...(draft.details ? { details: draft.details } : {}), ...extra };
    validateStepMetadata(step);
    return step;
  };
  let children: TimerNode[];
  if (draft.mode === "timed" || draft.mode === "window") {
    children = [make("work", draft.durationMs, { completion: draft.mode === "window" ? "repetitions" : "timed" })];
  } else if (draft.mode === "sides") {
    positive(draft.durationMs); positive(draft.changeMs);
    if (draft.changeMs >= draft.durationMs) throw new Error("El cambio debe durar menos que la ventana.");
    if (draft.firstSide !== "left" && draft.firstSide !== "right") throw new Error("Lado inicial inválido.");
    const second = draft.firstSide === "left" ? "right" : "left";
    const available = draft.durationMs - draft.changeMs;
    const firstDuration = Math.floor(available / 2), secondDuration = available - firstDuration;
    const completion = draft.window ? "repetitions" : "timed";
    children = [
      make("first", firstDuration, { completion, details: { ...draft.details, side: draft.firstSide } }),
      { type: "step", id: "change", name: "Cambio de lado", kind: "transition", durationMs: draft.changeMs,
        timeCategory: "includedChange", sideChange: { to: second }, ...(draft.details ? { details: draft.details } : {}) },
      make("second", secondDuration, { completion, details: { ...draft.details, side: second } }),
    ];
  } else {
    positive(draft.workMs); positive(draft.restMs);
    if (!Number.isInteger(draft.leadMs) || draft.leadMs < 0 ||
        !Number.isInteger(draft.cycles) || draft.cycles < 1 || draft.cycles > 100)
      throw new Error("Intervalos inválidos.");
    children = [
      ...(draft.leadMs ? [make("ensayo", draft.leadMs)] : []),
      { type: "group", id: "cycles", repeats: draft.cycles, children: [
        make("work", draft.workMs),
        { type: "step", id: "rest", name: "Pausa interna", kind: "rest", durationMs: draft.restMs, ...(draft.details ? { details: draft.details } : {}) },
      ] },
    ];
  }
  const group: TimerGroup = { type: "group", id: draft.id, name: draft.name, repeats: 1, children };
  if (compileTimeline([group]).at(-1)!.endMs > MAX_TIMER_MS) throw new Error("La duración total no puede superar 4 horas.");
  return group;
}

export function bikeStation(): TimerGroup {
  const segments: [number, Intensity][] = [[30, "easy"], [30, "moderate"], [15, "hard"],
    [30, "moderate"], [15, "hard"], [30, "moderate"], [30, "easy"]];
  const children: TimerStep[] = segments.map(([seconds, intensity], index) => ({
    type: "step", id: "bike-" + index, name: "Bici", kind: "work", durationMs: seconds * 1000,
    intensity, details: { blockName: "Bici", exerciseName: "Bici", material: "Bicicleta" },
  }));
  return { type: "group", id: "bike", name: "Bici", repeats: 1, children };
}
