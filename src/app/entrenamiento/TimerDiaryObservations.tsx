"use client";
import { useEffect, useState } from "react";
import type { DiaryObservations } from "@/lib/training/timer-diary-contract";
import styles from "./simple-timer.module.css";

const fields = [["nextDayKnees", "Rodillas"], ["nextDayShoulders", "Hombros"], ["nextDayEnergy", "Energía"]] as const;
type Saved = { session_id: string; version: number; review: { observations: DiaryObservations } };
export default function TimerDiaryObservations({ entryId, scope }: { entryId: string; scope: string }) {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [values, setValues] = useState<DiaryObservations>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/training/timer/node/diary?entryId=" + encodeURIComponent(entryId), {
      headers: { "X-Timer-Scope": scope }, cache: "no-store", signal: controller.signal,
    }).then(async response => {
      if (!response.ok) return;
      const data = await response.json();
      if (!controller.signal.aborted && data.saved) { setSaved(data.saved); setValues(data.saved.review.observations); }
    }).catch(() => {});
    return () => controller.abort();
  }, [entryId, scope]);
  async function submit() {
    if (!saved) return;
    setBusy(true); setMessage("");
    try {
      const observations = Object.fromEntries(fields.map(([key]) => [key, values[key]]));
      const response = await fetch("/api/training/timer/node/diary", { method: "POST",
        headers: { "Content-Type": "application/json", "X-Timer-Scope": scope },
        body: JSON.stringify({ action: "observations", sessionId: saved.session_id, version: saved.version, observations }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setSaved(data.saved); setMessage("Observaciones actualizadas.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "No se pudo guardar."); }
    finally { setBusy(false); }
  }
  if (!saved) return null;
  return <details className={styles.duration}><summary>Observaciones del día siguiente</summary>
    {fields.map(([key, label]) => <label key={key}>{label}<input maxLength={1000} value={values[key] ?? ""}
      onChange={event => setValues({ ...values, [key]: event.target.value })} /></label>)}
    <button type="button" disabled={busy} onClick={() => void submit()}>Guardar observaciones</button>
    <p role="status">{message}</p>
  </details>;
}
