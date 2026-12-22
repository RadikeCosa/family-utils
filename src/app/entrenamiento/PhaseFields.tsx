"use client";
import type { ExerciseStage, PhasePresentation } from "@/lib/training/routine-timer";

export default function PhaseFields({ stage, onChange }: { stage: ExerciseStage; onChange: (stage: ExerciseStage) => void }) {
  const p = stage.presentation ?? {};
  function update(presentation: PhasePresentation) { onChange({ ...stage, presentation }); }
  return <details>
    <summary>Presentación de la fase</summary>
    <label>Tipo<select value={p.type ?? ""} onChange={e => update({ ...p, type: (e.target.value || undefined) as PhasePresentation["type"] })}>
      <option value="">Automático</option>
      {Object.entries({ preparation: "Preparación", work: "Trabajo", transition: "Transición", rest: "Descanso", "side-change": "Cambio de lado", recovery: "Recuperación activa" }).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
    {(["label", "action", "intensity", "equipment"] as const).map((key, i) => <label key={key}>{["Nombre de fase", "Acción", "Intensidad", "Material"][i]}
      <input maxLength={160} value={p[key] ?? ""} onChange={e => update({ ...p, [key]: e.target.value || undefined })} /></label>)}
    <label>Lado<select value={stage.side ?? ""} onChange={e => onChange({ ...stage, side: (e.target.value || undefined) as ExerciseStage["side"] })}>
      <option value="">Sin lado</option><option value="Derecho">Derecho</option><option value="Izquierdo">Izquierdo</option>
    </select></label>
    <label>Esfuerzo<select value={p.effortTarget?.qualifier ?? ""} onChange={e => update({ ...p, effortTarget: e.target.value ? { value: p.effortTarget?.value ?? 5, qualifier: e.target.value as "target" | "maximum" } : undefined })}>
      <option value="">Sin esfuerzo indicado</option><option value="target">Objetivo</option><option value="maximum">Máximo</option>
    </select></label>
    {p.effortTarget && <label>Valor sobre 10<input type="number" min="1" max="10" step="any" value={p.effortTarget.value} onChange={e => update({ ...p, effortTarget: { ...p.effortTarget!, value: Number(e.target.value) } })} /></label>}
    <label>Carga<input type="number" min="0" step="any" value={p.load?.value ?? ""} onChange={e => update({ ...p, load: e.target.value ? { value: Number(e.target.value), unit: p.load?.unit ?? "kg" } : undefined })} /></label>
    {p.load && <label>Unidad<select value={p.load.unit} onChange={e => update({ ...p, load: { ...p.load!, unit: e.target.value as "kg" | "lb" } })}><option>kg</option><option>lb</option></select></label>}
  </details>;
}
