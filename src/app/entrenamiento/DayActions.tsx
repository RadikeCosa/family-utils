"use client";
import { useRef, useState } from "react";
import { diaryRequest, type EntryResponse } from "@/lib/training/diary-client";
import type { ActivityDay } from "@/lib/training/activity-month";
import { civilLabel } from "@/lib/calendar/civil";
import styles from "./training.module.css";

export default function DayActions({ day, today, enabled, onSaved, onRefresh }: {
  day: ActivityDay; today: string; enabled: boolean; onSaved: () => void; onRefresh: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [minutes, setMinutes] = useState("");
  const [effort, setEffort] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const attempt = useRef<{ key: string; body: Record<string, unknown> } | null>(null);
  const occupied = Object.values(day.counts).some(Boolean);
  const allowed = enabled && day.date <= today;

  async function save(kind: "training" | "rest") {
    if (busy) return;
    if (kind === "training" && day.rest && !confirm && !attempt.current) {
      setConfirm(true);
      return;
    }
    const payload = kind === "rest" ? { action: "record-day", date: day.date, kind }
      : { action: "record-day", date: day.date, kind, activity: { title: title.trim(), durationSeconds: Number(minutes) * 60, effort: Number(effort) }, replaceRest: day.rest };
    if (!attempt.current) attempt.current = { key: crypto.randomUUID(), body: payload };
    setBusy(true);
    setError("");
    try {
      await diaryRequest<EntryResponse>("entries", { method: "POST", body: JSON.stringify({ ...attempt.current.body, operationKey: attempt.current.key }) });
      attempt.current = null; setFrozen(false);
      setEditing(false); setConfirm(false); setTitle(""); setMinutes(""); setEffort("");
      onSaved();
    } catch (failure) {
      const err = failure as Error & { status?: number; code?: string };
      setError(err.message);
      if (err.status && err.status < 500) {
        attempt.current = null; setFrozen(false);
        setConfirm(false);
        if (err.status === 409) onRefresh();
      } else setFrozen(true);
    } finally { setBusy(false); }
  }
  if (!enabled) return null;
  return <section aria-label="Acciones del día" className={styles.editor}>
    <p>{civilLabel(day.date)}</p>
    {day.date > today && <p>Podés registrar actividad cuando llegue ese día.</p>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {!editing && <div className={styles.actions}>
      <button type="button" className={styles.primary} disabled={!allowed || busy || frozen} onClick={() => setEditing(true)}>Registrar actividad</button>
      <button type="button" disabled={!allowed || occupied || busy || frozen} onClick={() => void save("rest")}>Anotar descanso</button>
      {frozen && <button type="button" disabled={busy} onClick={() => void save("rest")}>Reintentar guardado</button>}
    </div>}
    {editing && <form onSubmit={event => { event.preventDefault(); void save("training"); }}>
      <fieldset disabled={busy || frozen} className={styles.fields}>
        <label>Tipo de ejercicio<input required maxLength={120} value={title} onChange={event => setTitle(event.target.value)} /></label>
        <label>Duración en minutos<input required type="number" min="1" max="1440" step="1" value={minutes} onChange={event => setMinutes(event.target.value)} /></label>
        <label>Intensidad percibida<select required value={effort} onChange={event => setEffort(event.target.value)}><option value="">Elegí de 1 a 10</option>{Array.from({ length: 10 }, (_, i) => <option key={i + 1}>{i + 1}</option>)}</select></label>
      </fieldset>
      {confirm && <p role="status">Esta actividad reemplazará el descanso registrado. Confirmá para guardar.</p>}
      <div className={styles.saveBar}>
        {frozen ? <button type="button" disabled={busy} onClick={() => void save("training")}>Reintentar guardado</button> : confirm ?
          <button type="button" disabled={busy} onClick={() => void save("training")}>Confirmar reemplazo</button> :
          <button type="submit" disabled={busy || !allowed}>Guardar actividad</button>}
        <button type="button" disabled={busy || frozen} onClick={() => { setEditing(false); setConfirm(false); setError(""); }}>Cancelar</button>
      </div>
    </form>}
  </section>;
}
