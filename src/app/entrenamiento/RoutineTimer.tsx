"use client";
import { useEffect, useRef, useState } from "react";
import { finishBlockRun, pauseBlockRun, resumeBlockRun, type BlockRun } from "@/lib/training/block-timer";
import { createRoutineRun, routineSnapshot, tickRoutineRun, type RoutinePhase, type RoutineSnapshot, type RoutineTimerConfig } from "@/lib/training/routine-timer";
import { strengthRoutine, SIDE_GUIDANCE } from "@/lib/training/routine-template";
import { checkpointRoutine, clearRoutineRecovery, readRoutineCheckpoint, restoreRoutineRun, writeRoutineCheckpoint, type RoutineCheckpoint } from "@/lib/training/routine-recovery";
import type { FocusPresentation } from "@/lib/training/focus-presentation";
import { focusClock } from "@/lib/training/focus-presentation";
import { unifiedTimerCall } from "@/lib/training/unified-timer-client";
import RoutineLibrary from "./RoutineLibrary";
import { routineLibraryCall } from "@/lib/training/routine-library-client";
import { personalNotes, routineSelections, selectionKey, type PersonalRoutineNote, type RoutineLibraryState, type RoutineRegistration } from "@/lib/training/routine-library";
import { todayInZone } from "@/lib/training/rules";
import { diaryRequest, type EntryResponse } from "@/lib/training/diary-client";
import { diaryDate } from "@/lib/training/diary";
import TimerFocus from "./TimerFocus";
import styles from "./training.module.css";
import libraryStyles from "./routine-library.module.css";
import sessionStyles from "./routine-session.module.css";
import { routineTotalSeconds } from "@/lib/training/routine-editor";

const INITIAL_ROUTINE = strengthRoutine();
type Props = { unified?: { config?: RoutineTimerConfig; sourceId?: string | null; audio?: AudioContext }; scope: string; active: boolean; onExit: () => void; timeZone: string; onSaved: (entry: EntryResponse["item"]) => void; onUncertainChange: (uncertain: boolean) => void };
function selectionNote(phase: RoutinePhase | null, notes: PersonalRoutineNote[]) {
  return phase?.exerciseId ? notes.find(item => selectionKey(item) === selectionKey({ circuitId: phase.circuitId, roundId: phase.roundId, blockId: phase.blockId, exerciseId: phase.exerciseId! }))?.text : null;
}
function focus(snapshot: RoutineSnapshot, phases: RoutinePhase[], notes: PersonalRoutineNote[]): FocusPresentation {
  const phase = snapshot.phase, next = phases[snapshot.phaseIndex + 1];
  const note = selectionNote(phase, notes);
  return {
    stage: phase?.kind === "change" ? "change" : phase?.section === "warmup" ? "warmup" : phase?.kind === "rest" ? "rest" : "work",
    phaseKey: String(snapshot.phaseIndex), paused: snapshot.paused, round: phase?.round ?? 1, rounds: phase?.rounds ?? 1, roundLabel: "Vuelta",
    contextLabel: phase ? phase.section === "circuit" ? `${phase.circuitName} · Vuelta ${phase.round} de ${phase.rounds}` : phase.circuitName : "Finalizado",
    current: { name: phase?.movement ?? "Finalizado", group: phase?.name, side: phase?.side, description: phase?.description, instruction: [phase?.instruction, note ? `Nota personal: ${note}` : null].filter(Boolean).join(" · ") },
    next: next ? { name: next.movement ?? next.name, group: next.name, side: next.side } : null,
    remainingMs: snapshot.blockRemainingMs, elapsedMs: snapshot.elapsedMs, totalMs: snapshot.totalMs,
    phaseElapsedMs: snapshot.phaseElapsedMs, phaseDurationMs: phase?.durationMs ?? 1,
  };
}
export default function RoutineTimer({ scope, active, onExit, timeZone, onSaved, onUncertainChange, unified }: Props) {
  const libraryCall = unified ? unifiedTimerCall : routineLibraryCall;
  const [libraryEnabled, setLibraryEnabled] = useState(false), [writable, setWritable] = useState(false), [libraryState, setLibraryState] = useState<RoutineLibraryState | null>(null);
  const [personalSnapshot, setPersonalSnapshot] = useState<RoutineCheckpoint["library"]>(undefined), [notesDirty, setNotesDirty] = useState(false), [editingRoutine, setEditingRoutine] = useState(false);
  const [sessionName, setSessionName] = useState(INITIAL_ROUTINE.name);
  const [selected, setSelected] = useState(unified?.config ?? INITIAL_ROUTINE), [sourceId, setSourceId] = useState<string | null>(unified ? unified.sourceId ?? null : INITIAL_ROUTINE.id);
  const [date, setDate] = useState(() => todayInZone(timeZone)), [effort, setEffort] = useState("");
  const [registered, setRegistered] = useState<string | null>(null), [hasPendingRegistration, setHasPendingRegistration] = useState(false);
  const personal = useRef<RoutineCheckpoint["library"]>(undefined), registration = useRef<RoutineRegistration | undefined>(undefined), receipt = useRef<string | undefined>(undefined);
  const startPending = useRef<{ id: string; config: RoutineTimerConfig; sourceId: string | null } | null>(null);
  const [phases, setPhases] = useState<RoutinePhase[]>([]);
  const [view, setView] = useState<"loading" | "setup" | "recover" | "run" | "summary" | "identity">("loading");
  const [snapshot, setSnapshot] = useState<RoutineSnapshot | null>(null), [error, setError] = useState("");
  const [audioNotice, setAudioNotice] = useState(""), [wakeNotice, setWakeNotice] = useState(""), [storageNotice, setStorageNotice] = useState("");
  const [sound, setSound] = useState(true), [busy, setBusy] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (view === "setup" || view === "recover" || view === "summary") title.current?.focus(); }, [view]);
  const run = useRef<BlockRun | null>(null), config = useRef<RoutineTimerConfig>(INITIAL_ROUTINE), sessionId = useRef("");
  const recovery = useRef<RoutineCheckpoint | null>(null), status = useRef<"run" | "summary">("run");
  const audio = useRef<AudioContext | null>(unified?.audio ?? null), wake = useRef<WakeLockSentinel | null>(null), soundEnabled = useRef(true);
  const lastSaved = useRef(-1), releaseLock = useRef<(() => void) | null>(null), pending = useRef(false), alive = useRef(false), currentGeneration = useRef(0);
  const lifecycle = useRef({ pause: () => {}, save: () => {}, invalidate: () => {} });
  function releaseWake() { void wake.current?.release().catch(() => {}); wake.current = null; }
  function save() {
    if (!run.current || !sessionId.current) return;
    try {
      const stored = writeRoutineCheckpoint(localStorage, { ...checkpointRoutine(scope, sessionId.current, config.current, run.current, status.current, performance.now()), ...(personal.current ? { library: personal.current } : {}), ...(registration.current ? { registration: registration.current } : {}), ...(receipt.current ? { registeredEntryId: receipt.current } : {}) });
      if (!stored) setStorageNotice("No se pudo guardar la recuperación local. Si recargás, podrías perder esta sesión.");
    } catch { setStorageNotice("La recuperación local no está disponible. Si recargás, podrías perder esta sesión."); }
  }
  function pause() {
    if (!run.current || status.current !== "run") return;
    if (run.current.paused) { save(); return; }
    setSnapshot(routineSnapshot(pauseBlockRun(run.current, performance.now(), Date.now())));
    releaseWake(); save();
  }
  function invalidate() {
    ++currentGeneration.current; pause(); run.current = null; recovery.current = null; clearRoutineRecovery();
    releaseLock.current?.(); releaseLock.current = null; personal.current = undefined; setPersonalSnapshot(undefined); registration.current = undefined; receipt.current = undefined; setLibraryState(null); onUncertainChange(false); setRegistered(null); setSnapshot(null); setView("identity");
  }
  useEffect(() => { lifecycle.current = { pause, save, invalidate }; });
  useEffect(() => { soundEnabled.current = sound; }, [sound]);
  async function verifyIdentity() {
    const generation = currentGeneration.current;
    const response = await fetch(unified ? "/api/training/timer/v3" : "/api/training/timer", { cache: "no-store", credentials: "same-origin", headers: { "X-Timer-Scope": scope } });
    if (!alive.current || generation !== currentGeneration.current) return false;
    if (response.status === 401 || response.status === 403) { lifecycle.current.invalidate(); return false; }
    if (!response.ok) throw new Error("No se pudo verificar tu perfil. Reintentá con conexión antes de recuperar o reanudar.");
    const data = await response.json();
    if (!alive.current || generation !== currentGeneration.current) return false;
    if (data.scope !== scope) { lifecycle.current.invalidate(); return false; }
    setLibraryEnabled(data.routineLibrary === true); setWritable(data.writable === true);
    return true;
  }
  useEffect(() => {
    alive.current = true;
    const identityGeneration = currentGeneration;
    const generation = ++identityGeneration.current;
    void (async () => {
      try {
        if (!await verifyIdentity() || !alive.current || currentGeneration.current !== generation) return;
        try { recovery.current = readRoutineCheckpoint(localStorage, scope); }
        catch { setStorageNotice("La recuperación local no está disponible en este navegador."); }
        setError(""); setView(recovery.current ? "recover" : "setup");
      } catch (failure) { if (alive.current && generation === currentGeneration.current) setError((failure as Error).message); }
    })();
    const hidden = () => {
      if (document.visibilityState !== "visible") lifecycle.current.pause();
      else void verifyIdentity().catch(() => lifecycle.current.pause());
    };
    const leave = () => { lifecycle.current.pause(); lifecycle.current.save(); };
    let channel: BroadcastChannel | undefined;
    try { channel = new BroadcastChannel("family-training-identity:v1"); channel.onmessage = event => { if (event.data?.scope !== scope) lifecycle.current.invalidate(); }; } catch { /* Server verification also guards resume. */ }
    const identity = (event: Event) => { if ((event as CustomEvent).detail?.scope !== scope) lifecycle.current.invalidate(); };
    window.addEventListener("family-training-identity", identity);
    document.addEventListener("visibilitychange", hidden); window.addEventListener("pagehide", leave);
    return () => {
      alive.current = false; ++identityGeneration.current; lifecycle.current.pause(); run.current = null;
      releaseLock.current?.(); releaseLock.current = null; releaseWake(); void audio.current?.close().catch(() => {}); audio.current = null;
      window.removeEventListener("family-training-identity", identity);
      channel?.close(); document.removeEventListener("visibilitychange", hidden); window.removeEventListener("pagehide", leave);
    };
    // This instance is keyed by authenticated scope. Refs keep lifecycle callbacks current.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope]);
  useEffect(() => { if (!active) lifecycle.current.pause(); }, [active]);
  function play(kind: string) {
    const context = audio.current;
    if (!soundEnabled.current || !context || context.state !== "running") return;
    const oscillator = context.createOscillator(), gain = context.createGain(); oscillator.connect(gain); gain.connect(context.destination);
    oscillator.frequency.value = kind === "finish" ? 880 : kind === "rest" ? 440 : 660; gain.gain.value = .08;
    oscillator.start(); oscillator.stop(context.currentTime + (kind === "finish" ? .32 : .12));
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  }
  useEffect(() => {
    if (view !== "run" || !active) return;
    const timer = window.setInterval(() => {
      const clock = run.current;
      if (!clock || clock.paused) return;
      const next = tickRoutineRun(clock, performance.now(), Date.now()); setSnapshot(next); next.sounds.forEach(play);
      if (next.paused) { releaseWake(); save(); }
      if (next.complete) { if (clock.firstWorkAt) setDate(todayInZone(timeZone, new Date(clock.firstWorkAt))); status.current = "summary"; releaseWake(); setView("summary"); save(); }
      const second = Math.floor(clock.elapsedMs / 1000);
      if (second !== lastSaved.current) { lastSaved.current = second; save(); }
    }, 100);
    return () => window.clearInterval(timer);
    // The interval reads the frozen session and latest sound preference from refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, active]);
  async function claimSession(): Promise<boolean> {
    if (releaseLock.current) return true;
    if (!navigator.locks) { setError("Este navegador no permite proteger la sesión entre pestañas. Usá un navegador actualizado para iniciar o recuperar la rutina."); return false; }
    return new Promise(resolve => {
      void navigator.locks.request(`family-training-routine:${scope}`, { ifAvailable: true }, async lock => {
        if (!lock || !alive.current) { setError("La rutina está abierta en otra pestaña. Cerrala allí antes de continuar."); resolve(false); return; }
        await new Promise<void>(release => { releaseLock.current = release; resolve(true); });
      }).catch(() => { setError("No se pudo proteger la sesión entre pestañas. Reintentá."); resolve(false); });
    });
  }
  async function prepareAudio() {
    try {
      if (!window.AudioContext) throw new Error();
      audio.current ??= new AudioContext(); await audio.current.resume();
      setAudioNotice(audio.current.state === "running" ? "" : "El sonido no está disponible; seguí las indicaciones en pantalla.");
    } catch { setAudioNotice("El sonido no está disponible; seguí las indicaciones en pantalla."); }
  }
  async function acquireWake() {
    const clock = run.current;
    try {
      if (!navigator.wakeLock) throw new Error();
      const lock = await navigator.wakeLock.request("screen");
      if (run.current !== clock || clock?.paused || !alive.current) { void lock.release(); return; }
      wake.current = lock; setWakeNotice("");
      lock.addEventListener("release", () => { if (run.current === clock && !clock?.paused && !clock?.complete && status.current === "run") setWakeNotice("Se perdió el permiso para mantener la pantalla encendida; puede apagarse."); });
    } catch { if (alive.current) setWakeNotice("No se pudo mantener la pantalla encendida. El temporizador se pausará si la app queda oculta."); }
  }
  async function begin(mode: "new" | "recover" | "resume", choice?: { config: RoutineTimerConfig; sourceId: string | null }) {
    if (pending.current || (mode === "new" && (notesDirty || editingRoutine || !active))) return;
    pending.current = true; setBusy(true); setError("");
    // Unlock audio during the user gesture, before network or lock acquisition.
    const readyAudio = prepareAudio(), generation = currentGeneration.current;
    try {
      if (!await verifyIdentity() || !alive.current || generation !== currentGeneration.current || !active || !await claimSession()) return;
      if (!alive.current || generation !== currentGeneration.current) { releaseLock.current?.(); releaseLock.current = null; return; }
      if (mode === "recover") {
        const saved = readRoutineCheckpoint(localStorage, scope);
        if (!saved || saved.sessionId !== recovery.current?.sessionId) throw new Error("La recuperación cambió en otra pestaña. Volvé a abrir la rutina.");
        personal.current = saved.library; setPersonalSnapshot(saved.library); registration.current = saved.registration; receipt.current = saved.registeredEntryId;
        setRegistered(saved.registeredEntryId ?? null); setHasPendingRegistration(!!saved.registration && !saved.registeredEntryId); onUncertainChange(!!saved.registration && !saved.registeredEntryId); if (saved.registration) { setDate(saved.registration.date); setEffort(saved.registration.effort?.toString() ?? ""); }
        const restored = restoreRoutineRun(saved, performance.now()); run.current = restored.run; config.current = saved.config; setSessionName(saved.config.name); setSelected(saved.config); setSourceId(saved.library?.sourceId ?? null); if (!saved.registration && saved.firstWorkAt) setDate(todayInZone(timeZone, new Date(saved.firstWorkAt))); sessionId.current = saved.sessionId; status.current = restored.run.complete ? "summary" : saved.status;
        setPhases(restored.run.phases as RoutinePhase[]); setSnapshot(restored.snapshot); setView(saved.status === "summary" || restored.run.complete ? "summary" : "run");
        save(); return;
      }
      if (mode === "new") {
        if (registration.current && !receipt.current) throw new Error("Hay un envío pendiente al diario. Reintentá antes de repetir la rutina.");
        let frozen = libraryEnabled ? choice?.config ?? selected : strengthRoutine();
        const startingSourceId = choice ? choice.sourceId : sourceId;
        if (libraryEnabled) {
          const currentLibrary = libraryState ?? await libraryCall(scope);
          if (!alive.current || generation !== currentGeneration.current) return;
          setLibraryState(currentLibrary);
          if (!currentLibrary.writable) {
            const allowed = new Set(routineSelections(frozen).map(selectionKey));
            personal.current = { sourceId: startingSourceId, notes: currentLibrary.notes.find(item => item.routineId === startingSourceId)?.notes.filter(note => allowed.has(selectionKey(note))) ?? [], persisted: false };
            setPersonalSnapshot(personal.current); sessionId.current = crypto.randomUUID();
          } else {
            startPending.current ??= { id: crypto.randomUUID(), config: frozen, sourceId: startingSourceId };
            const response = await libraryCall(scope, { action: "start", sessionId: startPending.current.id, config: startPending.current.config, sourceId: startPending.current.sourceId });
            if (!alive.current || generation !== currentGeneration.current) return;
            const accepted = response.item as { id: string; config: RoutineTimerConfig; notes: PersonalRoutineNote[]; sourceId: string | null };
            frozen = accepted.config; personal.current = { sourceId: accepted.sourceId, notes: personalNotes(accepted.notes, frozen) }; setPersonalSnapshot(personal.current); sessionId.current = accepted.id;
            setLibraryState(response); startPending.current = null;
          }
        } else { personal.current = undefined; setPersonalSnapshot(undefined); sessionId.current = crypto.randomUUID(); }
        registration.current = undefined; receipt.current = undefined; setRegistered(null); setHasPendingRegistration(false);
        config.current = frozen; setSessionName(frozen.name); run.current = createRoutineRun(config.current, performance.now()); status.current = "run"; lastSaved.current = -1;
        setPhases(run.current.phases as RoutinePhase[]);
        const initial = tickRoutineRun(run.current, performance.now(), Date.now()); setSnapshot(initial); setView("run"); save();
        await readyAudio; initial.sounds.forEach(play);
      } else {
        if (!run.current?.paused || status.current !== "run") return;
        // A new monotonic anchor prevents elapsed wall time from being counted after a reload.
        await readyAudio; setSnapshot(routineSnapshot(resumeBlockRun(run.current, performance.now()))); save();
      }
      if (document.visibilityState !== "visible") { pause(); return; }
      void acquireWake();
    } catch (failure) { setError((failure as Error).message); }
    finally { pending.current = false; if (alive.current) setBusy(false); }
  }
  function finish() {
    if (!run.current) return;
    setSnapshot(routineSnapshot(finishBlockRun(run.current, performance.now(), Date.now())));
    if (run.current.firstWorkAt) setDate(todayInZone(timeZone, new Date(run.current.firstWorkAt)));
    status.current = "summary"; setView("summary"); releaseWake(); save();
  }
  async function discard() {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError("");
    const generation = currentGeneration.current;
    try {
      if (!releaseLock.current && (!await verifyIdentity() || !alive.current || generation !== currentGeneration.current || !await claimSession())) return;
      if (!alive.current || generation !== currentGeneration.current) { releaseLock.current?.(); releaseLock.current = null; return; }
      if (!window.confirm("¿Descartar la sesión y su recuperación local? No se registrará en el diario.")) return;
      run.current = null; recovery.current = null; personal.current = undefined; setPersonalSnapshot(undefined); registration.current = undefined; receipt.current = undefined; setRegistered(null); setHasPendingRegistration(false); onUncertainChange(false); clearRoutineRecovery(); releaseWake(); releaseLock.current?.(); releaseLock.current = null;
      setSnapshot(null); setView("setup");
    } catch (failure) { setError((failure as Error).message); }
    finally { pending.current = false; if (alive.current) setBusy(false); }
  }
  async function register() {
    if (pending.current || !run.current || !personal.current || personal.current.persisted === false) return;
    pending.current = true; setBusy(true); setError(""); const generation = currentGeneration.current;
    try {
      if (!await verifyIdentity() || !alive.current || generation !== currentGeneration.current) return;
      if (!registration.current && diaryDate(date) > todayInZone(timeZone)) throw new Error("La fecha no puede ser posterior a hoy.");
      registration.current ??= { sessionId: sessionId.current, date, elapsedMs: Math.round(run.current.elapsedMs), effort: effort ? Number(effort) : null };
      setHasPendingRegistration(true);
      // Persist the exact payload before sending, including a stable UUID, date and elapsed time.
      const stored = writeRoutineCheckpoint(localStorage, { ...checkpointRoutine(scope, sessionId.current, config.current, run.current, "summary", performance.now()), library: personal.current, registration: registration.current });
      if (!stored) {
        // Nothing was sent: do not trap the user in an uncertain operation that cannot be recovered.
        registration.current = undefined; setHasPendingRegistration(false);
        throw new Error("No se pudo conservar el envío pendiente. Habilitá el almacenamiento local antes de registrar.");
      }
      onUncertainChange(true);
      const response = await libraryCall(scope, { action: "register", ...registration.current });
      if (!alive.current || generation !== currentGeneration.current) return;
      const item = response.item as { entryId: string };
      receipt.current = item.entryId; setRegistered(item.entryId); setHasPendingRegistration(false); onUncertainChange(false); save();
      const entry = await diaryRequest<EntryResponse>(`entries/${item.entryId}`);
      if (alive.current && generation === currentGeneration.current) onSaved(entry.item);
    } catch (failure) { if (alive.current && generation === currentGeneration.current) setError((failure as Error).message); }
    finally { pending.current = false; if (alive.current) setBusy(false); }
  }
  const autoStarted = useRef(false);
  useEffect(() => {
    if (unified?.config && view === "setup" && !autoStarted.current && active) { autoStarted.current = true; void begin("new", { config: unified.config, sourceId: unified.sourceId ?? null }); }
    // Start only after identity verification; the click opened the audio context.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, active, unified]);
  const capability = [audioNotice, wakeNotice, storageNotice].filter(Boolean).join(" ");
  const preparation = view === "setup" ? <>
    <h3>{libraryEnabled ? selected.name : INITIAL_ROUTINE.name}</h3>
    <p>{selected.circuits.length} circuito(s) · {selected.circuits.map(c => `${c.rounds.length} vueltas`).join(" · ")}</p>
    {!sourceId && libraryEnabled && <p className={libraryStyles.subdued}>Copia de sesión · podés ejecutarla sin vincularla a una rutina guardada.</p>}
    <p className={libraryStyles.duration}>Duración: {focusClock(routineTotalSeconds(selected) * 1000)}</p>
    <div className={libraryStyles.start}>
      <button type="button" className={styles.primary} disabled={busy || !active || notesDirty || editingRoutine || (libraryEnabled && (!libraryState || (!!sourceId && !libraryState.routines.some(item => item.id === sourceId && !item.deletedAt))))} onClick={() => void begin("new")}>Iniciar rutina de fuerza</button>{notesDirty && <p role="status">Guardá tus cambios pendientes antes de iniciar la rutina.</p>}
    </div>
    <details><summary>Antes de entrenar</summary><p>Incluye el descanso de la última vuelta. No hay tiempo adicional entre bloques.</p><p>{SIDE_GUIDANCE}</p><p>La sesión se puede recuperar en pausa si recargás. {libraryEnabled ? "Al terminar podés registrar la sesión en tu diario." : "Esta rutina todavía no permite registrar en el diario."}</p></details>
      <details><summary>Ver bloques y ejercicios</summary>{[selected.warmup, ...selected.circuits, selected.cooldown].filter(part => part !== null).map(part => <section key={part.id}><h3>{part.name}</h3><ol>{part.rounds.map((round, index) => <li key={round.id}><strong>Vuelta {index + 1}</strong><ul>{part.blocks.map(block => <li key={block.id}>{block.name} · {focusClock(block.durationSeconds * 1000)}{round.selections[block.id] ? ` · ${round.selections[block.id].exercise.name}` : ""}</li>)}</ul></li>)}</ol></section>)}</details>
  </> : null;
  return <div className={view === "run" ? undefined : styles.routineLibraryScreen} data-testid="routine-timer" data-focus-mode={view === "run" ? "true" : undefined}>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {view === "identity" ? <p role="alert">El perfil cambió. Volvé a abrir Entrenamiento para continuar.</p> : view === "loading" ? <><p role="status">Verificando tu perfil…</p>{error && <button type="button" onClick={() => location.reload()}>Reintentar</button>}</> : view === "recover" ? <section className={styles.card} aria-label="Recuperar rutina">
      <h2 ref={title} tabIndex={-1}>Hay una sesión para recuperar</h2><p>Se recuperará en pausa, sin contar el tiempo fuera de la app.</p>
      <button type="button" disabled={busy} onClick={() => void begin("recover")}>Recuperar en pausa</button><button type="button" disabled={busy} onClick={() => void discard()}>Descartar sesión</button>
    </section> : view === "run" && snapshot ? <TimerFocus model={focus(snapshot, phases, personalSnapshot?.notes ?? [])} routineDetails={{ instruction: snapshot.phase?.instruction, note: selectionNote(snapshot.phase, personalSnapshot?.notes ?? []) }} readOnly={libraryEnabled && !writable} unified sound={sound} capability={capability} onPause={pause} onResume={() => void begin("resume")} onSound={() => setSound(value => !value)} actions={[
      { label: "Terminar y revisar", onClick: finish }, { label: "Descartar sesión", onClick: () => void discard(), destructive: true, disabled: hasPendingRegistration },
    ]} /> : view === "summary" && snapshot ? <section className={sessionStyles.summary} aria-label="Resumen de rutina">
      <h2 ref={title} tabIndex={-1}>{snapshot.complete ? "Rutina completa" : "Rutina parcial"}</h2>
      <p className={sessionStyles.name}>{sessionName}</p>
      <p className={sessionStyles.executed}>Tiempo ejecutado: {focusClock(snapshot.workMs + snapshot.restMs)}</p>
      <dl className={sessionStyles.metrics}>
        <div><dt>Ejercicio</dt><dd>{focusClock(snapshot.workMs)}</dd></div>
        <div><dt>Descanso</dt><dd>{focusClock(snapshot.restMs)}</dd></div>
        <div><dt>En pausa</dt><dd>{focusClock(snapshot.pausedMs)}</dd></div>
        <div><dt>Duración de la rutina</dt><dd>{focusClock(snapshot.totalMs)}</dd></div>
      </dl>
      <p>Las pausas del reloj no forman parte del tiempo ejecutado.</p>
      {personalSnapshot && personalSnapshot.persisted !== false ? registered ? <p role="status" className={sessionStyles.notice}>Registrada en tu diario.</p> : <fieldset className={sessionStyles.registration}><legend>Registrar la sesión</legend><p>Se registrará el tiempo ejecutado, sin contar las pausas del reloj. La sesión conserva tus notas privadas.</p><label>Fecha del entrenamiento<input type="date" value={date} disabled={busy || hasPendingRegistration} onChange={e => setDate(e.target.value)} /></label><label>Esfuerzo (opcional)<select aria-label="Esfuerzo (opcional)" value={effort} disabled={busy || hasPendingRegistration} onChange={e => setEffort(e.target.value)}><option value="">Sin registrar</option>{Array.from({ length: 10 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select></label>{hasPendingRegistration && <p role="status">Envío pendiente: se reintentará con los mismos datos para evitar duplicados.</p>}<button type="button" disabled={busy || !libraryEnabled || !writable || snapshot.elapsedMs < 1} onClick={() => void register()}>{hasPendingRegistration ? "Reintentar registro" : "Registrar en mi diario"}</button></fieldset> : <p className={sessionStyles.notice}>Esta sesión se inició sin persistencia. El registro en el diario no está disponible.</p>}
      <div className={sessionStyles.actions}><button type="button" disabled={busy || hasPendingRegistration} onClick={() => void begin("new")}>Repetir rutina</button><button type="button" disabled={busy || hasPendingRegistration} onClick={() => void discard()}>Descartar sesión</button></div>
    </section> : unified ? <section className={libraryStyles.preparation} aria-label="Preparar temporizador"><h2 ref={title} tabIndex={-1}>{selected.name}</h2><p>{focusClock(routineTotalSeconds(selected) * 1000)}</p><button type="button" disabled={busy || !active} onClick={() => void begin("new")}>Iniciar</button></section> : <section className={libraryStyles.preparation} aria-label="Rutina de fuerza">
      <h2 className={libraryStyles.title} ref={title} tabIndex={-1}>Fuerza</h2>
      {libraryEnabled ? <fieldset className={styles.fields} disabled={busy}><RoutineLibrary onEditing={setEditingRoutine} onUncertainChange={onUncertainChange} scope={scope} selectedId={sourceId} onState={value => { setLibraryState(value); const saved = value.routines.find(item => item.id === sourceId && !item.deletedAt); if (saved) setSelected(saved.config); }} onDirty={setNotesDirty} onSelect={(value, id) => { setSelected(value); setSourceId(id || null); startPending.current = null; }} startDisabled={busy || !active || notesDirty || editingRoutine} onStart={(value, id) => {
        if (busy || !active || notesDirty || editingRoutine) return;
        if (id !== sourceId || value.id !== selected.id) startPending.current = null;
        setSelected(value); setSourceId(id || null);
        void begin("new", { config: value, sourceId: id || null });
      }}>
        {libraryState && (!sourceId || libraryState.routines.some(item => item.id === sourceId && !item.deletedAt)) ? preparation : <><h3>Sin rutina seleccionada</h3><p>Elegí una rutina para preparar tu entrenamiento.</p><button type="button" disabled>Iniciar rutina de fuerza</button></>}
      </RoutineLibrary></fieldset> : preparation}
    </section>}
    {capability && view !== "run" && <p role="status">{capability}</p>}
    {view !== "run" && view !== "identity" && <button type="button" disabled={busy || hasPendingRegistration || editingRoutine} onClick={() => { if (!notesDirty || window.confirm("¿Salir sin guardar tus cambios?")) onExit(); }}>Volver a temporizadores</button>}
  </div>;
}
