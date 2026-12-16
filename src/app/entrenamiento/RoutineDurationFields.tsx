"use client";
import { useEffect, useId, useRef, useState } from "react";
import styles from "./routine-editor.module.css";

type Props = { label: string; seconds: number; onChange: (seconds: number) => void };
function split(seconds: number) { return { minutes: String(Math.floor(seconds / 60)), seconds: seconds === 0 ? "" : String(seconds % 60) }; }
/** Presentation adapter only: the routine and draft still contain integer seconds. */
export default function RoutineDurationFields({ label, seconds, onChange }: Props) {
  const [fields, setFields] = useState(() => split(seconds)), [invalid, setInvalid] = useState(false);
  const emitted = useRef(seconds), helpId = useId();
  useEffect(() => {
    if (seconds !== emitted.current) { emitted.current = seconds; setFields(split(seconds)); setInvalid(false); }
  }, [seconds]);
  function update(key: "minutes" | "seconds", value: string) {
    const next = { ...fields, [key]: value }, minutes = Number(next.minutes), remainder = Number(next.seconds);
    const valid = Number.isInteger(minutes) && Number.isInteger(remainder) && minutes >= 0 && remainder >= 0 && remainder < 60 && minutes * 60 + remainder <= 3600;
    setFields(next); setInvalid(!valid);
    emitted.current = valid ? minutes * 60 + remainder : 0;
    onChange(emitted.current);
  }
  return <fieldset className={styles.duration}><legend>{label}</legend>
    <div className={styles.durationRow}>
      <label>Minutos<input aria-label={`${label}: minutos`} aria-describedby={helpId} aria-invalid={invalid || undefined} type="number" inputMode="numeric" min={0} max={60} step={1} value={fields.minutes} onChange={e => update("minutes", e.target.value)} /></label>
      <label>Segundos<input aria-label={`${label}: segundos`} aria-describedby={helpId} aria-invalid={invalid || undefined} type="number" inputMode="numeric" min={0} max={59} step={1} value={fields.seconds} onChange={e => update("seconds", e.target.value)} /></label>
    </div>
    <p id={helpId} className={invalid ? styles.errors : styles.help}>{invalid ? "Usá minutos enteros, segundos de 0 a 59 y un total de hasta 60:00." : "0:01–60:00 · minutos y segundos enteros."}</p>
  </fieldset>;
}
