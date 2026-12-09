"use client";
import { useRef } from "react";
import { summarizeBlockTimerConfig, type SavedTimer } from "@/lib/training/timer-config";
import type { TimerClient } from "@/lib/training/timer-client";
import styles from "./training.module.css";

type Props = { client: TimerClient; valid: boolean; focusEditor: () => void };
export default function TimerLibrary({ client, valid, focusEditor }: Props) {
  const state = client.getSnapshot(), heading = useRef<HTMLHeadingElement>(null), save = useRef<HTMLButtonElement>(null), update = useRef<HTMLButtonElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const disabled = !state.writable || !state.ready || state.busy || !!state.conflict;
  const date = (value: string) => new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(value));
  const load = (config: SavedTimer["config"], source: { id: string; version: number } | null, opener: HTMLElement) => {
    if (client.load(config, source)) requestAnimationFrame(focusEditor); else opener.focus();
  };
  async function create() {
    const name = window.prompt("Nombre del circuito guardado"); if (name === null) { save.current?.focus(); return; }
    await client.mutate({ action: "create", name, config: state.config }); save.current?.focus();
  }
  async function remove(item: SavedTimer) {
    const opener = buttons.current.get(item.id);
    if (!window.confirm(`¿Eliminar «${item.name}» de Guardados?`)) { opener?.focus(); return; }
    const index = state.saved.findIndex(value => value.id === item.id), nextId = state.saved[index + 1]?.id ?? state.saved[index - 1]?.id;
    if (await client.mutate({ action: "delete", id: item.id, version: item.version })) requestAnimationFrame(() => { const next = nextId ? buttons.current.get(nextId) : null; (next ?? heading.current)?.focus(); });
    else opener?.focus();
  }
  async function resolve(replace: boolean, opener: HTMLButtonElement) {
    const conflict = state.conflict;
    const deleting = replace && conflict?.kind === "saved" && conflict.action.action === "delete";
    const index = deleting ? state.saved.findIndex(item => item.id === conflict.remote.id) : -1;
    const nextId = state.saved[index + 1]?.id ?? state.saved[index - 1]?.id;
    const resolved = await client.resolveConflict(replace);
    requestAnimationFrame(() => {
      if (!resolved) opener.focus();
      else if (deleting) (nextId ? buttons.current.get(nextId) ?? heading.current : heading.current)?.focus();
      else focusEditor();
    });
  }
  return <section className={styles.timerLibrary} aria-label="Mis circuitos">
    <p aria-live="polite" aria-atomic="true" data-testid="timer-save-status">{!state.ready ? "Recuperando configuración…" : state.status}</p>
    {state.notice && <p aria-live="polite">{state.notice}</p>}
    {!state.writable && <p className={styles.notice}>Modo de consulta: los cambios son temporales y se pierden al recargar.</p>}
    {state.error && <p role="alert" className={styles.error}>{state.error}</p>}
    {state.error && !state.ready && <button type="button" onClick={() => void client.start()}>Reintentar recuperación</button>}
    {state.error && state.ready && state.writable && <button type="button" onClick={() => client.retryDraft()}>Reintentar borrador</button>}
    {state.pendingUses > 0 && <button type="button" onClick={() => client.retryUses()}>Reintentar recientes</button>}
    {state.conflict && <div className={styles.notice}>
      <p>{state.conflict.kind === "draft" ? "El borrador cambió en otro dispositivo." : `«${state.conflict.remote.name}» cambió en otro dispositivo. ${summarizeBlockTimerConfig(state.conflict.remote.config)}`}</p>
      <div className={styles.actions}>
        <button type="button" disabled={state.busy} onClick={event => void resolve(false, event.currentTarget)}>Cargar versión remota</button>
        <button type="button" disabled={state.busy} onClick={event => void resolve(true, event.currentTarget)}>{state.conflict.kind === "saved" && state.conflict.action.action === "delete" ? "Revisar y confirmar eliminación" : "Reemplazar con mi copia"}</button>
      </div>
    </div>}
    <details><summary>Guardados ({state.saved.length})</summary>
      <h4 ref={heading} tabIndex={-1}>Tus circuitos guardados</h4>
      {!state.saved.length && <p className={styles.muted}>Todavía no guardaste circuitos con nombre.</p>}
      <ul className={styles.timerLibraryList}>{state.saved.map(item => <li key={item.id}>
        <strong>{item.name}</strong><p>{summarizeBlockTimerConfig(item.config)}</p><small>Actualizado {date(item.updatedAt)}</small>
        <div className={styles.actions}>
          <button type="button" disabled={!state.ready} onClick={event => load(item.config, { id: item.id, version: item.version }, event.currentTarget)}>Cargar {item.name}</button>
          <button type="button" disabled={disabled} onClick={async event => { const opener = event.currentTarget; const name = window.prompt("Nuevo nombre del circuito", item.name); if (name !== null) await client.mutate({ action: "rename", id: item.id, version: item.version, name }); opener.focus(); }}>Renombrar {item.name}</button>
          <button type="button" ref={node => { if (node) buttons.current.set(item.id, node); else buttons.current.delete(item.id); }} disabled={disabled} onClick={() => void remove(item)}>Eliminar {item.name}</button>
        </div>
      </li>)}</ul>
    </details>
    <details><summary>Recientes ({state.recent.length})</summary>
      {!state.recent.length && <p className={styles.muted}>Los circuitos que inicies aparecerán acá.</p>}
      <ul className={styles.timerLibraryList}>{state.recent.map((item, index) => <li key={item.id}><p>{summarizeBlockTimerConfig(item.config)}</p><button type="button" disabled={!state.ready} onClick={event => load(item.config, null, event.currentTarget)}>Cargar reciente {index + 1}</button></li>)}</ul>
    </details>
    <div className={styles.actions}>
      <button ref={save} type="button" disabled={disabled || !valid || state.saved.length >= 100} onClick={() => void create()}>Guardar como nuevo</button>
      {state.sourceSaved && <button ref={update} type="button" disabled={disabled || !valid} onClick={async () => { await client.mutate({ action: "update", id: state.sourceSaved!.id, version: state.sourceSaved!.version, config: state.config }); update.current?.focus(); }}>Actualizar guardado</button>}
    </div>
    {state.saved.length >= 100 && <p className={styles.notice}>Llegaste a 100 guardados. Eliminá uno para guardar otro.</p>}
  </section>;
}
