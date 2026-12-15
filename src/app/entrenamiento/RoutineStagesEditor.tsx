"use client";
import type { ExerciseStage } from "@/lib/training/routine-timer";
import styles from "./routine-editor.module.css";
type Props = { stages: ExerciseStage[]; onChange: (stages: ExerciseStage[]) => void; seconds: number };
export default function RoutineStagesEditor({ stages, onChange, seconds }: Props) {
  function patch(index: number, change: Partial<ExerciseStage>) { onChange(stages.map((stage, i) => i === index ? { ...stage, ...change } : stage)); }
  return <fieldset className={styles.panel}><legend>Etapas de esta selección</legend>
    <p>Los tiempos incluyen acomodarse, cambiar de lado y descansar. No agregan segundos al bloque ni obligan a trabajar continuamente.</p>
    <p>{stages.length ? `Etapas: ${stages.reduce((sum, s) => sum + s.durationSeconds, 0)} s · bloque: ${seconds} s. Corregí cualquier diferencia sin apurar las transiciones.` : "Sin etapas: se usa el intervalo completo, sin avisos de lado."}</p>
    {stages.map((stage, index) => <fieldset className={styles.panel} key={index}><legend>Etapa {index + 1}</legend>
      <div className={styles.row}><label>Segundos de etapa {index + 1}<input aria-label={`Segundos de etapa ${index + 1}`} type="number" inputMode="numeric" min={0} max={3600} step={1} value={stage.durationSeconds || ""} onChange={e => patch(index, { durationSeconds: Number(e.target.value) })} /></label>
      <label>Lado de etapa {index + 1}<select aria-label={`Lado de etapa ${index + 1}`} value={stage.side ?? ""} onChange={e => patch(index, { side: e.target.value ? e.target.value as "Derecho" | "Izquierdo" : undefined })}><option value="">Sin lado</option><option>Derecho</option><option>Izquierdo</option></select></label></div>
      <label>Indicación de etapa {index + 1}<textarea aria-label={`Indicación de etapa ${index + 1}`} rows={2} maxLength={2000} value={stage.instruction} onChange={e => patch(index, { instruction: e.target.value })} /></label>
      <label className={styles.check}><input type="checkbox" checked={stage.rest ?? false} onChange={e => patch(index, { rest: e.target.checked })} /> Esta etapa es descanso</label>
      <button type="button" onClick={() => onChange(stages.filter((_, i) => i !== index))}>Eliminar etapa {index + 1}</button>
    </fieldset>)}
    <button type="button" disabled={stages.length >= 100} onClick={() => onChange([...stages, { durationSeconds: 0, instruction: "" }])}>Agregar etapa</button>
    {!!stages.length && <button type="button" onClick={() => { if (window.confirm("¿Quitar todas las etapas y sus avisos de esta selección?")) onChange([]); }}>Quitar todas las etapas</button>}
  </fieldset>;
}
