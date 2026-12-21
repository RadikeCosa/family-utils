"use client";
import { useEffect, useState } from "react";
import type { SessionSummary } from "@/lib/training/timer-diary-summary";
import type { DiaryObservations, TimerDiaryReview as Review } from "@/lib/training/timer-diary-contract";
import styles from "./simple-timer.module.css";

type Saved = { entry_id: string; review: Review; version: number };
type Details = { date: string; summary: SessionSummary; saved: Saved | null;
  comparable: { date: string; summary: SessionSummary; review: Review } | null };
const seconds = (ms: number) => Math.floor(ms / 1000);
const time = (ms: number) => {
  const s = seconds(ms); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
};
async function request(scope: string, sessionId: string, body?: Record<string, unknown>) {
  const response = await fetch("/api/training/timer/node/diary" + (body ? "" : "?sessionId=" + encodeURIComponent(sessionId)), {
    method: body ? "POST" : "GET", cache: "no-store", credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-Timer-Scope": scope },
    ...(body ? { body: JSON.stringify({ ...body, sessionId }) } : {}),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "No se pudo completar la operación.");
  return data;
}
const optionalFields = [
  ["loads", "Cargas y ajustes de material"], ["repetitions", "Repeticiones realizadas"],
  ["leftDiscomfort", "Molestias del lado izquierdo"], ["rightDiscomfort", "Molestias del lado derecho"],
  ["finishReason", "Motivo de finalización"], ["notes", "Notas"],
] as const;
const nextFields = [["nextDayKnees", "Rodillas"], ["nextDayShoulders", "Hombros"], ["nextDayEnergy", "Energía"]] as const;
export default function TimerDiaryReview({ sessionId, scope }: { sessionId: string; scope: string }) {
  const [details, setDetails] = useState<Details | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    request(scope, sessionId).then((data: Details) => {
      if (!active) return;
      setDetails(data);
      setReview(data.saved?.review ?? { date: data.date, effort: 0,
        durationSeconds: seconds(data.summary.times.recordedMs), confirmedBikeSeconds: null, observations: {} });
    }).catch((error: Error) => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, [scope, sessionId, attempt]);
  function observation(key: keyof DiaryObservations, value: string | number | null) {
    setReview(previous => previous ? { ...previous, observations: { ...previous.observations, [key]: value } } : previous);
  }
  async function register() {
    if (!review) return;
    setBusy(true); setMessage("");
    try {
      const { saved } = await request(scope, sessionId, { action: "register", operationId: sessionId, review });
      setDetails(previous => previous && { ...previous, saved }); setMessage("Sesión registrada en el Diario.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "No se pudo registrar."); }
    finally { setBusy(false); }
  }
  async function saveNextDay() {
    if (!review || !details?.saved) return;
    setBusy(true); setMessage("");
    try {
      const observations = Object.fromEntries(nextFields.map(([key]) => [key, review.observations[key]]));
      const { saved } = await request(scope, sessionId, { action: "observations", version: details.saved.version, observations });
      setDetails(previous => previous && { ...previous, saved }); setReview(saved.review);
      setMessage("Observaciones actualizadas.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "No se pudo guardar."); }
    finally { setBusy(false); }
  }
  if (!details || !review) return <section><p role="status">{message || "Preparando resumen…"}</p>
    {message && <button type="button" onClick={() => setAttempt(n => n + 1)}>Reintentar resumen</button>}</section>;
  if (dismissed) return <button type="button" onClick={() => setDismissed(false)}>Revisar resumen</button>;
  const { summary, comparable, saved } = details, t = summary.times;
  return <section className={styles.duration} aria-labelledby="timer-diary-title">
    <h3 id="timer-diary-title">Resumen de la sesión</h3>
    <p>{summary.completedRounds.length} de {summary.plannedRounds} vueltas completas.
      {summary.partialRound && ` Vuelta parcial: ${summary.partialRound.round}.`}</p>
    {summary.exit && <p>Salida en {summary.exit.name} · {time(summary.exit.elapsedInStepMs)} transcurridos.</p>}
    {summary.replacements.map((r, i) => <p key={i}>Vuelta {r.round} · {r.before} → {r.after}</p>)}
    {!!summary.skipped.length && <p>Pasos omitidos: {summary.skipped.length}.</p>}
    <details><summary>Detalle de tiempos</summary><dl>
      <dt>Estaciones, incluido sobrante de ventana</dt><dd>{time(t.stationMs + t.windowRemainderMs + t.includedChangeMs)}</dd>
      <dt>Descanso programado</dt><dd>{time(t.scheduledRestMs)}</dd>
      <dt>Cambios adicionales</dt><dd>{time(t.additionalTransitionMs)}</dd>
      <dt>Descanso ampliado</dt><dd>{time(t.manualRestExtensionMs)}</dd>
      <dt>Pausa manual</dt><dd>{time(t.manualPauseMs)}</dd>
      {t.unclassifiedMs > 0 && <><dt>Tiempo sin clasificar</dt><dd>{time(t.unclassifiedMs)}</dd></>}
      <dt>Tiempo de reloj</dt><dd>{time(t.clockMs)}</dd>
      <dt>Bici prevista</dt><dd>{time(summary.bike.plannedMs)} · moderada {time(summary.bike.moderatePlannedMs)}</dd>
    </dl></details>
    {!saved ? <form className={styles.diaryForm} onSubmit={event => { event.preventDefault(); void register(); }}>
      <label>Fecha<input type="date" required value={review.date} onChange={e => setReview({ ...review, date: e.target.value })} /></label>
      <label>Duración para Diario (segundos)<input type="number" min="0" max="14400" required value={review.durationSeconds}
        onChange={e => setReview({ ...review, durationSeconds: Number(e.target.value) })} /></label>
      <label>Esfuerzo global (1 a 10)<input type="number" min="1" max="10" required value={review.effort || ""}
        onChange={e => setReview({ ...review, effort: Number(e.target.value) })} /></label>
      <label>Bici confirmada (segundos, opcional)<input type="number" min="0" max={Math.floor(t.activeMs / 1000)}
        value={review.confirmedBikeSeconds ?? ""} onChange={e => setReview({ ...review, confirmedBikeSeconds: e.target.value === "" ? null : Number(e.target.value) })} /></label>
      <details><summary>Datos opcionales</summary>
        <label>Esfuerzo de bici (1 a 10)<input type="number" min="1" max="10" value={review.observations.bikeEffort ?? ""}
          onChange={e => observation("bikeEffort", e.target.value === "" ? null : Number(e.target.value))} /></label>
        {optionalFields.map(([key, label]) => <label key={key}>{label}<input maxLength={1000}
          value={review.observations[key] ?? ""} onChange={e => observation(key, e.target.value)} /></label>)}
      </details>
      <div className={styles.controls}><button type="submit" disabled={busy}>Registrar en Diario</button>
        <button type="button" disabled={busy} onClick={() => setDismissed(true)}>Descartar registro</button></div>
    </form> : <>
      <p>Sesión registrada. <a href={"/entrenamiento?fecha=" + saved.review.date + "&detalle=" + saved.entry_id}>Ver en Diario</a></p>
      <details><summary>Observaciones del día siguiente</summary>
        {nextFields.map(([key, label]) => <label key={key}>{label}<input maxLength={1000}
          value={review.observations[key] ?? ""} onChange={e => observation(key, e.target.value)} /></label>)}
        <button type="button" disabled={busy} onClick={() => void saveNextDay()}>Guardar observaciones</button>
      </details>
    </>}
    {comparable && <p>Última sesión comparable ({comparable.date}).
      {" "}Duración registrada: {time(comparable.review.durationSeconds * 1000)} · esfuerzo {comparable.review.effort}/10.
      {comparable.review.observations.loads && <> Ajustes anotados: {comparable.review.observations.loads}.</>}
      {" "}Bici confirmada: {comparable.review.confirmedBikeSeconds === null ? "desconocida" : time(comparable.review.confirmedBikeSeconds * 1000)}.</p>}
    <p role="status" aria-live="polite">{message}</p>
  </section>;
}
