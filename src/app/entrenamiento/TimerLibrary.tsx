"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { savedTimerName, summarizeBlockTimerConfig, type SavedTimer } from "@/lib/training/timer-config";
import type { TimerClient } from "@/lib/training/timer-client";
import styles from "./training.module.css";

type NameAction = { kind: "create" } | { kind: "rename"; item: SavedTimer };
export default function TimerLibrary({ client, creating, onClose, onLoaded }: { client: TimerClient; creating: boolean; onClose: () => void; onLoaded: () => void }) {
  const state = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getSnapshot);
  const [nameAction, setNameAction] = useState<NameAction | null>(creating ? { kind: "create" } : null), [name, setName] = useState(""), [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null), input = useRef<HTMLInputElement>(null), loadButtons = useRef(new Map<string, HTMLButtonElement>());
  const disabled = !state.writable || !state.ready || state.busy || !!state.conflict;
  useEffect(() => { if (nameAction) input.current?.focus(); else heading.current?.focus(); }, [nameAction]);
  async function submitName(event: React.FormEvent) {
    event.preventDefault(); if (disabled || !nameAction) return;
    let normalized: string;
    try { normalized = savedTimerName(name); } catch (failure) { setError((failure as Error).message); input.current?.focus(); return; }
    const action = nameAction.kind === "create" ? { action: "create", name: normalized, config: state.config } : { action: "rename", id: nameAction.item.id, version: nameAction.item.version, name: normalized };
    if (await client.mutate(action)) { if (nameAction.kind === "create") onLoaded(); else setNameAction(null); }
  }
  async function remove(item: SavedTimer) {
    if (!window.confirm(`¿Eliminar «${item.name}» de Guardados?`)) return;
    const index = state.saved.findIndex(value => value.id === item.id), nextId = state.saved[index + 1]?.id ?? state.saved[index - 1]?.id;
    if (await client.mutate({ action: "delete", id: item.id, version: item.version })) requestAnimationFrame(() => (nextId ? loadButtons.current.get(nextId) ?? heading.current : heading.current)?.focus());
  }
  return <section className={styles.sequenceLibrary} aria-label="Mis temporizadores">
    <header className={styles.sequenceHeader}><h2 ref={heading} tabIndex={-1}>{nameAction ? nameAction.kind === "create" ? "Guardar temporizador" : "Renombrar temporizador" : "Mis temporizadores"}</h2><button type="button" onClick={onClose}>Volver al temporizador</button></header>
    {nameAction ? <form onSubmit={submitName} className={styles.sequenceNameForm}>
      <label>Nombre del temporizador<input ref={input} maxLength={120} value={name} aria-invalid={!!error} aria-describedby={error ? "timer-name-error" : undefined} onChange={event => { setName(event.target.value); setError(""); }} /></label>
      {error && <p id="timer-name-error" className={styles.sequenceError}>{error}</p>}
      <div className={styles.actions}><button type="submit" className={styles.primary} disabled={disabled || nameAction.kind === "create" && state.saved.length >= 100}>Guardar</button><button type="button" disabled={state.busy} onClick={() => { if (creating) onClose(); else setNameAction(null); }}>Cancelar</button></div>
    </form> : <>
      <h3>Guardados</h3>
      {!state.saved.length && <p className={styles.sequenceMuted}>Todavía no guardaste temporizadores. Podés guardar el que estás preparando.</p>}
      <ul className={styles.timerLibraryList}>{state.saved.map(item => <li key={item.id}>
        <h4>{item.name}</h4><p>{summarizeBlockTimerConfig(item.config)}</p>
        <div className={styles.actions}>
          <button ref={node => { if (node) loadButtons.current.set(item.id, node); else loadButtons.current.delete(item.id); }} type="button" disabled={state.busy || !!state.conflict} onClick={() => { if (client.load(item.config, { id: item.id, version: item.version })) onLoaded(); }}>Cargar {item.name}</button>
          <details className={styles.sequenceItemOptions}><summary>Más opciones<span className={styles.srOnly}> de {item.name}</span></summary><div className={styles.actions}>
            <button type="button" disabled={disabled} onClick={() => { setName(item.name); setError(""); setNameAction({ kind: "rename", item }); }}>Renombrar {item.name}</button>
            <button type="button" disabled={disabled} onClick={() => void remove(item)}>Eliminar {item.name}</button>
          </div></details>
        </div>
      </li>)}</ul>
      {state.saved.length >= 100 && <p>Tenés 100 guardados. Eliminá uno para guardar otro; podés seguir actualizándolos.</p>}
      <h3>Recientes</h3>
      {!state.recent.length && <p className={styles.sequenceMuted}>Los temporizadores que inicies aparecerán acá.</p>}
      <ul className={styles.timerLibraryList}>{state.recent.map((item, index) => <li key={item.id}><p>{summarizeBlockTimerConfig(item.config)}</p><button type="button" disabled={state.busy || !!state.conflict} onClick={() => { if (client.load(item.config, null)) onLoaded(); }}>Cargar reciente {index + 1}</button></li>)}</ul>
    </>}
  </section>;
}
