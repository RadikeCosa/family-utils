"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { routineLibraryCall } from "@/lib/training/routine-library-client";
import { routineSelections, selectionKey, type RoutineLibraryState, type PersonalRoutineNote } from "@/lib/training/routine-library";
import type { RoutineTimerConfig } from "@/lib/training/routine-timer";
import dynamic from "next/dynamic";
import { focusClock } from "@/lib/training/focus-presentation";
import ExerciseCatalog from "./ExerciseCatalog";
import ui from "./routine-library.module.css";
import { newRoutine, routineTotalSeconds } from "@/lib/training/routine-editor";
import type { RoutineEditorOrigin } from "@/lib/training/routine-editor-client";
import styles from "./training.module.css";

const RoutineEditor = dynamic(() => import("./RoutineEditor"), { loading: () => <p role="status">Abriendo editor…</p> });

type Props = { scope: string; onSelect: (config: RoutineTimerConfig, sourceId: string) => void; onState: (state: RoutineLibraryState) => void; onDirty: (dirty: boolean) => void; selectedId: string | null; onEditing: (value: boolean) => void; onUncertainChange: (value: boolean) => void; children: ReactNode; onStart: (config: RoutineTimerConfig, sourceId: string) => void; startDisabled: boolean };
export default function RoutineLibrary({ scope, onSelect, onState, onDirty, selectedId, onEditing, onUncertainChange, children, onStart, startDisabled }: Props) {
  const [editor, setEditor] = useState<RoutineEditorOrigin | null>(null);
  const [view, setView] = useState("current"), [catalogDirty, setCatalogDirty] = useState(false);
  const panelId = useId(), currentPanel = useRef<HTMLElement>(null);
  const navButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  const [state, setState] = useState<RoutineLibraryState | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), [archived, setArchived] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({}), [notesDirty, setNotesDirty] = useState(false);
  const generation = useRef(0), latestState = useRef(onState);
  useEffect(() => { latestState.current = onState; });
  useEffect(() => {
    const lifecycleGeneration = generation;
    const current = ++lifecycleGeneration.current;
    void routineLibraryCall(scope).then(value => { if (current === generation.current) { setState(value); latestState.current(value); } }).catch(failure => { if (current === generation.current) setError(failure.message); });
    return () => { ++lifecycleGeneration.current; };
  }, [scope]);
  const selected = state?.routines.find(item => item.id === selectedId && !item.deletedAt);
  useEffect(() => { onDirty(notesDirty || catalogDirty); }, [notesDirty, catalogDirty, onDirty]);
  const savedNotes = state?.notes.find(item => item.routineId === selectedId);
  async function mutate(body?: Record<string, unknown>): Promise<boolean> {
    if (busy) return false;
    const current = generation.current; setBusy(true); setError("");
    try { const value = await routineLibraryCall(scope, body); if (current !== generation.current) return false; setState(value); latestState.current(value); return true; }
    catch (failure) { if (current === generation.current) setError((failure as Error).message); return false; }
    finally { if (current === generation.current) setBusy(false); }
  }
  function restoreNavigationFocus() { requestAnimationFrame(() => { if (document.activeElement === document.body) navButtons.current[view]?.focus(); }); }
  function select(config: RoutineTimerConfig, id: string) {
    if (notesDirty && !window.confirm("Tenés notas sin guardar. ¿Cambiar de rutina y descartarlas?")) return;
    setNotesDirty(false); setNotes({}); onSelect(config, id); setView("current"); requestAnimationFrame(() => currentPanel.current?.focus());
  }
  async function saveNotes() {
    if (!selected) return;
    const values: PersonalRoutineNote[] = routineSelections(selected.config).map(address => ({ circuitId: address.circuitId, roundId: address.roundId, blockId: address.blockId, exerciseId: address.exerciseId, text: notes[selectionKey(address)] ?? savedNotes?.notes.find(n => selectionKey(n) === selectionKey(address))?.text ?? "" })).filter(note => note.text.trim());
    if (await mutate({ action: "notes", routineId: selected.id, version: savedNotes?.version ?? 0, notes: values })) { setNotesDirty(false); setNotes({}); }
  }
  function openEditor(config: RoutineTimerConfig, sourceId: string | null, sourceVersion: number | null, resumed = false) {
    if (config.circuits.length !== 1) { setError("La edición de varios circuitos estará disponible en la próxima entrega. Se conservan todos los circuitos."); return; }
    if (catalogDirty && !window.confirm("¿Descartar los cambios sin guardar de la ficha para abrir el editor?")) return;
    if (notesDirty && !window.confirm("Tenés notas sin guardar. ¿Descartarlas para abrir el editor?")) return;
    if (!resumed && state?.draft && !window.confirm("Ya tenés un borrador privado. ¿Reemplazarlo por esta copia de edición?")) return;
    setNotesDirty(false); setNotes({}); setCatalogDirty(false); onEditing(true);
    setEditor({ config: structuredClone(config), sourceId, sourceVersion, draftVersion: state?.draft?.version ?? 0, resumed });
  }
  if (editor && state) return <section className={styles.card}><RoutineEditor scope={scope} origin={editor} library={state} onUncertainChange={onUncertainChange} onClose={() => { setEditor(null); onEditing(false); setView("routines"); requestAnimationFrame(() => navButtons.current.routines?.focus()); void mutate(); }} onSaved={(value, config) => { setState(value); latestState.current(value); setEditor(null); onEditing(false); onSelect(config, config.id); setView("current"); requestAnimationFrame(() => currentPanel.current?.focus()); }} /></section>;
  return <section className={ui.library} aria-label="Biblioteca de rutinas">
    <nav className={ui.navigation} aria-label="Vistas de fuerza">{[["current", "Mi rutina"], ["routines", "Rutinas"], ["exercises", "Ejercicios"]].map(([key, label]) => <button type="button" key={key} ref={node => { navButtons.current[key] = node; }} aria-pressed={view === key} aria-controls={state ? `${panelId}-${key}` : undefined} onClick={() => setView(key)}>{label}</button>)}</nav>
    {error && <p role="alert" className={ui.notice}>{error} {state ? "Se conserva lo que ya habías cargado." : "No se pudo cargar la biblioteca."} <button type="button" disabled={busy} onClick={() => void mutate()}>Reintentar</button></p>}
    {!state ? <>{!error && <p role="status">Cargando biblioteca…</p>}</> : <>
      {!state.writable && <p className={ui.notice}>Modo de consulta: podés ejecutar rutinas con tus notas guardadas. No se guardarán sesiones ni cambios.</p>}
      {state.editorEnabled && state.draft && <section className={ui.notice} aria-label="Mi borrador de rutina"><h3>Tenés un borrador privado</h3><p>{state.draft.config.name || "Sin nombre"}. Es independiente de tu rutina seleccionada.</p><div className={ui.actions}><button type="button" disabled={busy || !state.writable} onClick={() => openEditor(state.draft!.config, state.draft!.sourceId, state.draft!.sourceVersion ?? null, true)}>Continuar mi borrador</button><button type="button" disabled={busy || !state.writable} onClick={() => { if (window.confirm("¿Descartar tu borrador privado? La rutina familiar se conserva.")) void mutate({ action: "clearDraft", version: state.draft!.version }).then(ok => { if (ok) restoreNavigationFocus(); }); }}>Descartar mi borrador</button></div></section>}
      {!state.routines.length && <section className={ui.notice}><h3>Prepará tu biblioteca</h3><p>Podés cargar la rutina de fuerza y sus ejercicios iniciales. No se agrega nada automáticamente.</p><button type="button" disabled={busy || !state.writable} onClick={() => void mutate({ action: "initialize" }).then(ok => { if (ok) restoreNavigationFocus(); })}>Cargar rutina y ejercicios iniciales</button></section>}
      <section ref={currentPanel} tabIndex={-1} id={`${panelId}-current`} hidden={view !== "current"} aria-label="Mi rutina">
        {children}
      {selected && <details className={ui.notes}><summary>Mis notas para {selected.config.name}</summary><p>Se guardan por ejercicio y vuelta, solo para vos. No se incluyen al guardar o copiar la rutina familiar. Guardalas antes de iniciar.</p>
        {routineSelections(selected.config).map(address => { const key = selectionKey(address); return <label key={key} style={{ display: "block", marginBlock: "1rem" }}>{address.label} · {address.selection.exercise.name}<textarea aria-label={`${address.label} · ${address.selection.exercise.name}`} maxLength={2000} rows={2} value={notes[key] ?? savedNotes?.notes.find(n => selectionKey(n) === key)?.text ?? ""} onChange={e => { setNotes(value => ({ ...value, [key]: e.target.value })); setNotesDirty(true); }} disabled={busy || !state.writable} /></label>; })}
        <button type="button" disabled={busy || !state.writable || !notesDirty} onClick={() => void saveNotes()}>Guardar mis notas</button>{notesDirty && <p role="status">Hay notas sin guardar.</p>}
      </details>}

        {!selected && selectedId && <button type="button" onClick={() => setView("routines")}>Elegir una rutina</button>}
      </section>
      <section id={`${panelId}-routines`} hidden={view !== "routines"} aria-label="Rutinas familiares">
        <h3>Rutinas</h3><p className={ui.subdued}>Iniciá una rutina o preparala para revisar sus bloques y tus notas.</p>
        {state.editorEnabled && <button type="button" disabled={busy || !state.writable} onClick={() => openEditor(newRoutine(), null, null)}>Crear rutina</button>}
        <label className={ui.check}><input type="checkbox" checked={archived} onChange={e => setArchived(e.target.checked)} /> Mostrar rutinas eliminadas</label>
        {!state.routines.some(item => archived ? item.deletedAt : !item.deletedAt) && <p className={ui.notice}>{archived ? "No hay rutinas eliminadas." : "No hay rutinas disponibles. Podés crear una o consultar las eliminadas para restaurarlas."}</p>}
        {(notesDirty || catalogDirty) && <p role="status">Guardá tus cambios pendientes antes de iniciar una rutina.</p>}
        <ul className={ui.list}>{state.routines.filter(item => archived ? item.deletedAt : !item.deletedAt).map(item => <li key={item.id}>
          <h4>{item.config.name}</h4><p className={ui.duration}>{focusClock(routineTotalSeconds(item.config) * 1000)} · {item.config.circuits.length} circuito(s) · {item.config.circuits.map(c => `${c.rounds.length} vueltas`).join(" · ")}</p>
          {item.id === selectedId && !item.deletedAt && <p>Seleccionada</p>}
          {!item.deletedAt && <div className={ui.actions}><button type="button" className={styles.primary} disabled={busy || startDisabled || notesDirty || catalogDirty} onClick={() => onStart(item.config, item.id)} aria-label={`Iniciar ${item.config.name}`}>Iniciar</button><button type="button" disabled={busy} onClick={() => select(item.config, item.id)} aria-label={`Preparar rutina ${item.config.name}`}>Preparar</button></div>}
          <details><summary>Administrar rutina</summary><div className={ui.actions}>
            {state.editorEnabled && !item.deletedAt && <button type="button" disabled={busy || !state.writable || item.config.circuits.length !== 1} onClick={() => openEditor(item.config, item.id, item.version)}>Editar rutina {item.config.name}</button>}
            {!item.deletedAt && <button type="button" disabled={busy || !state.writable} onClick={() => void mutate({ action: "copyRoutine", sourceId: item.id, id: crypto.randomUUID(), version: item.version })}>Guardar una copia de {item.config.name}</button>}
            <button type="button" disabled={busy || !state.writable} onClick={() => { if (item.deletedAt || window.confirm("¿Eliminar esta rutina? Podés restaurarla; sus copias y sesiones se conservan.")) void mutate({ action: item.deletedAt ? "restore" : "delete", kind: "routine", id: item.id, version: item.version }).then(ok => { if (ok) restoreNavigationFocus(); }); }}>{item.deletedAt ? "Restaurar" : "Eliminar"} rutina {item.config.name}</button>
          </div>{item.config.circuits.length !== 1 && <p>Varios circuitos: ejecución disponible; editor en la próxima entrega.</p>}</details>
        </li>)}</ul>
        <details><summary>Mis sesiones recientes</summary><ul>{state.recent.map(item => <li key={item.id}>{item.config.name} · {new Date(item.createdAt).toLocaleDateString("es-AR")}<button type="button" disabled={busy} onClick={() => select(item.config, "")}>Usar copia de sesión {item.config.name}</button></li>)}</ul></details>
      </section>
      <section id={`${panelId}-exercises`} hidden={view !== "exercises"}><ExerciseCatalog state={state} busy={busy} mutate={mutate} onDirty={setCatalogDirty} /></section>
      <div className={ui.toolbar}><button type="button" disabled={busy} onClick={() => void mutate()}>{busy ? "Actualizando…" : "Actualizar biblioteca"}</button><span className={ui.subdued}>Rutinas y ejercicios familiares · notas privadas</span></div>
    </>}
  </section>;
}
