"use client";
import { useState } from "react";
import { matchesExerciseSearch } from "@/lib/training/exercise-search";
import type { TimerExercise } from "@/lib/training/routine-timer";
import styles from "./routine-editor.module.css";

type Props = { exercises: TimerExercise[]; replacement: boolean; onChoose: (exercise: TimerExercise) => void };
export default function RoutineExercisePicker({ exercises, replacement, onChoose }: Props) {
  const [query, setQuery] = useState("");
  const visible = exercises.filter(exercise => matchesExerciseSearch(exercise, query));
  return <section className={styles.picker} aria-label={replacement ? "Reemplazar ejercicio" : "Elegir ejercicio"}>
    <h4>{replacement ? "Alternativas para esta vuelta" : "Elegí un ejercicio"}</h4>
    {replacement && <p className={styles.help}>Solo alternativas directas de la copia seleccionada. El cambio afecta esta vuelta; conserva la duración del bloque.</p>}
    <div className={styles.search}><label>Buscar ejercicios<input type="search" autoComplete="off" value={query} onChange={e => setQuery(e.target.value)} placeholder="Nombre o instrucciones…" /></label>{query && <button type="button" onClick={() => setQuery("")}>Limpiar búsqueda</button>}</div>
    <p role="status">{visible.length} {visible.length === 1 ? "opción disponible" : "opciones disponibles"}</p>
    {!visible.length && <p>{query.trim() ? "No hay resultados para esta búsqueda. Probá otro texto o limpiá la búsqueda." : replacement ? "No hay alternativas directas disponibles. Podés actualizar el catálogo y luego actualizar explícitamente esta copia." : "El catálogo está vacío. Agregá fichas desde Ejercicios y actualizá el catálogo disponible."}</p>}
    <ul className={styles.options}>{visible.map(exercise => <li key={exercise.id}>
      <strong>{exercise.name}</strong><p className={styles.snippet}>{exercise.description}</p>
      <button type="button" onClick={() => onChoose(exercise)} aria-label={`${replacement ? "Reemplazar por" : "Elegir"} ${exercise.name}`}>{replacement ? "Reemplazar" : "Elegir"}</button>
      <details><summary>Ver instrucciones de {exercise.name}</summary><p>{exercise.description}</p>{!!exercise.stages.length && <ol>{exercise.stages.map((stage, index) => <li key={index}>{stage.durationSeconds} s{stage.side ? ` · ${stage.side}` : ""}{stage.rest ? " · Descanso" : ""} · {stage.instruction}</li>)}</ol>}</details>
    </li>)}</ul>
  </section>;
}
