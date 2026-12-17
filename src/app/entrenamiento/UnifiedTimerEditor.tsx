"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { RoutineLibraryState, PersonalRoutineNote } from "@/lib/training/routine-library";
import { selectionKey, routineSelections } from "@/lib/training/routine-library";
import { RoutineEditorDraft, type RoutineEditorOrigin } from "@/lib/training/routine-editor-client";
import { unifiedTimerCall } from "@/lib/training/unified-timer-client";
import { addSimpleStep, clonePart, simplePart, unifiedConfig, unifiedRounds, type TimerVisibility } from "@/lib/training/unified-timer";
import { routineParts, routineTotalSeconds } from "@/lib/training/routine-editor";
import { validateRoutine, formatRoutineError, type RoutineCircuit, type RoutineTimerConfig } from "@/lib/training/routine-timer";
import { focusClock } from "@/lib/training/focus-presentation";
import RoutineDurationFields from "./RoutineDurationFields";
import RoutineStagesEditor from "./RoutineStagesEditor";
import RoutineExercisePicker from "./RoutineExercisePicker";
import styles from "./unified-timers.module.css";
type Props = { scope: string; origin: RoutineEditorOrigin; kind: "timer" | "block"; visibility: TimerVisibility; library: RoutineLibraryState; onClose: () => void; onSaved: (state: RoutineLibraryState) => void; onLibraryChange: (state: RoutineLibraryState) => void; onStart: (config: RoutineTimerConfig, sourceId: string | null) => void; onUncertainChange: (value: boolean) => void };
export default function UnifiedTimerEditor({ scope, origin, kind, visibility: initialVisibility, library, onClose, onSaved, onLibraryChange, onStart, onUncertainChange }: Props) {
  const [client] = useState(() => new RoutineEditorDraft(origin, kind === "timer" ? body => unifiedTimerCall(scope, body) : async body => ({ ...library, draft: { config: body!.config as RoutineTimerConfig, sourceId: null, sourceVersion: null, version: 1 } }), 700, unifiedConfig));
  const state = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getSnapshot), config = state.config;
  const [visibility, setVisibility] = useState(initialVisibility), [busy, setBusy] = useState(false), [error, setError] = useState(""), [uncertain, setUncertain] = useState(false);
  const [rounds, setRounds] = useState<Record<string, number>>({}), [notes, setNotes] = useState<Record<string,string>>({});
  const pendingPurpose = useRef<"main"|"block"|"notes">("main");
  const pending = useRef<Record<string,unknown> | null>(null), dirty = useRef(false), heading = useRef<HTMLHeadingElement>(null), alive = useRef(false);
  useEffect(() => { alive.current = true; heading.current?.focus(); if (kind === "timer") client.activate(); return () => { alive.current = false; client.dispose(); }; }, [client,kind]);
  useEffect(() => { const leave = (event: BeforeUnloadEvent) => { if (dirty.current || uncertain) event.preventDefault(); }; window.addEventListener("beforeunload",leave); return () => window.removeEventListener("beforeunload",leave); },[uncertain]);
  const errors = validateRoutine(config), locked = busy || uncertain || !library.writable || !!state.conflict;
  const parts = routineParts(config);
  const savedNotes = library.notes.find(n => n.routineId === origin.sourceId);
  function change(next: RoutineTimerConfig) { dirty.current = true; client.change(next); setError(""); }
  function edit(id: string, apply: (part: RoutineCircuit) => void) { const next = structuredClone(config); const p = routineParts(next).find(p => p.id === id); if (p) { apply(p); change(next); } }
  function movePart(id: string, offset: number) { const next = structuredClone(config), i = next.circuits.findIndex(p => p.id === id), j = i + offset; if (j >= 0 && j < next.circuits.length) { [next.circuits[i],next.circuits[j]]=[next.circuits[j],next.circuits[i]]; change(next); } }
  async function save(copy = false) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      if (!pending.current) {
        let value = unifiedConfig(config);
        if (copy) value = { ...value, id: crypto.randomUUID() };
        if (kind === "timer" && !await client.flush()) return;
        pending.current = { action: kind === "timer" ? "saveRoutine" : "saveBlock", config: value, version: copy ? 0 : origin.sourceVersion ?? 0, visibility, ...(kind === "timer" ? { draftVersion: client.getSnapshot().draftVersion } : {}) };
      }
      setUncertain(true); onUncertainChange(true);
      const result = await unifiedTimerCall(scope,pending.current);
      if (!alive.current) return;
      const purpose = pendingPurpose.current; pendingPurpose.current = "main"; pending.current = null; setUncertain(false); onUncertainChange(false);
      if (purpose === "main") { dirty.current = false; onSaved(result); }
      else { onLibraryChange(result); if (purpose === "notes") setNotes({}); setError(purpose === "block" ? "Bloque guardado." : "Notas guardadas."); }
    } catch (failure) { if (alive.current) { setError((failure as Error).message); if ((failure as {status?:number}).status) { pending.current = null; pendingPurpose.current = "main"; setUncertain(false); onUncertainChange(false); } } }
    finally { if (alive.current) setBusy(false); }
  }
  async function close() { if (uncertain || busy) return; if (Object.keys(notes).length && !window.confirm("¿Descartar las notas sin guardar?")) return; if (kind === "timer") { if (!await client.flush()) return; } else if (dirty.current && !window.confirm("¿Descartar los cambios del bloque?")) return; onClose(); }
  async function start() { setBusy(true); try { if (!await client.flush()) return; onStart(unifiedConfig(config),origin.sourceId); } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); } }
  async function saveBlock(part: RoutineCircuit) {
    const name = window.prompt("Nombre del bloque",part.name); if (!name?.trim()) return;
    const id = crypto.randomUUID(), value = { schemaVersion: 2 as const, id, name: name.trim(), warmup: null, cooldown: null, circuits: [{ ...clonePart(part),name:name.trim() }] };
    try { pending.current = {action:"saveBlock",config:unifiedConfig(value),version:0,visibility}; pendingPurpose.current = "block"; await save(); } catch (failure) { setError((failure as Error).message); } 
  }
  async function saveNotes() {
    if (!origin.sourceId) return;
    const values: PersonalRoutineNote[] = routineSelections(config).map(a => ({ circuitId:a.circuitId,roundId:a.roundId,blockId:a.blockId,exerciseId:a.exerciseId,text:notes[selectionKey(a)] ?? savedNotes?.notes.find(n => selectionKey(n) === selectionKey(a))?.text ?? "" })).filter(n => n.text.trim());
    pending.current = {action:"notes",routineId:origin.sourceId,version:savedNotes?.version ?? 0,notes:values}; pendingPurpose.current = "notes"; await save();
  }
  return <section className={styles.editor} aria-label={kind === "timer" ? "Editar temporizador" : "Editar bloque"}>
    <header className={styles.header}><button disabled={busy || uncertain} onClick={() => void close()}>← Biblioteca</button><h2 ref={heading} tabIndex={-1}>{kind === "timer" ? "Temporizador" : "Bloque reutilizable"}</h2></header>
    {(error || state.error) && <p role="status" className={styles.notice}>{error || state.error}</p>}
    {state.conflict && <section role="alert"><p>El borrador cambió en otro dispositivo. Tu copia se conserva.</p><button onClick={() => client.resolveConflict(true)}>Conservar mi copia</button><button onClick={() => { if (window.confirm("¿Descartar los cambios locales?")) client.resolveConflict(false); }}>Usar borrador guardado</button></section>}
    <fieldset disabled={locked} className={styles.fields}>
      <label>Nombre<input maxLength={120} value={config.name} onChange={e => change({...config,name:e.target.value})} /></label>
      <label>Guardar para<select value={visibility} onChange={e => setVisibility(e.target.value as TimerVisibility)} ><option value="personal">Solo para mí</option><option value="family">Mi familia</option></select></label>
      {origin.sourceId && visibility!==initialVisibility && <p>Para cambiar quién lo ve, guardá una copia.</p>}
      {parts.map(part => <section key={part.id} className={styles.group}>
        <div className={styles.groupHeading}><strong>{part.name}</strong><span>{part.rounds.length} {part.rounds.length === 1 ? "vuelta" : "vueltas"}</span></div>
        <ol className={styles.steps}>{part.blocks.map((block,index) => {
          const roundIndex = Math.min(rounds[block.id] ?? 0,part.rounds.length-1), round = part.rounds[roundIndex], selection = round?.selections[block.id];
          return <li key={block.id}><details><summary><span className={styles.stepNumber}>{index+1}</span><span>{selection?.exercise.name ?? block.name}</span><strong>{focusClock(block.durationSeconds*1000)}</strong></summary>
            <div className={styles.stepEditor}><label>Nombre del paso<input maxLength={80} value={block.name} onChange={e => edit(part.id,p => { p.blocks[index].name=e.target.value; for (const r of p.rounds) { const selected=r.selections[block.id]; if (selected && selected.exercise.name===block.name) { selected.exercise.name=e.target.value; if (selected.exercise.description===block.name) selected.exercise.description=e.target.value; } } })} /></label>
              <RoutineDurationFields label="Duración" seconds={block.durationSeconds} onChange={seconds => edit(part.id,p => {p.blocks[index].durationSeconds=seconds;})} />
              {block.kind === "work" && round && <details><summary>Ejercicio e indicaciones</summary>
                {part.rounds.length>1 && <label>Vuelta<select value={roundIndex} onChange={e => setRounds({...rounds,[block.id]:Number(e.target.value)})}>{part.rounds.map((r,i) => <option key={r.id} value={i}>{i+1}</option>)}</select></label>}
                <RoutineExercisePicker exercises={library.exercises.filter(e => !e.deletedAt).map(e => e.exercise)} replacement={false} onChoose={exercise => edit(part.id,p => {p.rounds[roundIndex].selections[block.id]={exercise:structuredClone(exercise),stages:structuredClone(exercise.stages)};})} />
                {selection && <><label>Indicaciones<textarea value={selection.exercise.description} maxLength={2000} onChange={e => edit(part.id,p => {p.rounds[roundIndex].selections[block.id].exercise.description=e.target.value;})} /></label><RoutineStagesEditor stages={selection.stages} seconds={block.durationSeconds} onChange={stages => edit(part.id,p => {p.rounds[roundIndex].selections[block.id].stages=stages;})} />{part.rounds.length>1 && <button onClick={() => edit(part.id,p => { for (const r of p.rounds) r.selections[block.id]=structuredClone(selection); })}>Usar este ejercicio en todas las vueltas</button>}</>}
              </details>}
              <div className={styles.actions}>{[-1,1].map(offset => <button key={offset} disabled={index+offset<0 || index+offset>=part.blocks.length} onClick={() => edit(part.id,p => { [p.blocks[index],p.blocks[index+offset]]=[p.blocks[index+offset],p.blocks[index]]; })}>{offset<0 ? "Subir" : "Bajar"} paso {index+1}</button>)}<button onClick={() => edit(part.id,p => {const copy={...block,id:crypto.randomUUID()};p.blocks.splice(index+1,0,copy);for(const r of p.rounds) if(r.selections[block.id]) r.selections[copy.id]=structuredClone(r.selections[block.id]);})}>Duplicar paso</button><button onClick={() => {if(window.confirm("¿Eliminar este paso?")) edit(part.id,p => {p.blocks.splice(index,1);for(const r of p.rounds) delete r.selections[block.id];});}}>Eliminar paso</button></div>
            </div>
          </details></li>;
        })}</ol>
        <div className={styles.actions}><button disabled={parts.reduce((n,p)=>n+p.blocks.length,0)>=50} onClick={() => edit(part.id,p => Object.assign(p,addSimpleStep(p,"work")))}>Agregar ejercicio</button><button disabled={parts.reduce((n,p)=>n+p.blocks.length,0)>=50} onClick={() => edit(part.id,p => Object.assign(p,addSimpleStep(p,"rest")))}>Agregar descanso</button></div>
        <details><summary>Ajustes del bloque</summary><div className={styles.stepEditor}>
          <label>Nombre del bloque<input maxLength={120} value={part.name} onChange={e => edit(part.id,p => {p.name=e.target.value;})} /></label>
          {config.circuits.some(p => p.id===part.id) && <label>Vueltas<input type="number" inputMode="numeric" min={1} max={100} value={part.rounds.length || ""} onChange={e => {const count=Number(e.target.value);if(count<1||count>100) return;if(count<part.rounds.length&&!window.confirm("¿Quitar las últimas vueltas y sus selecciones?")) return;change(unifiedRounds(config,part.id,count));}} /></label>}
          <label>Segundos entre pasos<input type="number" inputMode="numeric" min={0} max={60} value={part.changeSeconds === -1 ? "" : part.changeSeconds ?? 0} onChange={e => edit(part.id,p => {p.changeSeconds=Number(e.target.value);})} /></label>
          {part.blocks.at(-1)?.kind === "rest" && <label><input type="checkbox" checked={part.omitFinalRest ?? false} onChange={e => edit(part.id,p => {p.omitFinalRest=e.target.checked;})} />Omitir descanso final</label>}
          <div className={styles.actions}>{kind === "timer" && <button onClick={() => void saveBlock(part)}>Guardar este bloque</button>}{config.circuits.some(p => p.id===part.id) && kind === "timer" && <><button onClick={() => change({...config,circuits:[...config.circuits,clonePart(part)]})}>Duplicar bloque</button><button disabled={config.circuits[0]?.id===part.id} onClick={() => movePart(part.id,-1)}>Subir bloque</button><button disabled={config.circuits.at(-1)?.id===part.id} onClick={() => movePart(part.id,1)}>Bajar bloque</button></>}
          <button onClick={() => {if(!window.confirm("¿Eliminar este bloque?")) return;change({...config,warmup:config.warmup?.id===part.id?null:config.warmup,cooldown:config.cooldown?.id===part.id?null:config.cooldown,circuits:config.circuits.filter(p => p.id!==part.id)});}}>Eliminar bloque</button></div>
        </div></details>
      </section>)}
      {kind === "timer" && <><div className={styles.actions}><button onClick={() => change({...config,circuits:[...config.circuits,addSimpleStep(simplePart(`Bloque ${config.circuits.length+1}`),"work")]})}>Agregar bloque</button></div>
        <details><summary>Agregar bloque guardado</summary><div className={styles.savedBlocks}>{library.blocks?.filter(b => !b.deletedAt).map(b => <button key={b.id} onClick={() => change({...config,circuits:[...config.circuits,clonePart(b.config.circuits[0])]})}>{b.config.name} · {b.visibility === "family" ? "Familiar" : "Personal"}</button>)}{!library.blocks?.some(b => !b.deletedAt) && <p>Todavía no hay bloques guardados.</p>}</div></details>
        <details><summary>Calentamiento y cierre</summary><div className={styles.actions}>{(["warmup","cooldown"] as const).map(key => <button key={key} disabled={!!config[key]} onClick={() => change({...config,[key]:addSimpleStep(simplePart(key==="warmup"?"Calentamiento":"Cierre"),"work")})}>Agregar {key==="warmup"?"calentamiento":"cierre"}</button>)}</div></details>
      </>}
      {kind === "timer" && origin.sourceId && <details><summary>Mis notas privadas</summary><p>Guardá el temporizador antes de anotar sobre ejercicios nuevos.</p>{routineSelections(config).map(a => <label key={selectionKey(a)}>{a.label} · {a.selection.exercise.name}<textarea maxLength={2000} rows={2} value={notes[selectionKey(a)] ?? savedNotes?.notes.find(n=>selectionKey(n)===selectionKey(a))?.text ?? ""} onChange={e => setNotes({...notes,[selectionKey(a)]:e.target.value})} /></label>)}<button disabled={!Object.keys(notes).length} onClick={() => void saveNotes()}>Guardar mis notas</button></details>}
    </fieldset>
    {errors.length>0 && <details className={styles.validation}><summary>Revisá {errors.length} {errors.length===1?"dato":"datos"} para iniciar o guardar</summary><ul>{errors.slice(0,30).map((e,i)=><li key={i}>{formatRoutineError(e)}</li>)}</ul></details>}
    {Object.keys(notes).length>0 && <p role="status">Guardá tus notas privadas antes de continuar.</p>}
    <footer className={styles.dock}><div><small>Duración total</small><strong>{errors.length ? "Pendiente" : focusClock(routineTotalSeconds(config)*1000)}</strong>{kind==="timer"&&<small role="status">{state.saving?"Guardando borrador…":state.dirty?"Borrador pendiente":"Borrador guardado"}</small>}</div><div className={styles.actions}>
      {uncertain ? <button disabled={busy} onClick={() => void save()}>Reintentar guardado</button> : <><button disabled={locked||errors.length>0||Object.keys(notes).length>0||!!origin.sourceId&&visibility!==initialVisibility} onClick={() => void save()}>Guardar{origin.sourceId?" cambios":""}</button>{origin.sourceId&&<button disabled={locked||errors.length>0||Object.keys(notes).length>0} onClick={() => void save(true)}>Guardar copia</button>}{kind==="timer"&&<button className={styles.primary} disabled={locked||errors.length>0||Object.keys(notes).length>0} onClick={() => void start()}>Iniciar</button>}</>}
    </div></footer>
  </section>;
}
