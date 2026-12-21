"use client";
import { useState } from "react";
import type { RoutineVersion } from "@/lib/training/timer-storage-contract";
import type { useTimerStorage } from "./useTimerStorage";
import styles from "./simple-timer.module.css";

export default function TimerLibrary({ storage, onLoad }: {
  storage: ReturnType<typeof useTimerStorage>; onLoad: (value: RoutineVersion) => void;
}) {
  const [selected, setSelected] = useState("");
  const [name, setName] = useState("");
  const [history, setHistory] = useState<{ version: number; name: string }[]>([]);
  const [error, setError] = useState("");
  const item = storage.routines.find(r => r.id === selected);
  async function choose(id: string) {
    setSelected(id); setError(""); setHistory([]);
    const routine = storage.routines.find(r => r.id === id); setName(routine?.name ?? "");
    if (!id || !storage.client) return;
    try { setHistory((await storage.client.history(id)).history); }
    catch { setError("No se pudo consultar el historial."); }
  }
  async function load(version: number) {
    if (!storage.client) return;
    try {
      const value = await storage.client.version(selected, version);
      onLoad(value as RoutineVersion);
    } catch { setError("No se pudo cargar esa versión."); }
  }
  async function mutate(action: "rename" | "duplicate") {
    if (!item || !name.trim()) return;
    const result = await storage.saveRoutine(action, action === "rename"
      ? { id: item.id, version: item.version, name }
      : { sourceId: item.id, sourceVersion: item.version, name });
    if (result) { setSelected(result.id); setHistory([]); }
  }
  return <section className={styles.duration} aria-labelledby="timer-library-title">
    <h3 id="timer-library-title">Mis rutinas</h3>
    {!storage.ready && <p role="status">Consultando biblioteca…</p>}
    <label>Rutina guardada<select value={selected} onChange={e => void choose(e.target.value)}>
      <option value="">Elegir rutina</option>
      {storage.routines.map(r => <option key={r.id} value={r.id}>{r.name} · v{r.version}</option>)}
    </select></label>
    {item && <>
      <label>Nombre para renombrar o duplicar<input value={name} maxLength={120} onChange={e => setName(e.target.value)} /></label>
      <div className={styles.controls}>
        <button type="button" disabled={storage.busy} onClick={() => void load(item.version)}>Cargar versión actual</button>
        <button type="button" disabled={storage.busy || !storage.writable || !name.trim()} onClick={() => void mutate("rename")}>Renombrar</button>
        <button type="button" disabled={storage.busy || !storage.writable || !name.trim()} onClick={() => void mutate("duplicate")}>Duplicar</button>
      </div>
      {!!history.length && <details><summary>Historial de versiones</summary><ul>
        {history.map(v => <li key={v.version}><button type="button" onClick={() => void load(v.version)}>Cargar v{v.version} · {v.name}</button></li>)}
      </ul></details>}
    </>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
