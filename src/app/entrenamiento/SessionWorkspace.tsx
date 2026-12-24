"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { routineLibraryCall } from "@/lib/training/routine-library-client";
import type { RoutineLibraryState } from "@/lib/training/routine-library";
import { blankSession, category, CATEGORIES, importSession, exportSession } from "@/lib/training/session-workspace";
import { createRoutineRun, tickRoutineRun, validateRoutine, type RoutineTimerConfig, type TimerExercise } from "@/lib/training/routine-timer";
import { pauseBlockRun, resumeBlockRun, type BlockRun } from "@/lib/training/block-timer";
import styles from "./session-workspace.module.css";
import FocusScreen from "./FocusScreen";
import PhaseFields from "./PhaseFields";
import { routineScreen } from "@/lib/training/routine-presentation";
import { focusClock } from "@/lib/training/focus-presentation";
import { generateRoutinePhases } from "@/lib/training/routine-timer";

const uid = () => crypto.randomUUID();
const duration = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const total = (c: RoutineTimerConfig) => [c.warmup, ...c.circuits, c.cooldown].reduce((sum, part) => sum + (part ? part.blocks.reduce((n, b) => n + b.durationSeconds, 0) * part.rounds.length : 0), 0);
export default function SessionWorkspace({ scope, today, writable }: { scope: string; today: string; writable: boolean }) {
  const [data, setData] = useState<RoutineLibraryState | null>(null);
  const [tab, setTab] = useState<"sessions" | "exercises">("sessions");
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [query, setQuery] = useState(""), [filter, setFilter] = useState("");
  const [edit, setEdit] = useState<RoutineTimerConfig | null>(null), [version, setVersion] = useState(0);
  const [exerciseCategory, setExerciseCategory] = useState("ZM");
  const [exercise, setExercise] = useState<TimerExercise | null>(null), [ev, setEv] = useState(0);
  const [importing, setImporting] = useState(false), [json, setJson] = useState("");
  const [preview, setPreview] = useState<RoutineTimerConfig | null>(null);
  const [runConfig, setRunConfig] = useState<RoutineTimerConfig | null>(null);
  const [snapshot, setSnapshot] = useState<ReturnType<typeof tickRoutineRun> | null>(null);
  const phases = useMemo(() => runConfig ? generateRoutinePhases(runConfig) : [], [runConfig]);
  const screen = useMemo(() => routineScreen(phases, snapshot?.phaseIndex ?? 0, snapshot?.paused ?? false), [phases, snapshot?.phaseIndex, snapshot?.paused]);
  const [note, setNote] = useState("");
  const [summary, setSummary] = useState(false), [effort, setEffort] = useState("");
  const [recovery, setRecovery] = useState<{ config: RoutineTimerConfig; id: string; elapsed: number } | null>(null);
  const recoveryKey = `family-training-workspace:${scope}`;
  const run = useRef<BlockRun | null>(null), sessionId = useRef(""), audio = useRef<AudioContext | null>(null);
  const call = async (body?: Record<string, unknown>) => {
    const result = await routineLibraryCall(scope, body); setData(result); return result;
  };
  useEffect(() => { let live = true; routineLibraryCall(scope).then(v => { if (live) setData(v); }).catch(e => { if (live) setError(e.message); }); return () => { live = false; }; }, [scope]);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(recoveryKey);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (typeof saved.id === "string" && typeof saved.elapsed === "number" && !validateRoutine(saved.config).length && saved.elapsed >= 0 && saved.elapsed <= total(saved.config) * 1000) queueMicrotask(() => setRecovery(saved));
    } catch { /* Ignore invalid local checkpoints. */ }
  }, [recoveryKey]);
  async function action(fn: () => Promise<void>) { setBusy(true); setError(""); try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : "No se pudo completar la acción."); } finally { setBusy(false); } }
  useEffect(() => {
    if (!runConfig || summary) return;
    const timer = setInterval(() => {
      if (!run.current) return;
      const next = tickRoutineRun(run.current, performance.now(), Date.now());
      setSnapshot(next);
      try { localStorage.setItem(recoveryKey, JSON.stringify({ config: runConfig, id: sessionId.current, elapsed: Math.floor(next.elapsedMs) })); } catch { /* Storage may be unavailable. */ }
      if (next.complete) setSummary(true);
      if (next.sounds.length && audio.current) {
        const ctx = audio.current, osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.frequency.value = next.complete ? 880 : 620; gain.gain.value = .06;
        osc.connect(gain); gain.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + .12);
      }
    }, 100);
    return () => clearInterval(timer);
  }, [runConfig, summary, recoveryKey]);
  useEffect(() => {
    if (!runConfig || summary) return;
    let lock: WakeLockSentinel | undefined;
    const acquire = () => { if (document.visibilityState === "visible" && !run.current?.paused) navigator.wakeLock?.request("screen").then(v => { lock = v; }).catch(() => {}); };
    acquire(); document.addEventListener("visibilitychange", acquire);
    const protect = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", protect);
    return () => { void lock?.release(); document.removeEventListener("visibilitychange", acquire); window.removeEventListener("beforeunload", protect); };
  }, [runConfig, summary, snapshot?.paused]);
  const catalog = data?.exercises.filter(x => !x.deletedAt) ?? [];
  function update(fn: (c: RoutineTimerConfig) => void) { setEdit(old => { if (!old) return old; const copy = structuredClone(old); fn(copy); return copy; }); }
  function addBlock(index: number, ex?: TimerExercise) {
    update(c => {
      const part = c.circuits[index]; if (!part) return;
      const id = uid(); part.blocks.push({ id, name: ex?.name.slice(0, 80) ?? "Descanso", kind: ex ? "work" : "rest", durationSeconds: 60 });
      if (ex) part.rounds.forEach(r => { r.selections[id] = { exercise: structuredClone(ex), stages: [] }; });
    });
  }
  async function start(c: RoutineTimerConfig, source: string | null) {
    const id = uid();
    await call({ action: "start", sessionId: id, config: c, sourceId: source });
    sessionId.current = id;
    try { audio.current ??= new AudioContext(); await audio.current.resume(); } catch {}
    run.current = createRoutineRun(c, performance.now()); setSnapshot(tickRoutineRun(run.current, performance.now(), Date.now()));
    setSummary(false); setEffort(""); setNote(""); setRunConfig(c); setPreview(null);
  }
  function stop() { if (run.current) { setSnapshot(pauseBlockRun(run.current, performance.now(), Date.now()) as ReturnType<typeof tickRoutineRun>); setSummary(true); } }
  function restore() {
    if (!recovery) return;
    const r = createRoutineRun(recovery.config, performance.now());
    r.elapsedMs = recovery.elapsed; r.anchorElapsedMs = recovery.elapsed;
    let remaining = recovery.elapsed;
    for (const phase of r.phases) {
      const used = Math.min(remaining, phase.durationMs);
      if (phase.kind === "work") r.workMs += used; else r.restMs += used;
      remaining -= used;
      if (remaining <= 0) break;
    }
    pauseBlockRun(r, performance.now(), Date.now());
    run.current = r; sessionId.current = recovery.id;
    setRunConfig(recovery.config); setSnapshot(tickRoutineRun(r, performance.now(), Date.now()));
    setSummary(recovery.elapsed >= total(recovery.config)*1000); setRecovery(null);
  }
  function closeRun() { try { localStorage.removeItem(recoveryKey); } catch {} setRunConfig(null); run.current = null; setSnapshot(null); setSummary(false); }
  function download(name: string, content: string) {
    const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = name + ".json"; a.click(); URL.revokeObjectURL(url);
  }
  const visible = catalog.filter(x => (!filter || category(x.id) === filter) && `${x.id} ${x.exercise.name} ${x.exercise.description}`.toLowerCase().includes(query.toLowerCase()));
  return <section className={styles.workspace} data-focus-mode={runConfig && !summary ? "true" : undefined}>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {runConfig && snapshot ? <div className={summary ? styles.focus : undefined}>
      {summary ? <>
        <h2>Resumen del entrenamiento</h2><strong className={styles.clock}>{duration(snapshot.elapsedMs)}</strong>
        <p>Tiempo de sesión · {duration(total(runConfig) * 1000)} previstos</p>
        <label>Esfuerzo percibido (opcional)<select value={effort} onChange={e => setEffort(e.target.value)}><option value="">Sin indicar</option>{Array.from({length:10}, (_, i) => <option key={i}>{i+1}</option>)}</select></label>
        <p>Vueltas del bloque actual · {snapshot.phase ? Math.max(0, snapshot.phase.round - 1) : "Completadas"}</p>
        <label>Notas privadas (opcional)<textarea maxLength={2000} value={note} onChange={e => setNote(e.target.value)} /></label>
        <button disabled={busy || !writable || snapshot.elapsedMs < 1000} onClick={() => void action(async () => { await call({ action: "register", sessionId: sessionId.current, date: today, elapsedMs: Math.floor(snapshot.elapsedMs), effort: effort ? Number(effort) : null, ...(note.trim() ? { note: note.trim() } : {}) }); closeRun(); })}>Guardar en Diario</button>
        <button onClick={closeRun}>Descartar</button>
      </> : <FocusScreen {...screen}
        currentStep={snapshot.phaseIndex}
        progress={snapshot.totalMs ? snapshot.elapsedMs / snapshot.totalMs : 0}
        intervalProgress={snapshot.phase ? snapshot.phaseElapsedMs / snapshot.phase.durationMs : 0}
        urgent={!snapshot.paused && snapshot.remainingMs <= 3000}
        time={focusClock(snapshot.remainingMs)}
        total={`Sesión · ${focusClock(snapshot.elapsedMs)} / ${focusClock(snapshot.totalMs)} · Restan ${focusClock(snapshot.totalMs - snapshot.elapsedMs)}`}
        script={<ol>{phases.map((p,i) => <li key={i} aria-current={i === snapshot.phaseIndex ? "step" : undefined}>{p.presentation?.label || p.movement} · {focusClock(p.durationMs)}</li>)}</ol>}
        controls={<><button onClick={() => { if (!run.current) return; const s = run.current.paused ? resumeBlockRun(run.current, performance.now()) : pauseBlockRun(run.current, performance.now(), Date.now()); setSnapshot({ ...snapshot, ...s, phase: snapshot.phase }); }}>{snapshot.paused ? "Reanudar" : "Pausar"}</button><button onClick={stop}>Finalizar</button></>}
      />}
    </div> : edit ? <>
      <div className={styles.row}><button onClick={() => setEdit(null)}>Volver</button><h2>Editor de sesión</h2><button disabled={busy || !writable || !!validateRoutine(edit).length} onClick={() => void action(async () => { await call({ action: "saveRoutine", config: edit, version }); setEdit(null); })}>Guardar</button></div>
      <label>Nombre<input value={edit.name} maxLength={120} onChange={e => update(c => { c.name = e.target.value; })} /></label>
      <label>Indicaciones generales<textarea value={edit.guidance ?? ""} onChange={e => update(c => { c.guidance = e.target.value; })} /></label>
      {edit.circuits.map((part, i) => <fieldset key={part.id}><legend>Bloque {i+1}</legend>
        <label>Nombre del bloque<input value={part.name} onChange={e => update(c => { c.circuits[i].name = e.target.value; })} /></label>
        <label>Vueltas<input type="number" min="1" max="100" value={part.rounds.length} onChange={e => { const n = Number(e.target.value); if (n >= 1 && n <= 100) update(c => { const p = c.circuits[i]; while (p.rounds.length < n) p.rounds.push({ id: uid(), selections: structuredClone(p.rounds[0]?.selections ?? {}) }); p.rounds = p.rounds.slice(0,n); }); }} /></label>
        {part.blocks.map((b, j) => <div className={styles.item} key={b.id}>
          <b>{b.name}</b><label>Segundos<input type="number" min="1" max="3600" value={b.durationSeconds} onChange={e => update(c => { const p = c.circuits[i]; p.blocks[j].durationSeconds = Number(e.target.value); })} /></label>
          {b.kind === "work" && part.rounds.map((r, k) => <label key={r.id}>Vuelta {k+1}<select value={r.selections[b.id]?.exercise.id ?? ""} onChange={e => { const ex = catalog.find(x => x.id === e.target.value)?.exercise; if (ex) update(c => { c.circuits[i].rounds[k].selections[b.id] = { exercise: structuredClone(ex), stages: [] }; }); }}>{!catalog.some(x => x.id === r.selections[b.id]?.exercise.id) && <option value={r.selections[b.id]?.exercise.id}>{r.selections[b.id]?.exercise.name}</option>}{catalog.map(x => <option key={x.id} value={x.id}>{x.exercise.name}</option>)}</select></label>)}
          {b.kind === "work" && part.rounds.map((r, k) => <details key={r.id}><summary>Indicaciones y fases · vuelta {k+1}</summary>
            <label>Indicación<textarea value={r.selections[b.id]?.exercise.description ?? ""} onChange={e => update(c => { c.circuits[i].rounds[k].selections[b.id].exercise.description = e.target.value; })} /></label>
            {r.selections[b.id]?.stages.map((stage, m) => <div key={m}>
              <label>Segundos<input type="number" min="1" value={stage.durationSeconds} onChange={e => update(c => { const p = c.circuits[i]; p.rounds[k].selections[b.id].stages[m].durationSeconds = Number(e.target.value); p.blocks[j].durationSeconds = p.rounds[k].selections[b.id].stages.reduce((n,s) => n+s.durationSeconds,0); })} /></label>
              <label>Indicación<input value={stage.instruction} onChange={e => update(c => { c.circuits[i].rounds[k].selections[b.id].stages[m].instruction = e.target.value; })} /></label>
              <PhaseFields stage={stage} onChange={value => update(c => { c.circuits[i].rounds[k].selections[b.id].stages[m] = value; })} />
              <button onClick={() => update(c => { const p = c.circuits[i]; const stages = p.rounds[k].selections[b.id].stages; stages.splice(m,1); if (stages.length) p.blocks[j].durationSeconds = stages.reduce((n,s) => n+s.durationSeconds,0); })}>Quitar fase</button>
            </div>)}
            <button onClick={() => update(c => { const p = c.circuits[i]; const stages = p.rounds[k].selections[b.id].stages; if (!stages.length) stages.push({ durationSeconds: p.blocks[j].durationSeconds, instruction: "Trabajo" }); stages.push({ durationSeconds: 15, instruction: "Pausa", rest: true }); p.blocks[j].durationSeconds = stages.reduce((n,s) => n+s.durationSeconds,0); })}>＋ Fase de pausa</button>
          </details>)}
          <button disabled={!j} onClick={() => update(c => { const p = c.circuits[i]; [p.blocks[j-1], p.blocks[j]] = [p.blocks[j], p.blocks[j-1]]; })}>Subir</button>
          <button onClick={() => update(c => { const p = c.circuits[i]; p.blocks = p.blocks.filter(x => x.id !== b.id); p.rounds.forEach(r => delete r.selections[b.id]); })}>Quitar</button>
        </div>)}
        <select aria-label="Agregar ejercicio" value="" onChange={e => { const ex = catalog.find(x => x.id === e.target.value); if (ex) addBlock(i, ex.exercise); }}><option value="">＋ Ejercicio</option>{catalog.map(x => <option key={x.id} value={x.id}>{x.exercise.name}</option>)}</select>
        <button onClick={() => addBlock(i)}>＋ Descanso</button>
        <button onClick={() => update(c => { c.circuits.splice(i, 1); })}>Quitar bloque</button>
      </fieldset>)}
      <button onClick={() => update(c => { c.circuits.push({ id: uid(), name: "Circuito", blocks: [], rounds: [{ id: uid(), selections: {} }] }); })}>＋ Bloque</button>
      <p>Duración prevista · {duration(total(edit)*1000)}</p>
    </> : exercise ? <>
      <button onClick={() => setExercise(null)}>Volver</button><h2>Ficha de ejercicio</h2>
      <label>Categoría<select value={exerciseCategory} disabled={!!ev} onChange={e => setExerciseCategory(e.target.value)}>{Object.entries(CATEGORIES).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>Nombre<input value={exercise.name} onChange={e => setExercise({...exercise, name: e.target.value})} /></label>
      <label>Descripción<textarea value={exercise.description} onChange={e => setExercise({...exercise, description: e.target.value})} /></label>
      <button disabled={!writable || busy} onClick={() => void action(async () => { await call({ action: "saveExercise", exercise: ev ? exercise : { ...exercise, id: exerciseCategory + "9-" + exercise.id }, version: ev }); setExercise(null); })}>Guardar ficha</button>
    </> : importing ? <>
      <h2>Importar sesión</h2><input type="file" accept=".json,application/json" onChange={e => { const f = e.target.files?.[0]; if (f) void f.text().then(setJson); }} />
      <textarea aria-label="JSON de sesión" value={json} onChange={e => setJson(e.target.value)} />
      <button onClick={() => { try { const c = importSession(JSON.parse(json), catalog.map(x => x.exercise), uid()); setEdit(c); setVersion(0); setImporting(false); setError(""); } catch (e) { setError(e instanceof Error ? e.message : "JSON inválido."); } }}>Revisar importación</button>
      <button onClick={() => setImporting(false)}>Cancelar</button>
    </> : preview ? <>
      <button onClick={() => setPreview(null)}>Volver</button><h2>{preview.name}</h2><p>{duration(total(preview)*1000)} previstos</p>
      {preview.guidance && <p style={{ whiteSpace: "pre-line" }}>{preview.guidance}</p>}
      {preview.circuits.map(c => <p key={c.id}>{c.name} · {c.rounds.length} vuelta(s)</p>)}
      <button disabled={busy || !writable} onClick={() => void action(() => start(preview, preview.id))}>Iniciar sesión</button>
    </> : <>
      {recovery && <aside className={styles.item}><p>Hay una sesión interrumpida: {recovery.config.name}</p><button onClick={restore}>Recuperar en pausa</button><button onClick={() => { localStorage.removeItem(recoveryKey); setRecovery(null); }}>Descartar recuperación</button></aside>}
      <nav className={styles.row}><button aria-pressed={tab === "sessions"} onClick={() => setTab("sessions")}>Sesiones</button><button aria-pressed={tab === "exercises"} onClick={() => setTab("exercises")}>Ejercicios</button></nav>
      {!data && <p>Cargando biblioteca…</p>}
      {data && <button disabled={!writable || busy} onClick={() => void action(async () => { await call({ action: "initialize" }); })}>Incorporar catálogo inicial</button>}
      {tab === "sessions" ? <>
        <div className={styles.row}><h2>Sesiones listas</h2><button disabled={!writable} onClick={() => { setEdit(blankSession(uid())); setVersion(0); }}>＋ Nueva</button><button disabled={!writable} onClick={() => { setImporting(true); setJson(""); }}>Importar JSON</button></div>
        {data?.routines.filter(x => !x.deletedAt).map(x => <article className={styles.item} key={x.id}><h3>{x.config.name}</h3><p>{duration(total(x.config)*1000)} · {x.config.circuits.length} bloques</p>
          <div className={styles.row}><button onClick={() => setPreview(x.config)}>Ver sesión</button><button disabled={!writable} onClick={() => { const c = structuredClone(x.config);
            c.circuits = [...(c.warmup ? [c.warmup] : []), ...c.circuits, ...(c.cooldown ? [c.cooldown] : [])]; c.warmup = null; c.cooldown = null;
            setEdit(c); setVersion(x.version); }}>Editar</button>
          <button disabled={!writable} onClick={() => { setEdit({...structuredClone(x.config), id: uid(), name: `Copia · ${x.config.name}`.slice(0,120)}); setVersion(0); }}>Duplicar</button>
          <button onClick={() => download(x.id, exportSession(x.config))}>Exportar</button>
          <button disabled={!writable || busy} onClick={() => { if (confirm("¿Archivar esta sesión?")) void action(async () => { await call({ action: "delete", kind: "routine", id: x.id, version: x.version }); }); }}>Archivar</button></div></article>)}
      </> : <>
        <div className={styles.row}><h2>Biblioteca</h2><button disabled={!writable} onClick={() => { setExercise({ id: uid(), name: "", description: "", stages: [], alternativeIds: [] }); setEv(0); }}>＋ Ejercicio</button></div>
        <input aria-label="Buscar ejercicios" placeholder="Buscar ejercicio o código" value={query} onChange={e => setQuery(e.target.value)} />
        <select aria-label="Categoría" value={filter} onChange={e => setFilter(e.target.value)}><option value="">Todas las categorías</option>{Object.entries(CATEGORIES).map(([k,v]) => <option key={k} value={v}>{v}</option>)}</select>
        <button onClick={() => download("catalogo", JSON.stringify(catalog.map(x => x.exercise), null, 2))}>Exportar catálogo</button>
        {visible.map(x => <article className={styles.item} key={x.id}><small>{x.id} · {category(x.id)}</small><h3>{x.exercise.name}</h3><p>{x.exercise.description}</p><button disabled={!writable} onClick={() => { setExercise(structuredClone(x.exercise)); setExerciseCategory(x.id.match(/^[A-Z]+(?=\d)/)?.[0] ?? "ZM"); setEv(x.version); }}>Editar</button>
          <button disabled={!writable || busy} onClick={() => { if (confirm("¿Archivar este ejercicio?")) void action(async () => { await call({ action: "delete", kind: "exercise", id: x.id, version: x.version }); }); }}>Archivar</button></article>)}
      </>}
    </>}
  </section>;
}
