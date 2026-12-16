"use client";
import { useEffect, useRef, useState } from "react";
import type { LibraryExercise, RoutineLibraryState } from "@/lib/training/routine-library";
import { matchesExerciseSearch } from "@/lib/training/exercise-search";
import styles from "./routine-library.module.css";

type Props = { state: RoutineLibraryState; busy: boolean; onDirty: (dirty: boolean) => void; mutate: (body?: Record<string, unknown>) => Promise<boolean> };
export default function ExerciseCatalog({ state, busy, mutate, onDirty }: Props) {
  const [query, setQuery] = useState(""), [archived, setArchived] = useState(false), [detailId, setDetailId] = useState<string | null>(null);
  const [editing, setEditing] = useState<LibraryExercise | null>(null), [name, setName] = useState(""), [description, setDescription] = useState(""), [alternativeIds, setAlternativeIds] = useState<string[]>([]);
  const heading = useRef<HTMLHeadingElement>(null), opener = useRef<HTMLButtonElement | null>(null), addButton = useRef<HTMLButtonElement>(null);
  const dirty = !!editing && (name !== editing.exercise.name || description !== editing.exercise.description || JSON.stringify(alternativeIds) !== JSON.stringify(editing.exercise.alternativeIds));
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => { if (detailId || editing) heading.current?.focus(); }, [detailId, editing]);
  const item = state.exercises.find(exercise => exercise.id === detailId);
  const visible = state.exercises.filter(exercise => (archived ? !!exercise.deletedAt : !exercise.deletedAt) && matchesExerciseSearch(exercise.exercise, query));
  function edit(value: LibraryExercise) { setEditing(value); setName(value.exercise.name); setDescription(value.exercise.description); setAlternativeIds(value.exercise.alternativeIds); }
  function back() {
    if (dirty && !window.confirm("¿Descartar los cambios sin guardar de esta ficha?")) return;
    setEditing(null); setDetailId(null);
    requestAnimationFrame(() => (opener.current?.isConnected ? opener.current : addButton.current)?.focus());
  }
  return <section aria-label="Banco de ejercicios">
    <div hidden={!!detailId || !!editing}>
      <h3>Ejercicios</h3>
      <div className={styles.search}><label>Buscar ejercicios<input type="search" autoComplete="off" value={query} onChange={e => setQuery(e.target.value)} placeholder="Nombre o instrucciones…" /></label>{query && <button type="button" onClick={() => setQuery("")}>Limpiar búsqueda</button>}</div>
      <p className={styles.subdued}>Fichas compartidas por tu familia. Consultá las indicaciones antes de elegir un ejercicio.</p>
      <div className={styles.toolbar}><button ref={addButton} type="button" disabled={busy || !state.writable} onClick={() => { opener.current = addButton.current; edit({ id: crypto.randomUUID(), exercise: { id: "", name: "", description: "", stages: [], alternativeIds: [] }, version: 0, deletedAt: null }); }}>Agregar ejercicio</button>
        <label className={styles.check}><input type="checkbox" checked={archived} onChange={e => setArchived(e.target.checked)} /> Mostrar eliminados</label>
      </div>
      <p role="status">{visible.length} {visible.length === 1 ? "ejercicio" : "ejercicios"}{archived ? " eliminados" : ""}</p>
      {!visible.length && <p className={styles.notice}>{query.trim() ? `No encontramos ejercicios para «${query}». Probá otra búsqueda o limpiala.` : archived ? "No hay ejercicios eliminados." : "El catálogo está vacío. Podés agregar un ejercicio si tenés permiso de escritura. Las rutinas conservan sus copias de las fichas."}</p>}
      <ul className={styles.list}>{visible.map(value => <li key={value.id}>
        <h4>{value.exercise.name}</h4><p className={styles.snippet}>{value.exercise.description}</p>
        <button type="button" onClick={e => { opener.current = e.currentTarget; setDetailId(value.id); }} aria-label={`Ver ficha de ${value.exercise.name}`}>Ver ficha</button>
      </li>)}</ul>
    </div>
    {(item || editing) && <section className={styles.detail} aria-label="Ficha de ejercicio">
      <button type="button" disabled={busy} onClick={back}>Volver a ejercicios</button>
      <h3 ref={heading} tabIndex={-1}>{editing ? editing.version ? "Editar ficha" : "Nuevo ejercicio" : item!.exercise.name}</h3>
      {!editing && item && <><p>{item.exercise.description}</p>
        {!!item.exercise.stages.length && <ol>{item.exercise.stages.map((stage, index) => <li key={index}>{stage.durationSeconds} s{stage.side ? ` · ${stage.side}` : ""}{stage.rest ? " · Descanso" : ""} · {stage.instruction}</li>)}</ol>}
        <p className={styles.subdued}>Editar esta ficha no modifica las copias guardadas en las rutinas. Su actualización es explícita desde el editor.</p>
        <div className={styles.actions}>{!item.deletedAt && <button type="button" disabled={busy || !state.writable} onClick={() => edit(item)}>Editar {item.exercise.name}</button>}
          <button type="button" disabled={busy || !state.writable} onClick={() => { if (item.deletedAt || window.confirm("¿Eliminar la ficha? Las selecciones existentes se conservan y podés restaurarla.")) void mutate({ action: item.deletedAt ? "restore" : "delete", kind: "exercise", id: item.id, version: item.version }).then(ok => { if (ok) { setDetailId(null); requestAnimationFrame(() => addButton.current?.focus()); } }); }}>{item.deletedAt ? "Restaurar" : "Eliminar"} ejercicio {item.exercise.name}</button>
        </div>
        {!!item.exercise.alternativeIds.length && <><h4>Alternativas vinculadas</h4><ul>{item.exercise.alternativeIds.map(id => <li key={id}>{state.exercises.find(value => value.id === id)?.exercise.name ?? "Ficha no disponible"}</li>)}</ul></>}
      </>}
      {editing && <form onSubmit={e => { e.preventDefault(); void mutate({ action: "saveExercise", version: editing.version, exercise: { ...editing.exercise, id: editing.id, name, description, ...(state.editorEnabled ? { alternativeIds } : {}) } }).then(ok => { if (ok) { setDetailId(editing.id); setEditing(null); } }); }}>
        <fieldset disabled={busy}><legend>Datos del ejercicio</legend>
          <label>Nombre del ejercicio<input value={name} required maxLength={120} onChange={e => setName(e.target.value)} /></label>
          <label>Instrucciones del ejercicio<textarea aria-label="Instrucciones del ejercicio" value={description} required maxLength={2000} rows={5} onChange={e => setDescription(e.target.value)} /></label>
          {state.editorEnabled && <fieldset><legend>Alternativas vinculadas a esta ficha</legend><p>Se ofrecen como reemplazos directos. No se asignan al bloque.</p>{state.exercises.filter(value => value.id !== editing.id && (!value.deletedAt || alternativeIds.includes(value.id))).map(value => <label className={styles.check} key={value.id}><input type="checkbox" checked={alternativeIds.includes(value.id)} onChange={e => setAlternativeIds(ids => e.target.checked ? [...ids, value.id] : ids.filter(id => id !== value.id))} />{value.exercise.name}{value.deletedAt ? " (eliminado: quitá el vínculo para guardar)" : ""}</label>)}</fieldset>}
          <div className={styles.actions}><button disabled={busy || !state.writable} type="submit">Guardar ejercicio</button><button disabled={busy} type="button" onClick={back}>Cancelar edición</button></div>
        </fieldset>
      </form>}
    </section>}
  </section>;
}
