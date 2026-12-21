"use client";
import { useRef, useState } from "react";
import type { TimerSnapshot } from "@/lib/training/simple-timer";
import type { TimerAdjustment, adjustmentOptions } from "@/lib/training/timer-adjustments";
import styles from "./simple-timer.module.css";

type Pending = { action: TimerAdjustment; title: string };
export default function TimerAdjustments({ snapshot, adjust, getOptions, announce }: {
  snapshot: TimerSnapshot;
  announce: (message: string) => void;
  adjust: (action: TimerAdjustment) => string | null;
  getOptions: () => ReturnType<typeof adjustmentOptions>;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const options = open ? getOptions() : null;
  const rest = snapshot.current?.step.kind === "rest";
  function apply(action: TimerAdjustment, success: string) {
    announce(adjust(action) ?? success);
  }
  function ask(action: TimerAdjustment, title: string, element: HTMLElement) {
    trigger.current = element;
    setPending({ action, title });
    dialog.current?.showModal();
  }
  function close() {
    dialog.current?.close(); setPending(null); trigger.current?.focus();
  }
  return <div className={styles.adjustments}>
    {rest && <div className={styles.controls} aria-label="Ampliar descanso">
      <button type="button" onClick={() => apply({ type: "extendRest", addedMs: 15000 }, "Descanso ampliado 15 segundos.")}>+15 s descanso</button>
      <button type="button" onClick={() => apply({ type: "extendRest", addedMs: 30000 }, "Descanso ampliado 30 segundos.")}>+30 s descanso</button>
    </div>}
    <button type="button" aria-expanded={open} aria-controls="timer-adjustments-panel"
      onClick={() => setOpen(value => !value)}>Ajustes</button>
    <div id="timer-adjustments-panel" hidden={!open} className={styles.adjustmentPanel}>
      {options && <>
        <div className={styles.adjustmentButtons}>
          <button type="button" disabled={!options.canBack} onClick={() => apply({ type: "back" }, "Paso anterior reiniciado.")}>Volver un paso</button>
          <button type="button" onClick={() => apply({ type: "skip" }, "Paso omitido.")}>Omitir paso</button>
          {rest && <button type="button" onClick={() => apply({ type: "extendRest", addedMs: 30000 }, "Descanso ampliado 30 segundos.")}>Ampliar descanso 30 s</button>}
          <button type="button" disabled={!options.canFinishRound} onClick={event => ask({ type: "finishRound" }, "Terminar la vuelta y pasar al cierre", event.currentTarget)}>Terminar vuelta y pasar al cierre</button>
          <button type="button" disabled={!options.canFinishRound} onClick={event => ask({ type: "closureNow" }, "Pasar al cierre ahora", event.currentTarget)}>Pasar al cierre ahora</button>
          <button type="button" disabled={!options.hasClosure} onClick={event => ask({ type: "skipClosure" }, "Omitir el cierre", event.currentTarget)}>Omitir cierre</button>
          <button type="button" onClick={event => ask({ type: "finish" }, "Finalizar inmediatamente", event.currentTarget)}>Finalizar inmediatamente</button>
        </div>
        {!!options.alternatives.length && <fieldset className={styles.adjustmentPanel}>
          <legend>Cambiar ejercicio de esta vuelta</legend>
          {options.alternatives.map((item, i) => <button key={item.id + i} type="button"
            onClick={() => apply({ type: "replace", alternativeId: item.id }, "Ejercicio reemplazado.")}>{item.name}</button>)}
        </fieldset>}
      </>}
    </div>
    <dialog ref={dialog} aria-labelledby="timer-adjustment-title" onCancel={event => { event.preventDefault(); close(); }}>
      <h3 id="timer-adjustment-title">{pending?.title}</h3>
      <p>Los pasos omitidos quedarán registrados como omitidos. ¿Continuar?</p>
      <div className={styles.controls}>
        <button type="button" autoFocus onClick={close}>Cancelar</button>
        <button type="button" onClick={() => {
          if (pending) apply(pending.action, pending.title + " aplicado.");
          close();
        }}>Confirmar</button>
      </div>
    </dialog>
  </div>;
}
