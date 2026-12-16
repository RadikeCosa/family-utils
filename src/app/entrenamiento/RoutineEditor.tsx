"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { routineLibraryCall } from "@/lib/training/routine-library-client";
import { libraryConfig, type RoutineLibraryState } from "@/lib/training/routine-library";
import { canonicalEditorValue, RoutineEditorDraft, type RoutineEditorOrigin } from "@/lib/training/routine-editor-client";
import { addRoutineBlock, addRoutineCircuit, duplicateRoutineCircuit, removeRoutineCircuit, moveRoutineCircuit, assertRoutineCircuits, chooseRoutineExercise, editRoutinePart, moveRoutineBlock, newRoutinePart, removeRoutineBlock, routineParts, routineRounds, routineTotalSeconds } from "@/lib/training/routine-editor";
import { applyRoutineStages, formatRoutineError, routineAlternatives, validateRoutine, type RoutineTimerConfig } from "@/lib/training/routine-timer";
import RoutineStagesEditor from "./RoutineStagesEditor";
import RoutineDurationFields from "./RoutineDurationFields";
import RoutineExercisePicker from "./RoutineExercisePicker";
import { focusClock } from "@/lib/training/focus-presentation";
import styles from "./routine-editor.module.css";

type Props = { scope: string; origin: RoutineEditorOrigin; library: RoutineLibraryState; onClose: () => void; onSaved: (state: RoutineLibraryState, config: RoutineTimerConfig) => void; onUncertainChange: (value: boolean) => void };
export default function RoutineEditor({ scope, origin, library, onClose, onSaved, onUncertainChange }: Props) {
  const [client] = useState(() => new RoutineEditorDraft(origin, body => routineLibraryCall(scope, body)));
  const state = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getSnapshot), config = state.config;
  const [catalog, setCatalog] = useState(library.exercises), [partId, setPartId] = useState(config.circuits[0]?.id ?? ""), [blockId, setBlockId] = useState(""), [roundIndex, setRoundIndex] = useState(0);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [uncertain, setUncertain] = useState(false);
  const pendingSave = useRef<{ body: Record<string, unknown>; config: RoutineTimerConfig; version: number } | null>(null), alive = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null), blockHeading = useRef<HTMLHeadingElement>(null), selectionHeading = useRef<HTMLHeadingElement>(null);
  const blockButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  function openBlock(id: string) { setBlockId(id); requestAnimationFrame(() => blockHeading.current?.focus()); }
  function backToBlocks() { const id = blockId; setBlockId(""); requestAnimationFrame(() => blockButtons.current[id]?.focus()); }
  useEffect(() => { alive.current = true; heading.current?.focus(); client.activate(); return () => { alive.current = false; client.dispose(); }; }, [client]);
  const supported = config.circuits.length > 0, parts = routineParts(config), part = parts.find(p => p.id === partId) ?? config.circuits[0];
  const block = part?.blocks.find(b => b.id === blockId), round = part?.rounds[Math.min(roundIndex, part.rounds.length - 1)], selection = block && round?.selections[block.id];
  const errors = validateRoutine(config), locked = busy || uncertain || !library.writable || !!state.conflict;
  function change(next: RoutineTimerConfig) { setError(""); client.change(next); }
  function editPart(edit: Parameters<typeof editRoutinePart>[2]) { if (part) change(editRoutinePart(config, part.id, edit)); }
  function perform(action: () => RoutineTimerConfig) { try { change(action()); } catch (failure) { setError((failure as Error).message); } }
  async function save(copy: boolean) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      assertRoutineCircuits(client.getSnapshot().config);
      if (!pendingSave.current) {
        let current = client.getSnapshot(); const normalized = libraryConfig(current.config);
        if (copy && current.sourceId) { client.detach({ ...normalized, id: crypto.randomUUID() }); current = client.getSnapshot(); }
        if (!await client.flush()) return;
        current = client.getSnapshot();
        if (current.sourceId && current.sourceVersion === null) throw new Error("Este borrador no conserva la versión del original. Guardalo como una copia para no sobrescribir cambios ajenos.");
        const value = libraryConfig(current.config), version = current.sourceId ? current.sourceVersion! : 0;
        pendingSave.current = { body: { action: "saveRoutine", config: value, version, draftVersion: current.draftVersion }, config: value, version };
      }
      const pending = pendingSave.current;
      onUncertainChange(true); setUncertain(true);
      let result: RoutineLibraryState;
      try { result = await routineLibraryCall(scope, pending.body); }
      catch (failure) {
        const remote = await routineLibraryCall(scope).catch(() => null);
        const saved = remote?.routines.find(r => r.id === pending.config.id && !r.deletedAt);
        if (remote && saved && (pending.version === 0 || saved.version === pending.version + 1) && canonicalEditorValue(saved.config) === canonicalEditorValue(pending.config)) result = remote;
        else {
          if (!alive.current) return;
          if ((failure as { status?: number }).status) { pendingSave.current = null; setUncertain(false); onUncertainChange(false); }
          throw failure;
        }
      }
      if (!alive.current) return;
      pendingSave.current = null; setUncertain(false); onUncertainChange(false); onSaved(result, pending.config);
    } catch (failure) { if (alive.current) setError((failure as Error).message); }
    finally { if (alive.current) setBusy(false); }
  }
  async function close() { if (await client.flush() && alive.current) onClose(); }
  async function refreshCatalog() { setBusy(true); setError(""); try { const data = await routineLibraryCall(scope); if (alive.current) setCatalog(data.exercises); } catch (failure) { if (alive.current) setError((failure as Error).message); } finally { if (alive.current) setBusy(false); } }
  const activeCatalog = catalog.filter(item => !item.deletedAt).map(item => item.exercise);
  return <section className={styles.editor} aria-label="Editor de rutina" data-testid="routine-editor">
    <h3 ref={heading} tabIndex={-1}>Editar rutina</h3><p>Borrador privado. Al guardar la rutina se comparte con tu familia; tus notas siguen aparte.</p>
    <p role="status" className={styles.status}>{state.saving ? "Guardando borrador…" : state.dirty ? "Hay cambios pendientes en el borrador." : "Borrador privado guardado."}</p>
    <p className={styles.total}>Duración total: {focusClock(routineTotalSeconds(config) * 1000)} · {routineTotalSeconds(config)} segundos, incluidos descansos y cambios de lado.</p>
    {(error || state.error) && <p role="alert" className={styles.errors}>{error || state.error}</p>}
    {!supported ? <p role="alert">Esta rutina tiene varios circuitos. Podés ejecutarla; su edición estará disponible en la próxima entrega. Se conservan todos sus circuitos.</p> : <>
      {state.conflict && <section className={styles.panel} aria-label="Conflicto de borrador"><h4>El borrador remoto cambió</h4><p>Remoto: {state.conflict.draft?.config.name ?? "Sin borrador"}. Tu copia: {config.name}.</p><button type="button" onClick={() => client.resolveConflict(true)}>Reemplazar borrador remoto con mi copia</button>{state.conflict.draft && <button type="button" onClick={() => { if (window.confirm("¿Usar el borrador remoto y descartar los cambios locales?")) client.resolveConflict(false); }}>Usar borrador remoto</button>}</section>}
      {errors.length > 0 && <section className={styles.errors} aria-label="Errores de la rutina"><h4>Corregí antes de guardar la rutina o iniciarla</h4><p>El borrador puede conservarse incompleto.</p><ul tabIndex={0} aria-label="Detalle de errores">{errors.slice(0, 100).map((item, index) => <li key={index}>{formatRoutineError(item)}</li>)}</ul>{errors.length > 100 && <p>{errors.length} errores en total.</p>}</section>}
      <fieldset className={styles.panel} hidden={!!block} disabled={locked}><legend>Estructura de la rutina</legend>
        <label>Nombre de la rutina<input maxLength={120} value={config.name} onChange={e => change({ ...config, name: e.target.value })} /></label>
        <div className={styles.actions}>{(["warmup", "cooldown"] as const).map(key => <button key={key} type="button" onClick={() => {
          if (config[key] && !window.confirm("¿Quitar esta parte y sus selecciones del borrador?")) return;
          const added = config[key] ? null : newRoutinePart(key === "warmup" ? "Entrada en calor" : "Cierre"); change({ ...config, [key]: added }); if (added) setPartId(added.id); else setPartId(config.circuits[0].id); setBlockId(""); setRoundIndex(0);
        }}>{config[key] ? "Quitar" : "Agregar"} {key === "warmup" ? "entrada en calor" : "cierre"}</button>)}</div>
        <section aria-label="Circuitos"><h4>Circuitos en orden de ejecución</h4>
          <ol className={styles.list}>{config.circuits.map((c, index) => <li key={c.id}>
            <strong>{index + 1}. {c.name || "Sin nombre"}</strong>
            <div className={styles.actions}>
              <button type="button" disabled={index === 0} onClick={() => change(moveRoutineCircuit(config, c.id, -1))}>Subir circuito {index + 1}</button>
              <button type="button" disabled={index === config.circuits.length - 1} onClick={() => change(moveRoutineCircuit(config, c.id, 1))}>Bajar circuito {index + 1}</button>
              <button type="button" onClick={() => perform(() => duplicateRoutineCircuit(config, c.id))}>Duplicar circuito {index + 1}</button>
              <button type="button" disabled={config.circuits.length === 1} onClick={() => { if (window.confirm("¿Eliminar este circuito y todas sus vueltas del borrador?")) { change(removeRoutineCircuit(config, c.id)); if (partId === c.id) setPartId(config.circuits.find(p => p.id !== c.id)!.id); setRoundIndex(0); } }}>Eliminar circuito {index + 1}</button>
            </div></li>)}</ol>
          <button type="button" onClick={() => perform(() => { const next = addRoutineCircuit(config); setPartId(next.circuits.at(-1)!.id); setRoundIndex(0); return next; })}>Agregar circuito</button>
        </section>
        <label>Parte de la rutina<select aria-label="Parte de la rutina" value={part?.id ?? ""} onChange={e => { setPartId(e.target.value); setRoundIndex(0); setBlockId(""); }}>{parts.map(p => <option key={p.id} value={p.id}>{p.name || "Sin nombre"}</option>)}</select></label>
        {part && <><label>Nombre de esta parte<input maxLength={120} value={part.name} onChange={e => editPart(p => { p.name = e.target.value; })} /></label>
        {config.circuits.some(c => c.id === part.id) ? <label>Cantidad de vueltas<select aria-label="Cantidad de vueltas" value={part.rounds.length} onChange={e => { const count = Number(e.target.value); if (count < part.rounds.length && !window.confirm("¿Reducir las vueltas? Se perderán las selecciones de las vueltas quitadas en este borrador.")) return; perform(() => routineRounds(config, part.id, count)); setRoundIndex(0); }}>{!part.rounds.length && <option value={0}>Elegí la cantidad</option>}{Array.from({ length: 100 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select></label> : <p>Entrada en calor y cierre tienen una vuelta.</p>}
        <p className={styles.help}>Elegí un bloque para editar su tiempo y los ejercicios de cada vuelta.</p><ol className={styles.list}>{part.blocks.map((b, index) => <li key={b.id}><button ref={node => { blockButtons.current[b.id] = node; }} type="button" onClick={() => openBlock(b.id)}>Editar bloque {index + 1}: {b.name || "Sin nombre"} · {focusClock(b.durationSeconds * 1000)}</button><div className={styles.actions}><button type="button" disabled={index === 0} onClick={() => perform(() => moveRoutineBlock(config, part.id, b.id, -1))}>Subir bloque {index + 1}</button><button type="button" disabled={index === part.blocks.length - 1} onClick={() => perform(() => moveRoutineBlock(config, part.id, b.id, 1))}>Bajar bloque {index + 1}</button><button type="button" onClick={() => { if (window.confirm("¿Quitar este bloque y sus selecciones de todas las vueltas?")) perform(() => removeRoutineBlock(config, part.id, b.id)); }}>Eliminar bloque {index + 1}</button></div></li>)}</ol>
        <div className={styles.actions}><button type="button" onClick={() => perform(() => addRoutineBlock(config, part.id, "work"))}>Agregar bloque de ejercicio</button><button type="button" onClick={() => perform(() => addRoutineBlock(config, part.id, "rest"))}>Agregar bloque de descanso</button></div></>}
      </fieldset>
      {part && block && <fieldset className={styles.panel} disabled={locked}><legend>Bloque seleccionado</legend>
        <button type="button" onClick={backToBlocks}>Volver a bloques</button>
        <h4 ref={blockHeading} tabIndex={-1}>{part.name} · bloque {part.blocks.indexOf(block) + 1}</h4>
        {!config.circuits.some(c => c.id === part.id) && <p>Esta parte se ejecuta una sola vez.</p>}
        <label>Nombre del bloque<input maxLength={80} value={block.name} onChange={e => editPart(p => { p.blocks.find(b => b.id === block.id)!.name = e.target.value; })} /></label>
        <div className={styles.row}><RoutineDurationFields key={block.id} label="Duración del bloque" seconds={block.durationSeconds} onChange={seconds => editPart(p => { p.blocks.find(b => b.id === block.id)!.durationSeconds = seconds; })} /><label>Tipo de bloque<select aria-label="Tipo de bloque" value={block.kind} onChange={e => { if (block.kind === "work" && !window.confirm("¿Convertirlo en descanso y quitar sus ejercicios en todas las vueltas?")) return; editPart(p => { p.blocks.find(b => b.id === block.id)!.kind = e.target.value as "work" | "rest"; for (const r of p.rounds) delete r.selections[block.id]; }); }}><option value="work">Ejercicio</option><option value="rest">Descanso</option></select></label></div>
        {block.kind === "work" && round && <>
          <label>Vuelta para este bloque<select aria-label="Vuelta para este bloque" value={round.id} onChange={e => setRoundIndex(part.rounds.findIndex(r => r.id === e.target.value))}>{part.rounds.map((r, i) => <option key={r.id} value={r.id}>Vuelta {i + 1}</option>)}</select></label>
          <section aria-label="Selección de esta vuelta">
            <h4 ref={selectionHeading} tabIndex={-1}>{selection ? selection.exercise.name : "Sin ejercicio seleccionado"}</h4>
            {selection && <details><summary>Instrucciones de la selección actual</summary><p>{selection.exercise.description}</p></details>}
            <RoutineExercisePicker key={`${part.id}:${block.id}:${round.id}:${selection?.exercise.id ?? "empty"}`} exercises={selection ? routineAlternatives(selection, activeCatalog) : activeCatalog} replacement={!!selection} onChoose={exercise => {
              perform(() => chooseRoutineExercise(config, part.id, round.id, block.id, exercise));
              requestAnimationFrame(() => selectionHeading.current?.focus());
            }} />
          </section>
          {selection && <>
            <p className={styles.help}>Para vincular otra alternativa, editá la ficha en Ejercicios y actualizá explícitamente esta copia. No se cambian otras vueltas.</p>
            <button type="button" onClick={() => { const current = activeCatalog.find(ex => ex.id === selection.exercise.id); if (current && window.confirm("¿Actualizar esta selección desde el catálogo? Se reemplazarán sus instrucciones y etapas editadas; se conserva la duración del bloque.")) editPart(p => { p.rounds.find(r => r.id === round.id)!.selections[block.id] = { exercise: structuredClone(current), stages: structuredClone(current.stages) }; }); }} disabled={!activeCatalog.some(ex => ex.id === selection.exercise.id)}>Actualizar esta ficha desde el catálogo</button>
            <RoutineStagesEditor key={`${part.id}:${block.id}:${round.id}:${selection.exercise.id}`} stages={selection.stages} seconds={block.durationSeconds} onChange={stages => editPart(p => { p.rounds.find(r => r.id === round.id)!.selections[block.id].stages = stages; })} />
            <button type="button" onClick={() => { if (window.confirm("¿Aplicar estas etapas a todas las vueltas con este ejercicio dentro de esta parte? Revisá los repartos de cada bloque.")) editPart(p => { Object.assign(p, applyRoutineStages(p, selection.exercise.id, selection.stages)); }); }}>Aplicar a todas las vueltas con este ejercicio</button>
          </>}
        </>}
      </fieldset>}
    </>}
    <div className={styles.actions}>
      <button type="button" disabled={busy || uncertain || !supported || !library.writable || !!state.conflict} onClick={() => void client.flush()}>Guardar borrador</button>
      {supported && !uncertain && <><button type="button" disabled={locked || errors.length > 0 || (!!state.sourceId && state.sourceVersion === null)} onClick={() => void save(false)}>{state.sourceId ? "Guardar original" : "Guardar rutina"}</button>{state.sourceId && <button type="button" disabled={locked || errors.length > 0} onClick={() => void save(true)}>Guardar como nueva rutina</button>}</>}
      {uncertain && <button type="button" disabled={busy} onClick={() => void save(false)}>Reintentar guardado</button>}
      <button type="button" disabled={busy || uncertain} onClick={() => void close()}>Volver a biblioteca</button>
      {!!state.error && !uncertain && <button type="button" disabled={busy} onClick={() => { if (window.confirm("¿Salir conservando solo el último borrador confirmado? Podrías perder los cambios que no se pudieron guardar.")) onClose(); }}>Salir sin guardar cambios pendientes</button>}
      <button type="button" disabled={busy || uncertain} onClick={() => void refreshCatalog()}>Actualizar catálogo disponible</button>
    </div>
    {state.sourceId && state.sourceVersion === null && <p>La versión del original de este borrador antiguo es desconocida. Podés guardarlo como una rutina nueva.</p>}
    {uncertain && <p role="status">Guardado sin confirmar. Reintentá la misma operación antes de salir.</p>}
  </section>;
}
