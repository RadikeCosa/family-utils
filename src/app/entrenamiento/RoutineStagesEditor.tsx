"use client";
import { useRef } from "react";
import type { ExerciseStage } from "@/lib/training/routine-timer";
import RoutineDurationFields from "./RoutineDurationFields";
import styles from "./routine-editor.module.css";
type Props = { stages: ExerciseStage[]; onChange: (stages: ExerciseStage[]) => void; seconds: number };
export default function RoutineStagesEditor({ stages, onChange, seconds }: Props) {
  const addButton = useRef<HTMLButtonElement>(null);
  function restoreFocus() { requestAnimationFrame(() => addButton.current?.focus()); }
  function patch(index: number, change: Partial<ExerciseStage>) { onChange(stages.map((stage, i) => i === index ? { ...stage, ...change } : stage)); }
  const stageSeconds = stages.reduce((sum, stage) => sum + stage.durationSeconds, 0), difference = seconds - stageSeconds;
  return <fieldset className={styles.panel}><legend>Etapas de esta selección</legend>
    <p>Los tiempos incluyen acomodarse, cambiar de lado y descansar. No agregan segundos al bloque ni obligan a trabajar continuamente.</p>
    <p className={styles.total} role="status">{stages.length ? `Etapas: ${stageSeconds} s · bloque: ${seconds} s. ${difference === 0 ? "Reparto completo." : difference > 0 ? `Faltan ${difference} s para completar la duración de este bloque.` : `Sobran ${-difference} s respecto de la duración de este bloque.`}` : "Sin etapas: se usa el intervalo completo, sin avisos de lado."}</p>
    {stages.map((stage, index) => <fieldset className={styles.panel} key={index}><legend>Etapa {index + 1}</legend>
      <div className={styles.row}><RoutineDurationFields label={`Duración de etapa ${index + 1}`} seconds={stage.durationSeconds} onChange={durationSeconds => patch(index, { durationSeconds })} />
      <label>Lado de etapa {index + 1}<select aria-label={`Lado de etapa ${index + 1}`} value={stage.side ?? ""} onChange={e => patch(index, { side: e.target.value ? e.target.value as "Derecho" | "Izquierdo" : undefined })}><option value="">Sin lado</option><option>Derecho</option><option>Izquierdo</option></select></label></div>
      <label>Indicación de etapa {index + 1}<textarea aria-label={`Indicación de etapa ${index + 1}`} rows={2} maxLength={2000} value={stage.instruction} onChange={e => patch(index, { instruction: e.target.value })} /></label>
      <label className={styles.check}><input type="checkbox" checked={stage.rest ?? false} onChange={e => patch(index, { rest: e.target.checked })} /> Esta etapa es descanso</label>
      <button type="button" onClick={() => { onChange(stages.filter((_, i) => i !== index)); restoreFocus(); }}>Eliminar etapa {index + 1}</button>
    </fieldset>)}
    <button ref={addButton} type="button" disabled={stages.length >= 100} onClick={() => onChange([...stages, { durationSeconds: 0, instruction: "" }])}>Agregar etapa</button>
    {!!stages.length && <button type="button" onClick={() => { if (window.confirm("¿Quitar todas las etapas y sus avisos de esta selección?")) { onChange([]); restoreFocus(); } }}>Quitar todas las etapas</button>}
  </fieldset>;
}
