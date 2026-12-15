"use client";
import { useEffect, useRef, useState } from "react";
import { finishBlockRun, pauseBlockRun, resumeBlockRun, type BlockRun } from "@/lib/training/block-timer";
import { createRoutineRun, routineSnapshot, tickRoutineRun, type RoutinePhase, type RoutineSnapshot, type RoutineTimerConfig } from "@/lib/training/routine-timer";
import { strengthRoutine, SIDE_GUIDANCE } from "@/lib/training/routine-template";
import { checkpointRoutine, clearRoutineRecovery, readRoutineCheckpoint, restoreRoutineRun, writeRoutineCheckpoint, type RoutineCheckpoint } from "@/lib/training/routine-recovery";
import type { FocusPresentation } from "@/lib/training/focus-presentation";
import { focusClock } from "@/lib/training/focus-presentation";
import TimerFocus from "./TimerFocus";
import styles from "./training.module.css";

const INITIAL_ROUTINE = strengthRoutine();
type Props = { scope: string; active: boolean; onExit: () => void };
function focus(snapshot: RoutineSnapshot, phases: RoutinePhase[]): FocusPresentation {
  const phase = snapshot.phase, next = phases[snapshot.phaseIndex + 1];
  return {
    stage: phase?.section === "warmup" ? "warmup" : phase?.kind === "rest" ? "rest" : "work",
    phaseKey: String(snapshot.phaseIndex), paused: snapshot.paused, round: phase?.round ?? 1, rounds: phase?.rounds ?? 1, roundLabel: "Vuelta",
    contextLabel: phase ? phase.section === "circuit" ? `${phase.circuitName} · Vuelta ${phase.round} de ${phase.rounds}` : phase.circuitName : "Finalizado",
    current: { name: phase?.movement ?? "Finalizado", group: phase?.name, side: phase?.side, description: phase?.description, instruction: phase?.instruction },
    next: next ? { name: next.movement ?? next.name, group: next.name, side: next.side } : null,
    remainingMs: snapshot.blockRemainingMs, elapsedMs: snapshot.elapsedMs, totalMs: snapshot.totalMs,
    phaseElapsedMs: snapshot.phaseElapsedMs, phaseDurationMs: phase?.durationMs ?? 1,
  };
}
export default function RoutineTimer({ scope, active, onExit }: Props) {
  const [phases, setPhases] = useState<RoutinePhase[]>([]);
  const [view, setView] = useState<"loading" | "setup" | "recover" | "run" | "summary" | "identity">("loading");
  const [snapshot, setSnapshot] = useState<RoutineSnapshot | null>(null), [error, setError] = useState("");
  const [audioNotice, setAudioNotice] = useState(""), [wakeNotice, setWakeNotice] = useState(""), [storageNotice, setStorageNotice] = useState("");
  const [sound, setSound] = useState(true), [busy, setBusy] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (view === "setup" || view === "recover" || view === "summary") title.current?.focus(); }, [view]);
  const run = useRef<BlockRun | null>(null), config = useRef<RoutineTimerConfig>(INITIAL_ROUTINE), sessionId = useRef("");
  const recovery = useRef<RoutineCheckpoint | null>(null), status = useRef<"run" | "summary">("run");
  const audio = useRef<AudioContext | null>(null), wake = useRef<WakeLockSentinel | null>(null), soundEnabled = useRef(true);
  const lastSaved = useRef(-1), releaseLock = useRef<(() => void) | null>(null), pending = useRef(false), alive = useRef(false), currentGeneration = useRef(0);
  const lifecycle = useRef({ pause: () => {}, save: () => {}, invalidate: () => {} });
  function releaseWake() { void wake.current?.release().catch(() => {}); wake.current = null; }
  function save() {
    if (!run.current || !sessionId.current) return;
    try {
      const stored = writeRoutineCheckpoint(localStorage, checkpointRoutine(scope, sessionId.current, config.current, run.current, status.current, performance.now()));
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
    releaseLock.current?.(); releaseLock.current = null; setSnapshot(null); setView("identity");
  }
  useEffect(() => { lifecycle.current = { pause, save, invalidate }; });
  useEffect(() => { soundEnabled.current = sound; }, [sound]);
  async function verifyIdentity() {
    const generation = currentGeneration.current;
    const response = await fetch("/api/training/timer", { cache: "no-store", credentials: "same-origin", headers: { "X-Timer-Scope": scope } });
    if (!alive.current || generation !== currentGeneration.current) return false;
    if (response.status === 401 || response.status === 403) { lifecycle.current.invalidate(); return false; }
    if (!response.ok) throw new Error("No se pudo verificar tu perfil. Reintentá con conexión antes de recuperar o reanudar.");
    const data = await response.json();
    if (!alive.current || generation !== currentGeneration.current) return false;
    if (data.scope !== scope) { lifecycle.current.invalidate(); return false; }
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
      if (next.complete) { status.current = "summary"; releaseWake(); setView("summary"); save(); }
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
  async function begin(mode: "new" | "recover" | "resume") {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError("");
    // Unlock audio during the user gesture, before network or lock acquisition.
    const readyAudio = prepareAudio(), generation = currentGeneration.current;
    try {
      if (!await verifyIdentity() || !alive.current || generation !== currentGeneration.current || !active || !await claimSession()) return;
      if (!alive.current || generation !== currentGeneration.current) { releaseLock.current?.(); releaseLock.current = null; return; }
      if (mode === "recover") {
        const saved = readRoutineCheckpoint(localStorage, scope);
        if (!saved || saved.sessionId !== recovery.current?.sessionId) throw new Error("La recuperación cambió en otra pestaña. Volvé a abrir la rutina.");
        const restored = restoreRoutineRun(saved, performance.now()); run.current = restored.run; config.current = saved.config; sessionId.current = saved.sessionId; status.current = restored.run.complete ? "summary" : saved.status;
        setPhases(restored.run.phases as RoutinePhase[]); setSnapshot(restored.snapshot); setView(saved.status === "summary" || restored.run.complete ? "summary" : "run");
        save(); return;
      }
      if (mode === "new") {
        config.current = strengthRoutine(); sessionId.current = crypto.randomUUID(); run.current = createRoutineRun(config.current, performance.now()); status.current = "run"; lastSaved.current = -1;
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
      run.current = null; recovery.current = null; clearRoutineRecovery(); releaseWake(); releaseLock.current?.(); releaseLock.current = null;
      setSnapshot(null); setView("setup");
    } catch (failure) { setError((failure as Error).message); }
    finally { pending.current = false; if (alive.current) setBusy(false); }
  }
  const capability = [audioNotice, wakeNotice, storageNotice].filter(Boolean).join(" ");
  return <div data-testid="routine-timer" data-focus-mode={view === "run" ? "true" : undefined}>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {view === "identity" ? <p role="alert">El perfil cambió. Volvé a abrir Entrenamiento para continuar.</p> : view === "loading" ? <><p role="status">Verificando tu perfil…</p>{error && <button type="button" onClick={() => location.reload()}>Reintentar</button>}</> : view === "recover" ? <section className={styles.card} aria-label="Recuperar rutina">
      <h2 ref={title} tabIndex={-1}>Hay una sesión para recuperar</h2><p>Se recuperará en pausa, sin contar el tiempo fuera de la app.</p>
      <button type="button" disabled={busy} onClick={() => void begin("recover")}>Recuperar en pausa</button><button type="button" disabled={busy} onClick={() => void discard()}>Descartar sesión</button>
    </section> : view === "run" && snapshot ? <TimerFocus model={focus(snapshot, phases)} unified sound={sound} capability={capability} onPause={pause} onResume={() => void begin("resume")} onSound={() => setSound(value => !value)} actions={[
      { label: "Terminar y revisar", onClick: finish }, { label: "Descartar sesión", onClick: () => void discard(), destructive: true },
    ]} /> : view === "summary" && snapshot ? <section className={styles.sequenceSummary} aria-label="Resumen de rutina">
      <h2 ref={title} tabIndex={-1}>{snapshot.complete ? "Rutina completa" : "Rutina parcial"}</h2><p>Tiempo ejecutado: {focusClock(snapshot.workMs + snapshot.restMs)}</p>
      <p>El registro en el diario todavía no está disponible para esta rutina.</p>
      <button type="button" disabled={busy} onClick={() => void begin("new")}>Repetir rutina</button><button type="button" onClick={() => void discard()}>Descartar sesión</button>
    </section> : <section className={styles.card} aria-label="Rutina de fuerza">
      <h2 ref={title} tabIndex={-1}>Rutina de fuerza — 80 minutos</h2><p>Entrada en calor de 5 minutos · 6 vueltas de 12 minutos · cierre de 3 minutos.</p>
      <p>Incluye el descanso de la última vuelta. No hay tiempo adicional entre bloques.</p><p>{SIDE_GUIDANCE}</p>
      <p>La sesión se puede recuperar en pausa si recargás. Esta rutina todavía no permite registrar en el diario.</p>
      <details><summary>Ver bloques y ejercicios</summary><ol>{INITIAL_ROUTINE.circuits[0].rounds.map((round, index) => <li key={round.id}><strong>Vuelta {index + 1}</strong><ul>{INITIAL_ROUTINE.circuits[0].blocks.map(block => <li key={block.id}>{block.name} · {focusClock(block.durationSeconds * 1000)}{round.selections[block.id] ? ` · ${round.selections[block.id].exercise.name}` : ""}</li>)}</ul></li>)}</ol></details>
      <button type="button" className={styles.primary} disabled={busy || !active} onClick={() => void begin("new")}>Iniciar rutina de fuerza</button>
    </section>}
    {capability && view !== "run" && <p role="status">{capability}</p>}
    {view !== "run" && view !== "identity" && <button type="button" disabled={busy} onClick={onExit}>Volver al temporizador</button>}
  </div>;
}
