"use client";
import { useEffect, useRef, useState } from "react";
import { routineLibraryCall } from "@/lib/training/routine-library-client";
import { routineSelections, selectionKey, type LibraryExercise, type RoutineLibraryState, type PersonalRoutineNote } from "@/lib/training/routine-library";
import type { RoutineTimerConfig } from "@/lib/training/routine-timer";
import dynamic from "next/dynamic";
import { newRoutine } from "@/lib/training/routine-editor";
import type { RoutineEditorOrigin } from "@/lib/training/routine-editor-client";
import styles from "./training.module.css";

const RoutineEditor = dynamic(() => import("./RoutineEditor"), { loading: () => <p role="status">Abriendo editor…</p> });

type Props = { scope: string; onSelect: (config: RoutineTimerConfig, sourceId: string) => void; onState: (state: RoutineLibraryState) => void; onDirty: (dirty: boolean) => void; selectedId: string | null; onEditing: (value: boolean) => void; onUncertainChange: (value: boolean) => void };
export default function RoutineLibrary({ scope, onSelect, onState, onDirty, selectedId, onEditing, onUncertainChange }: Props) {
  const [editor, setEditor] = useState<RoutineEditorOrigin | null>(null), [alternativeIds, setAlternativeIds] = useState<string[]>([]);
  const [state, setState] = useState<RoutineLibraryState | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), [archived, setArchived] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({}), [notesDirty, setNotesDirty] = useState(false);
  const [editing, setEditing] = useState<LibraryExercise | null>(null), [name, setName] = useState(""), [description, setDescription] = useState("");
  const generation = useRef(0), latestState = useRef(onState);
  useEffect(() => { latestState.current = onState; });
  useEffect(() => {
    const lifecycleGeneration = generation;
    const current = ++lifecycleGeneration.current;
    void routineLibraryCall(scope).then(value => { if (current === generation.current) { setState(value); latestState.current(value); } }).catch(failure => { if (current === generation.current) setError(failure.message); });
    return () => { ++lifecycleGeneration.current; };
  }, [scope]);
  const selected = state?.routines.find(item => item.id === selectedId && !item.deletedAt);
  const savedNotes = state?.notes.find(item => item.routineId === selectedId);
  async function mutate(body?: Record<string, unknown>): Promise<boolean> {
    if (busy) return false;
    const current = generation.current; setBusy(true); setError("");
    try { const value = await routineLibraryCall(scope, body); if (current !== generation.current) return false; setState(value); latestState.current(value); return true; }
    catch (failure) { if (current === generation.current) setError((failure as Error).message); return false; }
    finally { if (current === generation.current) setBusy(false); }
  }
  function select(config: RoutineTimerConfig, id: string) {
    if (notesDirty && !window.confirm("Tenés notas sin guardar. ¿Cambiar de rutina y descartarlas?")) return;
    setNotesDirty(false); onDirty(false); setNotes({}); onSelect(config, id);
  }
  async function saveNotes() {
    if (!selected) return;
    const values: PersonalRoutineNote[] = routineSelections(selected.config).map(address => ({ circuitId: address.circuitId, roundId: address.roundId, blockId: address.blockId, exerciseId: address.exerciseId, text: notes[selectionKey(address)] ?? savedNotes?.notes.find(n => selectionKey(n) === selectionKey(address))?.text ?? "" })).filter(note => note.text.trim());
    if (await mutate({ action: "notes", routineId: selected.id, version: savedNotes?.version ?? 0, notes: values })) { setNotesDirty(false); onDirty(false); setNotes({}); }
  }
  function openEditor(config: RoutineTimerConfig, sourceId: string | null, sourceVersion: number | null, resumed = false) {
    if (config.circuits.length !== 1) { setError("La edición de varios circuitos estará disponible en la próxima entrega. Se conservan todos los circuitos."); return; }
    if (notesDirty && !window.confirm("Tenés notas sin guardar. ¿Descartarlas para abrir el editor?")) return;
    if (!resumed && state?.draft && !window.confirm("Ya tenés un borrador privado. ¿Reemplazarlo por esta copia de edición?")) return;
    setNotesDirty(false); onDirty(false); setNotes({}); onEditing(true);
    setEditor({ config: structuredClone(config), sourceId, sourceVersion, draftVersion: state?.draft?.version ?? 0, resumed });
  }
  if (editor && state) return <section className={styles.card}><RoutineEditor scope={scope} origin={editor} library={state} onUncertainChange={onUncertainChange} onClose={() => { setEditor(null); onEditing(false); void mutate(); }} onSaved={(value, config) => { setState(value); latestState.current(value); setEditor(null); onEditing(false); onSelect(config, config.id); }} /></section>;
  return <section className={styles.card} aria-label="Biblioteca de rutinas">
    <h3>Biblioteca familiar</h3><p>Las rutinas y los ejercicios son compartidos. Tus notas de carga o adaptación son privadas.</p>
    {error && <p role="alert">{error}</p>}
    {!state ? <><p role="status">Cargando biblioteca…</p><button type="button" onClick={() => void mutate()}>Reintentar</button></> : <>
      {!state.routines.length && <button type="button" disabled={busy || !state.writable} onClick={() => void mutate({ action: "initialize" })}>Cargar rutina y ejercicios iniciales</button>}
      <button type="button" disabled={busy} onClick={() => void mutate()}>Actualizar biblioteca</button>
      {state.editorEnabled && <><button type="button" disabled={busy || !state.writable} onClick={() => openEditor(newRoutine(), null, null)}>Crear rutina</button>{state.draft && <section aria-label="Mi borrador de rutina"><p>Borrador privado: {state.draft.config.name || "Sin nombre"}</p><button type="button" disabled={busy || !state.writable} onClick={() => openEditor(state.draft!.config, state.draft!.sourceId, state.draft!.sourceVersion ?? null, true)}>Continuar mi borrador</button><button type="button" disabled={busy || !state.writable} onClick={() => { if (window.confirm("¿Descartar tu borrador privado? La rutina familiar se conserva.")) void mutate({ action: "clearDraft", version: state.draft!.version }); }}>Descartar mi borrador</button></section>}</>}
      <label><input type="checkbox" checked={archived} onChange={e => setArchived(e.target.checked)} /> Mostrar eliminados</label>
      <ul>{state.routines.filter(item => archived || !item.deletedAt).map(item => <li key={item.id}>
        <strong>{item.config.name}</strong>{state.editorEnabled && !item.deletedAt && <><button type="button" disabled={busy || !state.writable || item.config.circuits.length !== 1} onClick={() => openEditor(item.config, item.id, item.version)}>Editar rutina {item.config.name}</button>{item.config.circuits.length !== 1 && <p>Varios circuitos: ejecución disponible; editor en la próxima entrega.</p>}</>} {item.deletedAt ? "· Eliminada" : item.id === selectedId ? "· Seleccionada" : ""}
        {!item.deletedAt && <><button type="button" disabled={busy} onClick={() => select(item.config, item.id)}>Usar rutina {item.config.name}</button><button type="button" disabled={busy || !state.writable} onClick={() => void mutate({ action: "copyRoutine", sourceId: item.id, id: crypto.randomUUID(), version: item.version })}>Guardar una copia de {item.config.name}</button></>}
        <button type="button" disabled={busy || !state.writable} onClick={() => { if (item.deletedAt || window.confirm("¿Eliminar esta rutina? Podés restaurarla; sus copias y sesiones se conservan.")) void mutate({ action: item.deletedAt ? "restore" : "delete", kind: "routine", id: item.id, version: item.version }); }}>{item.deletedAt ? "Restaurar" : "Eliminar"} rutina {item.config.name}</button>
      </li>)}</ul>
      {selected && <details><summary>Mis notas para {selected.config.name}</summary><p>Se guardan por ejercicio y vuelta, solo para vos. No se incluyen al guardar o copiar la rutina familiar. Guardalas antes de iniciar.</p>
        {routineSelections(selected.config).map(address => { const key = selectionKey(address); return <label key={key} style={{ display: "block", marginBlock: "1rem" }}>{address.label} · {address.selection.exercise.name}<textarea aria-label={`${address.label} · ${address.selection.exercise.name}`} maxLength={2000} rows={2} value={notes[key] ?? savedNotes?.notes.find(n => selectionKey(n) === key)?.text ?? ""} onChange={e => { setNotes(value => ({ ...value, [key]: e.target.value })); setNotesDirty(true); onDirty(true); }} disabled={busy || !state.writable} /></label>; })}
        <button type="button" disabled={busy || !state.writable || !notesDirty} onClick={() => void saveNotes()}>Guardar mis notas</button>{notesDirty && <p role="status">Hay notas sin guardar.</p>}
      </details>}
      <details><summary>Ejercicios del catálogo</summary><p>Editar una ficha no modifica las selecciones guardadas en las rutinas. {state.editorEnabled ? "Los cambios se incorporan a una selección solo al actualizar su copia desde el editor." : "El editor de selecciones se incorpora en la próxima entrega."}</p>
        <button type="button" disabled={busy || !state.writable} onClick={() => { setEditing({ id: crypto.randomUUID(), exercise: { id: "", name: "", description: "", stages: [], alternativeIds: [] }, version: 0, deletedAt: null }); setName(""); setDescription(""); setAlternativeIds([]); }}>Agregar ejercicio</button>
        <ul>{state.exercises.filter(item => archived || !item.deletedAt).map(item => <li key={item.id}><strong>{item.exercise.name}</strong><p>{item.exercise.description}</p>{!item.deletedAt && <button type="button" disabled={busy || !state.writable} onClick={() => { setEditing(item); setName(item.exercise.name); setDescription(item.exercise.description); setAlternativeIds(item.exercise.alternativeIds); }}>Editar {item.exercise.name}</button>}<button type="button" disabled={busy || !state.writable} onClick={() => { if (item.deletedAt || window.confirm("¿Eliminar la ficha? Las selecciones existentes se conservan y podés restaurarla.")) void mutate({ action: item.deletedAt ? "restore" : "delete", kind: "exercise", id: item.id, version: item.version }); }}>{item.deletedAt ? "Restaurar" : "Eliminar"} ejercicio {item.exercise.name}</button></li>)}</ul>
        {editing && <form onSubmit={e => { e.preventDefault(); void mutate({ action: "saveExercise", version: editing.version, exercise: { ...editing.exercise, id: editing.id, name, description, ...(state.editorEnabled ? { alternativeIds } : {}) } }).then(ok => { if (ok) setEditing(null); }); }}><fieldset className={styles.fields} disabled={busy}><h4>{editing.version ? "Editar ficha" : "Nuevo ejercicio"}</h4><label>Nombre del ejercicio<input value={name} required maxLength={120} onChange={e => setName(e.target.value)} /></label><label>Instrucciones del ejercicio<textarea aria-label="Instrucciones del ejercicio" value={description} required maxLength={2000} onChange={e => setDescription(e.target.value)} /></label>{state.editorEnabled && <fieldset><legend>Alternativas vinculadas a esta ficha</legend><p>Se ofrecen como reemplazos directos. No se asignan al bloque.</p>{state.exercises.filter(item => item.id !== editing.id && (!item.deletedAt || alternativeIds.includes(item.id))).map(item => <label key={item.id}><input type="checkbox" checked={alternativeIds.includes(item.id)} onChange={e => setAlternativeIds(ids => e.target.checked ? [...ids, item.id] : ids.filter(id => id !== item.id))} />{item.exercise.name}{item.deletedAt ? " (eliminado: quitá el vínculo para guardar)" : ""}</label>)}</fieldset>}
        <button disabled={busy || !state.writable} type="submit">Guardar ejercicio</button><button disabled={busy} type="button" onClick={() => setEditing(null)}>Cancelar edición</button></fieldset></form>}
      </details>
      <details><summary>Mis sesiones recientes</summary><ul>{state.recent.map(item => <li key={item.id}>{item.config.name} · {new Date(item.createdAt).toLocaleDateString("es-AR")}<button type="button" disabled={busy} onClick={() => select(item.config, "")}>Usar copia de sesión {item.config.name}</button></li>)}</ul></details>
    </>}
  </section>;
}
