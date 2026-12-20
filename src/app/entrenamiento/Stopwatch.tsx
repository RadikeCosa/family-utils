"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { elapsedTime, emptyStopwatch, formatStopwatch, lapExtremes, MAX_LAPS, MAX_STOPWATCH_MS, stopwatchAction, type StopwatchState } from "@/lib/training/stopwatch";
import { parseStopwatch, readStopwatch, readWakePreference, stopwatchKey, wakePreferenceKey, writeStopwatch, writeWakePreference } from "@/lib/training/stopwatch-storage";
import { useStopwatchWakeLock } from "./useStopwatchWakeLock";
import styles from "./stopwatch.module.css";

export default function Stopwatch({ scope }: { scope: string }) {
  return <StopwatchSession key={scope} scope={scope} />;
}

function StopwatchSession({ scope }: { scope: string }) {
  const [state, setState] = useState<StopwatchState>(emptyStopwatch);
  const current = useRef(state);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(0);
  const [wake, setWake] = useState(true);
  const [notice, setNotice] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const resetButton = useRef<HTMLButtonElement>(null);
  const startButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const wakeStatus = useStopwatchWakeLock(ready && state.status === "running", wake);

  useEffect(() => {
    function apply(next: StopwatchState) { current.current = next; setState(next); }
    const hydration = requestAnimationFrame(() => {
    try {
      apply(readStopwatch(window.localStorage, scope));
      setWake(readWakePreference(window.localStorage, scope));
    } catch { setNotice("El almacenamiento local no está disponible."); }
    setNow(Date.now());
    setReady(true);
    });
    function sync(event: StorageEvent) {
      if (event.key === stopwatchKey(scope) || event.key === null) {
        apply(parseStopwatch(event.newValue));
        setNow(Date.now());
      }
      if (event.key === wakePreferenceKey(scope) || event.key === null) setWake(event.newValue !== "false");
    }
    window.addEventListener("storage", sync);
    return () => { cancelAnimationFrame(hydration); window.removeEventListener("storage", sync); };
  }, [scope]);

  const commit = useCallback((next: StopwatchState) => {
    current.current = next;
    setState(next);
    try {
      if (!writeStopwatch(window.localStorage, scope, next)) setNotice("No se pudo guardar el cronómetro en este dispositivo.");
    } catch { setNotice("No se pudo guardar el cronómetro en este dispositivo."); }
  }, [scope]);

  useEffect(() => {
    if (!ready || state.status !== "running") return;
    let frame = 0;
    function render() {
      const time = Date.now();
      setNow(time);
      if (elapsedTime(current.current, time) >= MAX_STOPWATCH_MS) {
        commit(stopwatchAction(current.current, "pause", time));
        setAnnouncement("Cronómetro en pausa. Tiempo máximo alcanzado.");
        return;
      }
      if (document.visibilityState === "visible") frame = requestAnimationFrame(render);
    }
    function visibility() {
      cancelAnimationFrame(frame);
      if (document.visibilityState === "visible") frame = requestAnimationFrame(render);
    }
    frame = requestAnimationFrame(render);
    document.addEventListener("visibilitychange", visibility);
    return () => { cancelAnimationFrame(frame); document.removeEventListener("visibilitychange", visibility); };
  }, [ready, state.status, commit]);

  function act(action: "start" | "pause" | "lap" | "reset") {
    const time = Date.now();
    const next = stopwatchAction(current.current, action, time);
    commit(next);
    setNow(time);
    if (action === "lap" && next.laps.length) {
      const lap = next.laps[next.laps.length - 1];
      setAnnouncement(`Vuelta ${next.laps.length}: ${formatStopwatch(lap.partialMs)}`);
    } else setAnnouncement(action === "start" ? "En marcha" : action === "pause" ? "En pausa" : "Detenido");
  }
  function reset() {
    if (elapsedTime(current.current, Date.now()) || current.current.laps.length) {
      dialog.current?.showModal();
      cancelButton.current?.focus();
    } else act("reset");
  }
  function closeDialog() { dialog.current?.close(); resetButton.current?.focus(); }
  function toggleWake(enabled: boolean) {
    setWake(enabled);
    try {
      if (!writeWakePreference(window.localStorage, scope, enabled)) setNotice("No se pudo guardar la preferencia de pantalla.");
    } catch { setNotice("No se pudo guardar la preferencia de pantalla."); }
  }

  const elapsed = elapsedTime(state, now);
  const extremes = lapExtremes(state.laps);
  const status = state.status === "running" ? "En marcha" : state.status === "paused" ? "En pausa" : "Detenido";
  return <section className={styles.panel} aria-labelledby="stopwatch-title">
    <h2 id="stopwatch-title">Cronómetro</h2>
    <p className={styles.status}>{status}</p>
    <div className={styles.time} aria-live="off">{formatStopwatch(elapsed)}</div>
    <p>Vuelta actual <strong className={styles.numeric}>{formatStopwatch(Math.max(0, elapsed - state.lapStartElapsedMs))}</strong></p>
    <div className={styles.controls}>
      {state.status === "idle" && <button ref={startButton} disabled={!ready} onClick={() => act("start")}>Iniciar</button>}
      {state.status === "running" && <>
        <button className={styles.secondary} disabled={state.laps.length >= MAX_LAPS || elapsed >= MAX_STOPWATCH_MS} onClick={() => act("lap")}>Vuelta</button>
        <button className={styles.pause} onClick={() => act("pause")}>Pausar</button>
      </>}
      {state.status === "paused" && <>
        <button className={styles.secondary} ref={resetButton} onClick={reset}>Reiniciar</button>
        <button disabled={elapsed >= MAX_STOPWATCH_MS} onClick={() => act("start")}>Continuar</button>
      </>}
    </div>
    {state.laps.length >= MAX_LAPS && <p>Se alcanzó el máximo de 999 vueltas.</p>}
    {elapsed >= MAX_STOPWATCH_MS && <p>Se alcanzó el tiempo máximo.</p>}
    <label className={styles.preference}>
      <input type="checkbox" checked={wake} disabled={!ready || wakeStatus === "unavailable"} onChange={event => toggleWake(event.target.checked)} />
      Mantener pantalla encendida
    </label>
    <p className={styles.hint}>{wakeStatus === "unavailable" ? "No disponible en este navegador." : wakeStatus === "active" ? "Pantalla activa." : "Se activa mientras el cronómetro está en marcha."}</p>
    {notice && <p role="status">{notice}</p>}
    <span className={styles.srOnly} aria-live="polite" aria-atomic="true">{announcement}</span>
    {state.laps.length > 0 && <div className={styles.laps}>
      <h3>Vueltas</h3>
      <table><thead><tr><th>Vuelta</th><th>Parcial</th><th>Total</th></tr></thead>
        <tbody>{state.laps.map((lap, index) => ({ ...lap, index })).reverse().map(lap =>
          <tr key={lap.index}><th>{lap.index + 1}
            {extremes?.best === lap.index && <small>Más rápida</small>}
            {extremes?.worst === lap.index && <small>Más lenta</small>}
          </th><td>{formatStopwatch(lap.partialMs)}</td><td>{formatStopwatch(lap.totalMs)}</td></tr>)}</tbody>
      </table>
    </div>}
    <dialog ref={dialog} className={styles.dialog} onCancel={event => { event.preventDefault(); closeDialog(); }} aria-labelledby="reset-title">
      <h3 id="reset-title">¿Reiniciar cronómetro?</h3>
      <p>Se borrarán el tiempo y las vueltas de esta sesión.</p>
      <button className={styles.secondary} ref={cancelButton} onClick={closeDialog}>Cancelar</button>
      <button onClick={() => { dialog.current?.close(); act("reset"); requestAnimationFrame(() => startButton.current?.focus()); }}>Reiniciar</button>
    </dialog>
  </section>;
}
