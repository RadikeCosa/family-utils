"use client";
import { useState } from "react";
import { bikeStation, stationNode, type StationDraft } from "@/lib/training/timer-station";
import { compileTimeline, MAX_TIMER_MS, type Intensity, type TimerGroup, type TimerStep } from "@/lib/training/simple-timer";
import styles from "./simple-timer.module.css";

type Template = "bike" | "timed" | "window" | "sides" | "intervals";
type Segment = { seconds: string; intensity: Intensity };
const templateLabels: Record<Template, string> = {
  bike: "Bici por intensidad", timed: "Tiempo fijo", window: "Repeticiones libres",
  sides: "Por lados", intervals: "Intervalos",
};
const intensityLabels: Record<Intensity, string> = { easy: "Suave", moderate: "Moderado", hard: "Intenso" };
const bikeSegments = (): Segment[] => bikeStation().children.map(node => {
  const step = node as TimerStep;
  return { seconds: String(step.durationMs / 1000), intensity: step.intensity! };
});
function number(value: string): number {
  return /^\d+$/.test(value) ? Number(value) : NaN;
}
export default function StationEditor({ onStart }: { onStart: (group: TimerGroup) => void }) {
  const [template, setTemplate] = useState<Template>("bike");
  const [fields, setFields] = useState({
    name: "Bici", block: "Entrada en calor", exercise: "Bici", instruction: "", material: "Bicicleta",
    load: "", repsMin: "", repsMax: "", rirMin: "", rirMax: "", seconds: "60", change: "5",
    lead: "10", work: "30", rest: "15", cycles: "3",
  });
  const [intensity, setIntensity] = useState<Intensity>("moderate");
  const [firstSide, setFirstSide] = useState<"left" | "right">("left");
  const [sideWindow, setSideWindow] = useState(false);
  const [sideMode, setSideMode] = useState<"none" | "alternating" | "bilateral">("none");
  const [segments, setSegments] = useState(bikeSegments);
  const [error, setError] = useState("");
  const field = (key: keyof typeof fields, label: string, numeric = false) => <label>{label}
    <input type={numeric ? "number" : "text"} min={numeric ? 0 : undefined} step={numeric ? 1 : undefined}
      value={fields[key]} onChange={event => setFields(old => ({ ...old, [key]: event.target.value }))} />
  </label>;
  const selectIntensity = (value: Intensity, change: (value: Intensity) => void, label: string) =>
    <label>{label}<select value={value} onChange={event => change(event.target.value as Intensity)}>
      {Object.entries(intensityLabels).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select></label>;
  const choose = (value: Template) => {
    setTemplate(value); setError("");
    setFields(old => ({ ...old, name: value === "bike" ? "Bici" : "Estación",
      exercise: value === "bike" ? "Bici" : "", material: value === "bike" ? "Bicicleta" : "" }));
  };
  const build = (): TimerGroup => {
    const range = (min: string, max: string) => {
      if (!min && !max) return undefined;
      return { min: number(min), max: number(max) };
    };
    const reps = range(fields.repsMin, fields.repsMax), rir = range(fields.rirMin, fields.rirMax);
    const details = { blockName: fields.block, exerciseName: fields.exercise, instruction: fields.instruction,
      material: fields.material, load: fields.load,
      ...(sideMode !== "none" && template !== "sides" && template !== "bike" ? { side: sideMode } : {}),
      ...(reps ? { targetRepetitions: reps } : {}), ...(rir ? { effortReserve: rir } : {}) };
    const base = { id: "station", name: fields.name, details, intensity };
    if (template === "bike") {
      if (!segments.length) throw new Error("Agregá al menos un tramo.");
      const group = stationNode({ ...base, mode: "timed", durationMs: 1000 });
      const children: TimerStep[] = segments.map((segment, index) => {
        const part = stationNode({ ...base, intensity: segment.intensity, mode: "timed", durationMs: number(segment.seconds) * 1000 });
        return { ...(part.children[0] as TimerStep), id: "segment-" + index };
      });
      const result = { ...group, children };
      if (compileTimeline([result]).at(-1)!.endMs > MAX_TIMER_MS) throw new Error("La duración total no puede superar 4 horas.");
      return result;
    }
    let draft: StationDraft;
    if (template === "sides") draft = { ...base, mode: "sides", durationMs: number(fields.seconds) * 1000,
      changeMs: number(fields.change) * 1000, firstSide, window: sideWindow };
    else if (template === "intervals") draft = { ...base, mode: "intervals", leadMs: number(fields.lead) * 1000,
      workMs: number(fields.work) * 1000, restMs: number(fields.rest) * 1000, cycles: number(fields.cycles) };
    else draft = { ...base, mode: template, durationMs: number(fields.seconds) * 1000 };
    return stationNode(draft);
  };
  return <form onSubmit={event => {
    event.preventDefault();
    try { const group = build(); onStart(group); } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Revisá la estación.");
    }
  }} noValidate>
    <div className={styles.fields}>
      <label>Plantilla de estación<select value={template} onChange={event => choose(event.target.value as Template)}>
        {Object.entries(templateLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      {field("name", "Nombre de estación")}{field("block", "Bloque")}{field("exercise", "Ejercicio")}
      {field("instruction", "Indicaciones")}{field("material", "Material")}{field("load", "Carga")}
      {field("repsMin", "Repeticiones mínimas", true)}{field("repsMax", "Repeticiones máximas", true)}
      {field("rirMin", "RIR mínimo", true)}{field("rirMax", "RIR máximo", true)}
      {template !== "bike" && selectIntensity(intensity, setIntensity, "Intensidad")}
      {["timed", "window", "sides"].includes(template) && field("seconds", "Duración total (segundos)", true)}
      {(template === "timed" || template === "window") &&
        <label>Modalidad de lados<select value={sideMode} onChange={event => setSideMode(event.target.value as typeof sideMode)}>
          <option value="none">Sin indicación</option><option value="alternating">Alternancia libre</option>
          <option value="bilateral">Bilateral</option>
        </select></label>}
      {template === "sides" && <>
        {field("change", "Cambio de lado (segundos)", true)}
        <label>Lado inicial<select value={firstSide} onChange={event => setFirstSide(event.target.value as "left" | "right")}>
          <option value="left">Izquierdo</option><option value="right">Derecho</option>
        </select></label>
        <label><input type="checkbox" checked={sideWindow} onChange={event => setSideWindow(event.target.checked)} /> Confirmar repeticiones</label>
      </>}
      {template === "intervals" && <>{field("lead", "Ensayo (segundos)", true)}
        {field("work", "Trabajo (segundos)", true)}{field("rest", "Pausa interna (segundos)", true)}
        {field("cycles", "Ciclos", true)}</>}
    </div>
    {template === "bike" && <fieldset className={styles.duration}><legend>Tramos de bici</legend>
      {segments.map((segment, index) => <div key={index} className={styles.fields}>
        <label>Tramo {index + 1} (segundos)<input type="number" min="1" step="1" value={segment.seconds}
          onChange={event => setSegments(old => old.map((item, i) => i === index ? { ...item, seconds: event.target.value } : item))} /></label>
        {selectIntensity(segment.intensity, value => setSegments(old => old.map((item, i) => i === index ? { ...item, intensity: value } : item)), "Intensidad del tramo " + (index + 1))}
      </div>)}
    </fieldset>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <button type="submit" className={styles.primary}>Iniciar estación</button>
  </form>;
}
