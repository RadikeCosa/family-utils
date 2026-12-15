"use client";
import { useId, useLayoutEffect, useRef, useState } from "react";
import type { BlockDefinition } from "@/lib/training/block-timer";
import { validateBlockTimer } from "@/lib/training/block-timer";
import type { TimerClient } from "@/lib/training/timer-client";
import { draftFromEditor, normalizeTimerName } from "@/lib/training/timer-config";
import { readTimerDuration, timerDurationFields, timerSequenceTotalSeconds, type TimerDurationFields } from "@/lib/training/timer-sequence";
import { formatActivityDuration } from "@/lib/training/timing";
import { useTimerConfiguration } from "./useTimerConfiguration";
import styles from "./training.module.css";

function StepEditor({ block, index, count, onChange, onMove, onRemove, onDone }: { block: BlockDefinition; index: number; count: number; onChange: (block: BlockDefinition) => void; onMove: (offset: number) => void; onRemove: () => void; onDone: () => void }) {
  const [fields, setFields] = useState(() => timerDurationFields(block.durationSeconds || null));
  const id = useId(), nameRef = useRef<HTMLInputElement>(null);
  const duration = readTimerDuration(fields);
  const nameError = !block.name.trim() ? "Escribí un nombre para este paso." : block.name.length > 80 ? "El nombre admite hasta 80 caracteres." : null;
  useLayoutEffect(() => { nameRef.current?.focus(); }, []);
  function changeDuration(key: keyof TimerDurationFields, value: string) {
    const next = { ...fields, [key]: value }; setFields(next);
    onChange({ ...block, durationSeconds: readTimerDuration(next).durationSeconds ?? 0 });
  }
  return <section className={styles.sequenceStepEditor} aria-label={`Editar paso ${index + 1}`} onKeyDown={event => {
    if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    if (!duration.error && !nameError) onDone();
    else nameRef.current?.closest("section")?.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus();
  }}>
    <h3>{index + 1}. {block.kind === "rest" ? "Descanso" : "Ejercicio"}</h3>
    <label>Nombre<input ref={nameRef} maxLength={80} value={block.name} aria-invalid={!!nameError} aria-describedby={nameError ? `${id}-name-error` : undefined} onChange={event => onChange({ ...block, name: event.target.value })} /></label>
    {nameError && <p id={`${id}-name-error`} className={styles.sequenceError}>{nameError}</p>}
    <div className={styles.sequenceDuration}>
      <label>Minutos<input type="number" inputMode="numeric" min={0} max={60} step={1} value={fields.minutes} aria-invalid={!!duration.error} aria-describedby={duration.error ? `${id}-duration-error` : undefined} onChange={event => changeDuration("minutes", event.target.value)} /></label>
      <label>Segundos<input type="number" inputMode="numeric" min={0} max={59} step={1} value={fields.seconds} aria-invalid={!!duration.error} aria-describedby={duration.error ? `${id}-duration-error` : undefined} onChange={event => changeDuration("seconds", event.target.value)} /></label>
    </div>
    {duration.error && <p id={`${id}-duration-error`} className={styles.sequenceError}>{duration.error}</p>}
    <div className={styles.actions}>
      <button type="button" aria-label={`Subir paso ${index + 1}`} disabled={index === 0} onClick={() => onMove(-1)}>Subir</button>
      <button type="button" aria-label={`Bajar paso ${index + 1}`} disabled={index === count - 1} onClick={() => onMove(1)}>Bajar</button>
      <button type="button" className={styles.sequenceDanger} onClick={onRemove}>Eliminar</button>
    </div>
    <button type="button" className={styles.primary} onClick={() => { if (!duration.error && !nameError) onDone(); else nameRef.current?.closest("section")?.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus(); }}>Listo</button>
  </section>;
}

export default function TimerSequenceEditor({ client, onStart, onLibrary, onSave, onRoutine }: { client: TimerClient; onStart: () => void; onLibrary: () => void; onSave: () => void; onRoutine?: () => void }) {
  const { state, config, setConfig, sound, setSound } = useTimerConfiguration(client);
  const [openRow, setOpenRow] = useState<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null), rowButtons = useRef(new Map<number, HTMLButtonElement>());
  const pendingFocus = useRef<number | null>(null);
  useLayoutEffect(() => {
    const index = pendingFocus.current;
    if (index === null) return;
    pendingFocus.current = null;
    (rowButtons.current.get(index) ?? heading.current)?.focus();
  }, [openRow]);
  const errors = validateBlockTimer(config), total = timerSequenceTotalSeconds(draftFromEditor(config));
  const disabledSave = !state.writable || state.busy || !!state.conflict || errors.length > 0;
  const globalErrors = errors.filter(error => !error.field.startsWith("block-") && error.field !== "rounds" && error.field !== "changeSeconds");
  const roundsError = errors.find(error => error.field === "rounds"), changeError = errors.find(error => error.field === "changeSeconds");
  const source = state.saved.find(item => item.id === state.sourceSaved?.id);
  function closeRow(index: number) { pendingFocus.current = index; setOpenRow(null); }
  function add(kind: "work" | "rest") {
    const index = config.blocks.length;
    setConfig(value => ({ ...value, blocks: [...value.blocks, { name: kind === "work" ? "Ejercicio" : "Descanso", kind, durationSeconds: 60 }] }));
    setOpenRow(index);
  }
  return <form className={styles.sequenceForm} aria-label="Configurar temporizador" onSubmit={event => { event.preventDefault(); if (!errors.length) onStart(); }}>
    <header className={styles.sequenceHeader}>
      <h2 ref={heading} tabIndex={-1}>Temporizador</h2>
      <div className={styles.actions}>
        {onRoutine && <button type="button" onClick={onRoutine}>Rutina de fuerza · 80 min</button>}
        <button type="button" disabled={state.busy || !!state.conflict} onClick={() => { if (client.newSequence()) { setOpenRow(null); heading.current?.focus(); } }}>Nuevo</button>
        <button type="button" onClick={onLibrary}>Mis temporizadores</button>
      </div>
      {source && <p className={styles.sequenceMuted}>Basado en «{source.name}»</p>}
    </header>
    <div className={styles.sequenceList}>
      {config.blocks.map((block, index) => openRow === index ? <StepEditor key={`${state.loadRevision}-${index}`} block={block} index={index} count={config.blocks.length}
        onChange={next => setConfig(value => ({ ...value, blocks: value.blocks.map((item, i) => i === index ? next : item) }))}
        onDone={() => closeRow(index)}
        onMove={offset => { setConfig(value => { const blocks = [...value.blocks]; [blocks[index], blocks[index + offset]] = [blocks[index + offset], blocks[index]]; return { ...value, blocks }; }); setOpenRow(index + offset); }}
        onRemove={() => { pendingFocus.current = Math.min(index, config.blocks.length - 2); setConfig(value => ({ ...value, blocks: value.blocks.filter((_, i) => i !== index) })); setOpenRow(null); }}
      /> : <button type="button" key={`${state.loadRevision}-${index}`} ref={node => { if (node) rowButtons.current.set(index, node); else rowButtons.current.delete(index); }} className={styles.sequenceStep} aria-label={`Editar paso ${index + 1}: ${block.name || "Sin nombre"}`} onClick={() => setOpenRow(index)}>
        <span className={styles.sequenceNumber}>{index + 1}</span><span>{block.name || "Sin nombre"}{normalizeTimerName(block.name).toLowerCase() !== (block.kind === "rest" ? "descanso" : "ejercicio") && <small>{block.kind === "rest" ? "Descanso" : "Ejercicio"}</small>}</span>
        <span className={styles.sequenceClock}>{block.durationSeconds > 0 ? `${String(Math.floor(block.durationSeconds / 60)).padStart(2, "0")}:${String(block.durationSeconds % 60).padStart(2, "0")}` : "Pendiente"}</span><span aria-hidden="true">›</span>
      </button>)}
    </div>
    <div className={styles.sequenceAdd}><button type="button" disabled={config.blocks.length >= 50} onClick={() => add("work")}>Agregar ejercicio</button><button type="button" disabled={config.blocks.length >= 50} onClick={() => add("rest")}>Agregar descanso</button></div>
    {globalErrors.map(error => <p key={error.message} className={styles.sequenceError}>{error.field === "blocks" ? config.blocks.length ? "Agregá al menos un ejercicio para iniciar." : "Agregá un ejercicio para empezar." : error.message}</p>)}
    <label className={styles.sequenceRepeat}>Repetir secuencia<span><input aria-label="Repeticiones" type="number" inputMode="numeric" min={1} max={100} step={1} value={Number.isInteger(config.rounds) && config.rounds > 0 ? config.rounds : ""} aria-invalid={!!roundsError} aria-describedby={roundsError ? "sequence-rounds-error" : undefined} onChange={event => setConfig(value => ({ ...value, rounds: event.target.value === "" ? 0 : Number(event.target.value) }))} />{config.rounds === 1 ? "vez" : "veces"}</span></label>
    {roundsError && <p id="sequence-rounds-error" className={styles.sequenceError}>Ingresá entre 1 y 100 repeticiones. El total no puede superar cuatro horas.</p>}
    <details className={styles.sequenceSettings}>
      <summary>Más ajustes</summary>
      <label>Tiempo entre pasos (segundos)<input type="number" inputMode="numeric" min={0} max={60} step={1} value={config.changeSeconds >= 0 ? config.changeSeconds : ""} aria-invalid={!!changeError} aria-describedby={`sequence-change-help${changeError ? " sequence-change-error" : ""}`} onChange={event => setConfig(value => ({ ...value, changeSeconds: event.target.value === "" ? -1 : Number(event.target.value) }))} /></label>
      <p id="sequence-change-help" className={styles.sequenceMuted}>Se agrega entre ejercicios y descansos, también al repetir la secuencia.</p>
      {changeError && <p id="sequence-change-error" className={styles.sequenceError}>Ingresá entre 0 y 60 segundos.</p>}
      {config.blocks.at(-1)?.kind === "rest" && <label className={styles.sequenceCheck}><input type="checkbox" checked={config.omitFinalRest} onChange={event => setConfig(value => ({ ...value, omitFinalRest: event.target.checked }))} />Omitir descanso final</label>}
      <label className={styles.sequenceCheck}><input type="checkbox" checked={sound} onChange={event => setSound(event.target.checked)} />Avisos sonoros</label>
    </details>
    <p className={styles.sequenceMuted}>{config.changeSeconds < 0 ? "Tiempo entre pasos pendiente" : config.changeSeconds ? `${config.changeSeconds} s entre pasos` : "Sin transición"}{config.blocks.at(-1)?.kind === "rest" ? config.omitFinalRest ? " · Sin descanso final" : " · Descanso final incluido" : ""}</p>
    <div className={styles.actions}>
      {state.sourceSaved && <button type="button" disabled={disabledSave} onClick={() => void client.mutate({ action: "update", id: state.sourceSaved!.id, version: state.sourceSaved!.version, config })}>Actualizar</button>}
      <button type="button" disabled={disabledSave || state.saved.length >= 100} onClick={onSave}>{state.sourceSaved ? "Guardar una copia" : "Guardar temporizador"}</button>
    </div>
    <footer className={styles.sequenceDock}><p><span>Duración total</span><strong>{total === null ? "Completá o revisá los tiempos" : formatActivityDuration(total)}</strong></p><button type="submit" className={styles.primary} disabled={errors.length > 0}>Iniciar</button></footer>
  </form>;
}
