"use client";

import { useState } from "react";
import { compileTimeline, MAX_TIMER_MS, type TimerGroup, type TimerNode } from "@/lib/training/simple-timer";
import { thursdayRoutine } from "@/lib/training/timer-reference";
import { stationNode } from "@/lib/training/timer-station";
import { routineClock } from "@/lib/training/timer-preview";
import styles from "./simple-timer.module.css";

type Row = { id: string; name: string; seconds: number; kind: "work" | "rest" };

export default function QuickRoutineEditor({ onStart, onSave, onAdvanced, busy }: {
  onStart: (root: TimerGroup) => void;
  onSave?: (root: TimerGroup) => void;
  onAdvanced: (root: TimerGroup) => void;
  busy: boolean;
}) {
  const [name, setName] = useState("Mi entrenamiento");
  const [rows, setRows] = useState<Row[]>([{ id: "row-1", name: "Ejercicio", seconds: 60, kind: "work" }]);
  const [nextId, setNextId] = useState(2);
  const [rounds, setRounds] = useState(1);
  const [warmup, setWarmup] = useState(0);
  const [closing, setClosing] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  function add(kind: Row["kind"]) {
    const id = "row-" + nextId;
    setRows(old => [...old, { id, name: kind === "work" ? "Ejercicio" : "Descanso", seconds: kind === "work" ? 60 : 30, kind }]);
    setNextId(n => n + 1);
    setEditing(id);
  }
  function update(id: string, patch: Partial<Row>) {
    setRows(old => old.map(row => row.id === id ? { ...row, ...patch } : row));
  }
  let root: TimerGroup | null = null;
  let total = 0;
  try {
    if (!name.trim() || !rows.some(row => row.kind === "work") || rounds < 1 || rounds > 100 ||
      !Number.isInteger(rounds) || rows.some(row => !row.name.trim() || !Number.isInteger(row.seconds) || row.seconds < 1)) throw new Error();
    const section = (id: string, title: string, seconds: number): TimerNode => ({
      type: "step", id, name: title, kind: "preparation", durationMs: seconds * 1000,
    });
    const children: TimerNode[] = rows.map(row => row.kind === "rest" ?
      { type: "step", id: row.id, name: row.name, kind: "rest", durationMs: row.seconds * 1000 } :
      { ...stationNode({ id: row.id, name: row.name, mode: "timed", durationMs: row.seconds * 1000,
        details: { exerciseName: row.name } }), role: "station" });
    const last = children.at(-1);
    root = { type: "group", id: "routine", name: name.trim(), role: "routine", repeats: 1, children: [
      ...(warmup > 0 ? [section("warmup", "Calentamiento", warmup)] : []),
      { type: "group", id: "circuit", name: "Circuito", role: "circuit", repeats: rounds, children,
        ...(last?.type === "step" && last.kind === "rest" ? { finalRestId: last.id } : {}) },
      ...(closing > 0 ? [section("closing", "Cierre", closing)] : []),
    ] };
    total = compileTimeline([root]).at(-1)!.endMs;
    if (total > MAX_TIMER_MS) root = null;
  } catch { root = null; }
  return <section className={styles.routineEditor} aria-label="Crear rutina">
    <h3>Mi entrenamiento</h3>
    <details><summary>Usar una plantilla o editar circuitos</summary>
      <button type="button" onClick={() => {
        if (window.confirm("¿Abrir el editor avanzado con la plantilla Jueves?")) onAdvanced(thursdayRoutine());
      }}>Abrir editor de plantillas</button>
    </details>
    <label>Nombre<input value={name} maxLength={120} onChange={e => setName(e.target.value)} /></label>
    <TimeField label="Calentamiento" seconds={warmup} onChange={setWarmup} />
    <ol className={styles.simpleList}>
      {rows.map((row, index) => <li key={row.id}>
        <button type="button" aria-expanded={editing === row.id} onClick={() => setEditing(editing === row.id ? null : row.id)}>
          {row.name} · {routineClock(row.seconds * 1000)} · Editar
        </button>
        {editing === row.id && <div className={styles.fields}>
          <label>Nombre<input value={row.name} onChange={e => update(row.id, { name: e.target.value })} /></label>
          <TimeField label="Duración" seconds={row.seconds} onChange={seconds => update(row.id, { seconds })} />
          <button type="button" disabled={index === 0} onClick={() => setRows(old => {
            const next = [...old]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; return next;
          })}>Subir</button>
          <button type="button" onClick={() => { setRows(old => old.filter(item => item.id !== row.id)); setEditing(null); }}>Quitar</button>
          <button type="button" onClick={() => setEditing(null)}>Listo</button>
        </div>}
      </li>)}
    </ol>
    <div className={styles.controls}>
      <button type="button" onClick={() => add("work")}>Agregar ejercicio</button>
      <button type="button" onClick={() => add("rest")}>Agregar descanso</button>
    </div>
    <label>Vueltas<input type="number" min={1} max={100} value={rounds} onChange={e => setRounds(Number(e.target.value))} /></label>
    <TimeField label="Cierre" seconds={closing} onChange={setClosing} />
    <p>Duración total {root ? routineClock(total) : "Revisá los datos"}</p>
    <div className={styles.controls}>
      {onSave && <button type="button" disabled={!root || busy} onClick={() => root && onSave(root)}>Guardar rutina</button>}
      <button type="button" disabled={!root || busy} onClick={() => root && onAdvanced(root)}>Editar opciones avanzadas</button>
      <button type="button" className={styles.primary} disabled={!root || busy} onClick={() => root && onStart(root)}>Iniciar</button>
    </div>
  </section>;
}

function TimeField({ label, seconds, onChange }: { label: string; seconds: number; onChange: (seconds: number) => void }) {
  return <fieldset className={styles.duration}><legend>{label}</legend>
    <div className={styles.durationFields}>
      <label>Minutos<input type="number" min={0} max={60} value={Math.floor(seconds / 60)}
        onChange={e => onChange(Number(e.target.value) * 60 + seconds % 60)} /></label>
      <label>Segundos<input type="number" min={0} max={59} value={seconds % 60}
        onChange={e => { const value = Number(e.target.value); if (value >= 0 && value < 60) onChange(Math.floor(seconds / 60) * 60 + value); }} /></label>
    </div>
  </fieldset>;
}
