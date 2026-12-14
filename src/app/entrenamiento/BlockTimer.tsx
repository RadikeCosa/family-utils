"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTimerConfiguration } from "./useTimerConfiguration";
import TimerLibrary from "./TimerLibrary";
import TimerFeedback from "./TimerFeedback";
import TimerSequenceEditor from "./TimerSequenceEditor";
import type { TimerClient } from "@/lib/training/timer-client";
import { normalizeTimerName } from "@/lib/training/timer-config";
import { timerDiarySeconds } from "@/lib/training/timer-sequence";
import type { EntryResponse } from "@/lib/training/diary-client";
import { blockDiaryText, createBlockRun, finishBlockRun, pauseBlockRun, resumeBlockRun, tickBlockRun, validateBlockTimer, type BlockRun, type BlockSnapshot } from "@/lib/training/block-timer";
import { hiitCivilDate } from "@/lib/training/hiit";
import { formatActivityDuration } from "@/lib/training/timing";
import TimerFocus from "./TimerFocus";
import { blockFocus } from "@/lib/training/focus-presentation";
import DiaryEditor, { type DiaryEditorTarget } from "./DiaryEditor";
import styles from "./training.module.css";

type Props = { onRoutine?: () => void; client: TimerClient; active: boolean; timeZone: string; today: string; writable: boolean; activityFormEnabled: boolean; onSaved: (entry: EntryResponse["item"]) => void; onUncertainChange: (uncertain: boolean) => void; onExit: () => void };
type View = "setup" | "run" | "summary";
function executedDuration(milliseconds: number) { return milliseconds > 0 && milliseconds < 1000 ? "menos de 1 s" : milliseconds === 0 ? "0 s" : formatActivityDuration(Math.floor(milliseconds / 1000)); }
function tone(context: AudioContext | null, kind: string) {
  if (!context || context.state !== "running") return;
  const oscillator = context.createOscillator(), gain = context.createGain(); oscillator.connect(gain); gain.connect(context.destination);
  oscillator.frequency.value = kind === "finish" ? 880 : kind === "rest" ? 440 : 660; gain.gain.value = .08;
  oscillator.start(); oscillator.stop(context.currentTime + (kind === "finish" ? .32 : .12));
}
export default function BlockTimer({ client, active, timeZone, today, writable, activityFormEnabled, onSaved, onUncertainChange, onExit, onRoutine }: Props) {
  const { state, sound, setSound } = useTimerConfiguration(client);
  const [view, setView] = useState<View>("setup"), phase = useRef<View>("setup");
  const [session, setSession] = useState<{ phases: BlockRun["phases"]; rounds: number } | null>(null);
  const [library, setLibrary] = useState<"browse" | "save" | null>(null);
  const [display, setDisplay] = useState<BlockSnapshot | null>(null), [capability, setCapability] = useState("");
  const [editor, setEditor] = useState<DiaryEditorTarget | null>(null), [registered, setRegistered] = useState<{ id: string; date: string; durationSeconds: number | null } | null>(null), [editorError, setEditorError] = useState("");
  const run = useRef<BlockRun | null>(null), timer = useRef<number | null>(null), audio = useRef<AudioContext | null>(null), wake = useRef<WakeLockSentinel | null>(null), soundRef = useRef(sound), summaryKey = useRef<string | null>(null), sessionDate = useRef<string | null>(null), opener = useRef<HTMLElement | null>(null), uncertain = useRef(false), title = useRef<HTMLHeadingElement>(null), setup = useRef<HTMLDivElement>(null), latestPause = useRef<() => void>(() => {}), activeHref = useRef(""), resuming = useRef(false), registeredRef = useRef(false);
  const unsavedSummary = view === "summary" && !registered && (display?.workMs ?? 0) >= 1000;
  useEffect(() => { soundRef.current = sound; }, [sound]);
  useLayoutEffect(() => { if (view === "run") window.scrollTo(0, 0); }, [view]);
  useEffect(() => { if (view === "summary") title.current?.focus(); }, [view]);
  useEffect(() => { if (active) activeHref.current = location.href; }, [active]);
  function stopTicker() { if (timer.current !== null) window.clearInterval(timer.current); timer.current = null; }
  function releaseWake() { void wake.current?.release().catch(() => {}); wake.current = null; }
  useEffect(() => { if (!active && run.current) { stopTicker(); releaseWake(); run.current = null; phase.current = "setup"; setDisplay(null); setEditor(null); setView("setup"); summaryKey.current = null; sessionDate.current = null; } }, [active]);
  function play(kind: string) { if (soundRef.current) tone(audio.current, kind); }
  async function acquireWake() {
    const current = run.current;
    try {
      if (!("wakeLock" in navigator)) throw new Error();
      const lock = await navigator.wakeLock.request("screen");
      if (run.current !== current || phase.current !== "run" || current?.paused) { void lock.release(); return; }
      wake.current = lock; setCapability("");
      lock.addEventListener("release", () => { if (phase.current === "run" && run.current && !run.current.paused) setCapability("La pantalla puede apagarse; el temporizador sigue visible."); });
    } catch { if (phase.current === "run") setCapability("No se pudo mantener la pantalla encendida."); }
  }
  function complete(next: BlockSnapshot) {
    if (phase.current !== "run") return;
    phase.current = "summary"; stopTicker(); releaseWake();
    if (next.firstWorkAt !== null && sessionDate.current === null) sessionDate.current = hiitCivilDate(next.firstWorkAt, timeZone);
    summaryKey.current ??= crypto.randomUUID(); setDisplay(next); setView("summary");
  }
  function sample() {
    if (!run.current || run.current.paused || phase.current !== "run") return;
    const next = tickBlockRun(run.current, performance.now(), Date.now()); setDisplay(next);
    if (sessionDate.current === null && next.firstWorkAt !== null) sessionDate.current = hiitCivilDate(next.firstWorkAt, timeZone);
    next.sounds.forEach(play); if (next.complete) complete(next); else if (next.paused) { stopTicker(); releaseWake(); }
  }
  function start() {
    const config = client.getSnapshot().config;
    if (phase.current === "run" || uncertain.current || validateBlockTimer(config).length || !state.ready) return;
    const normalized = { ...config, blocks: config.blocks.map(block => ({ ...block, name: normalizeTimerName(block.name) })) };
    try { run.current = createBlockRun(normalized, performance.now()); } catch (failure) { setEditorError((failure as Error).message); return; }
    setSession({ phases: run.current.phases, rounds: normalized.rounds });
    phase.current = "run"; registeredRef.current = false; resuming.current = false;
    client.setConfig(normalized); client.recordUse(normalized);
    sessionDate.current = null; summaryKey.current = null; setEditorError(""); setRegistered(null); setCapability("");
    const initial = tickBlockRun(run.current, performance.now(), Date.now()); setDisplay(initial); setView("run");
    const Audio = window.AudioContext;
    if (Audio) { audio.current ??= new Audio(); void audio.current.resume().then(() => { if (phase.current === "run") initial.sounds.forEach(play); }).catch(() => setCapability("El sonido no está disponible; podés seguir con la pantalla.")); }
    else setCapability("Este navegador no ofrece avisos sonoros.");
    void acquireWake(); stopTicker(); timer.current = window.setInterval(sample, 100);
  }
  function pause() { if (!run.current || phase.current !== "run") return; const next = pauseBlockRun(run.current, performance.now(), Date.now()); setDisplay(next); stopTicker(); releaseWake(); if (next.complete) complete(next); }
  useEffect(() => { latestPause.current = pause; });
  async function resume() {
    const current = run.current;
    if (!current?.paused || phase.current !== "run" || resuming.current) return;
    resuming.current = true;
    try { if (audio.current?.state === "suspended") await audio.current.resume(); } catch { setCapability("El sonido no está disponible; podés seguir con la pantalla."); }
    resuming.current = false;
    if (run.current !== current || phase.current !== "run") return;
    setDisplay(resumeBlockRun(current, performance.now())); void acquireWake(); stopTicker(); timer.current = window.setInterval(sample, 100);
  }
  function finishPartial() { if (run.current && phase.current === "run") complete(finishBlockRun(run.current, performance.now(), Date.now())); }
  function returnToSetup(confirm = true) {
    if (uncertain.current) return;
    if (confirm && !registeredRef.current && (display?.workMs ?? 0) >= 1000 && !window.confirm("¿Volver al temporizador? La sesión sin registrar se descartará.")) return;
    phase.current = "setup"; stopTicker(); releaseWake(); run.current = null; setDisplay(null); setEditor(null); setRegistered(null); summaryKey.current = null; sessionDate.current = null; setView("setup");
    requestAnimationFrame(() => setup.current?.querySelector<HTMLHeadingElement>("h2")?.focus());
  }
  function discard() { if (window.confirm("¿Descartar esta sesión? No se guardará en el diario.")) returnToSetup(false); }
  function openDiary() {
    if (registeredRef.current || editor || !run.current || !display || display.workMs < 1000 || !sessionDate.current || !summaryKey.current || !writable) return;
    opener.current = document.activeElement as HTMLElement;
    setEditor({ mode: "create", date: sessionDate.current, destination: "result", initialContent: { title: "Entrenamiento con temporizador", text: blockDiaryText(run.current.config, display, formatActivityDuration), durationSeconds: timerDiarySeconds(display) }, operationKey: summaryKey.current });
  }
  function saved(entry: EntryResponse["item"]) { if (registeredRef.current) return; registeredRef.current = true; setRegistered({ id: entry.id, date: entry.date, durationSeconds: entry.result?.durationSeconds ?? null }); setEditor(null); setEditorError(""); onSaved(entry); }
  const uncertainChange = useCallback((value: boolean) => { uncertain.current = value; onUncertainChange(value); setEditorError(value ? "El guardado no se confirmó. Reintentá la misma operación antes de salir del formulario." : ""); }, [onUncertainChange]);
  useEffect(() => () => { stopTicker(); releaseWake(); void audio.current?.close().catch(() => {}); }, []);
  useEffect(() => {
    if (!active || (view !== "run" && !unsavedSummary)) return;
    const visibility = () => { if (document.visibilityState !== "visible" && run.current && !run.current.paused) latestPause.current(); };
    const back = (event: PopStateEvent) => {
      if (!run.current || registeredRef.current) return;
      const destination = `${location.pathname}${location.search}${location.hash}`;
      event.stopImmediatePropagation(); history.pushState(history.state, "", activeHref.current || location.href); window.dispatchEvent(new Event("family-navigation"));
      if (uncertain.current) { setEditorError("El guardado no se confirmó. Reintentá la misma operación antes de salir."); return; }
      if (window.confirm("La sesión o su resumen todavía no se guardaron. ¿Salir y descartar el temporizador?")) { phase.current = "setup"; stopTicker(); releaseWake(); run.current = null; setDisplay(null); setEditor(null); setView("setup"); summaryKey.current = null; sessionDate.current = null; history.pushState(history.state, "", destination); window.dispatchEvent(new Event("family-navigation")); onExit(); }
    };
    const unload = (event: BeforeUnloadEvent) => { if (phase.current === "run" || unsavedSummary) { event.preventDefault(); event.returnValue = ""; } };
    document.addEventListener("visibilitychange", visibility); window.addEventListener("popstate", back, true); window.addEventListener("beforeunload", unload);
    return () => { document.removeEventListener("visibilitychange", visibility); window.removeEventListener("popstate", back, true); window.removeEventListener("beforeunload", unload); };
  }, [active, view, unsavedSummary, onExit]);
  function closeLibrary() { setLibrary(null); requestAnimationFrame(() => setup.current?.querySelector<HTMLHeadingElement>("h2")?.focus()); }
  const focusModel = display && session ? { ...blockFocus(display, session.phases, session.rounds), roundLabel: "Repetición" as const } : null;
  return <div data-testid="block-timer-screen" data-focus-mode={view === "run" ? "true" : undefined} data-timer-unsaved={view === "run" || unsavedSummary ? "true" : undefined}>
    {editorError && <p role="alert" className={styles.error}>{editorError}</p>}
    {editor ? <div className={styles.timerDiary} data-testid="timer-diary"><DiaryEditor key={`timer-${editor.operationKey}`} target={editor} today={today} activityFormEnabled={activityFormEnabled} onClose={() => { setEditor(null); requestAnimationFrame(() => opener.current?.focus()); }} onSaved={saved} onUncertainChange={uncertainChange} /></div> : view === "setup" ? <>
      <TimerFeedback client={client} onResolved={closeLibrary} />
      <div ref={setup} hidden={!!library}><TimerSequenceEditor onRoutine={onRoutine} key={state.loadRevision} client={client} onStart={start} onLibrary={() => setLibrary("browse")} onSave={() => setLibrary("save")} /></div>
      {library && <TimerLibrary client={client} creating={library === "save"} onClose={closeLibrary} onLoaded={closeLibrary} />}
    </> : view === "run" && focusModel ? <TimerFocus model={focusModel} unified readOnly={!writable} sound={sound} capability={capability} onPause={pause} onResume={() => void resume()} onSound={() => setSound(value => !value)} actions={[{ label: "Terminar y revisar", onClick: finishPartial }, { label: "Descartar sesión", onClick: discard, destructive: true }]} /> : display ? <section className={styles.sequenceSummary} aria-label="Resumen del temporizador">
      <h2 ref={title} tabIndex={-1}>{registered ? "Sesión registrada" : display.workMs < 1000 ? "Sesión finalizada" : display.complete ? "Sesión completa" : "Sesión parcial"}</h2>
      {display.workMs < 1000 && <p id="timer-short-message">No se puede registrar esta sesión: completá al menos 1 segundo de ejercicio.</p>}
      <div className={styles.sequenceSummaryTime}><p>{registered ? "Tiempo registrado" : "Tiempo para el diario"}</p><strong>{registered ? registered.durationSeconds === null ? "Sin duración" : formatActivityDuration(registered.durationSeconds) : timerDiarySeconds(display) ? formatActivityDuration(timerDiarySeconds(display)) : "0 s"}</strong></div>
      <details><summary>Ver {display.workMs < 1000 ? "tiempos ejecutados" : "desglose de tiempos"}</summary>
        <p>Ejercicio: {executedDuration(display.workMs)}</p><p>Descansos: {executedDuration(display.restMs)}</p><p>Cambios: {executedDuration(display.changeMs)} · Pausas: {executedDuration(display.pausedMs)}</p>
        <p>Duración prevista: {formatActivityDuration(Math.floor(display.totalMs / 1000))}</p><p>El diario incluye ejercicio y descansos. Excluye cambios y pausas.</p>
      </details>
      {!writable && <p>Modo de consulta: podés revisar el resumen, pero no registrar en el diario.</p>}
      <div className={styles.sequenceSummaryActions}>
        {registered ? <a href={`/entrenamiento?${new URLSearchParams({ fecha: registered.date, detalle: registered.id })}`}>Ver en mi diario</a> : <button type="button" className={styles.primary} disabled={!writable || display.workMs < 1000} aria-describedby={display.workMs < 1000 ? "timer-short-message" : undefined} onClick={openDiary}>Registrar en mi diario</button>}
        <button type="button" onClick={start}>Repetir</button><button type="button" onClick={() => returnToSetup()}>Volver al temporizador</button>
      </div>
    </section> : null}
  </div>;
}
