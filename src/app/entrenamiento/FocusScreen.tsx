"use client";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import styles from "./focus-screen.module.css";
import type { RoutineTone } from "@/lib/training/routine-presentation";

const subscribe = () => () => {};
const fullscreenAvailable = () => document.fullscreenEnabled;
const unavailable = () => false;

export type FocusStage = "work" | "rest" | "preparation" | "paused";
export default function FocusScreen({ stage, context, progress, elapsed, remaining, totalDuration, movement, side, time, instruction, next, following, nextInstruction, hideNext, controls, script, tone, stageLabel, details, effort, intervalProgress, urgent, currentStep }: {
  stage: FocusStage; context: string; progress?: number; elapsed?: string; remaining?: string; totalDuration?: string;
  movement: string; side?: string; time: string; instruction?: string;
  next?: string; following?: string; nextInstruction?: string; hideNext?: boolean; controls: ReactNode; script?: ReactNode;
  tone?: RoutineTone; stageLabel?: string; details?: string; effort?: string; intervalProgress?: number; urgent?: boolean; currentStep?: number;
}) {
  const root = useRef<HTMLElement>(null);
  const scriptPanel = useRef<HTMLDivElement>(null);
  const available = useSyncExternalStore(subscribe, fullscreenAvailable, unavailable);
  const [showScript, setShowScript] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  useEffect(() => {
    const panel = scriptPanel.current;
    const current = panel?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!panel || !current) return;
    const panelBounds = panel.getBoundingClientRect();
    const itemBounds = current.getBoundingClientRect();
    if (itemBounds.top < panelBounds.top) panel.scrollTop -= panelBounds.top - itemBounds.top;
    else if (itemBounds.bottom > panelBounds.bottom) panel.scrollTop += itemBounds.bottom - panelBounds.bottom;
  }, [showScript, currentStep]);
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement === root.current) await document.exitFullscreen();
      else await root.current?.requestFullscreen?.();
    } catch { /* Fullscreen can be unavailable in installed browsers. */ }
  }
  return <section ref={root} className={styles.screen} data-stage={stage} data-tone={stage === "paused" ? undefined : tone} data-urgent={urgent || undefined} data-timer-focus="true">
    <header className={styles.header}>
      <span>{context}</span>
      <div className={styles.headerActions}>
      {script && <button type="button" className={styles.scriptToggle} aria-expanded={showScript} onClick={() => setShowScript(v => !v)}>{showScript ? "Ocultar libreto" : "Ver libreto"}</button>}
      {available && <button type="button" onClick={() => void toggleFullscreen()} aria-label={fullscreen ? "Salir de pantalla completa" : "Pantalla completa"}>{fullscreen ? "Salir de pantalla completa" : "Pantalla completa"}</button>}
      </div>
    </header>
    {progress !== undefined && <progress className={styles.progress} value={progress} max={1} aria-label="Progreso de sesión" />}
    <div className={styles.content} data-script-hidden={!showScript ? "true" : undefined}>
      <div className={styles.main}>
        <div className={styles.current}>
          <p className={styles.stage}>{stage === "paused" ? "En pausa" : stageLabel ?? ({ work: "Trabajo", rest: "Descanso", preparation: "Preparación", paused: "En pausa" })[stage]}</p>
          <h2>{movement}</h2>
          {side && <p className={styles.side}>{side}</p>}
          <strong className={styles.clock} role="timer" aria-live="off" aria-label="Tiempo restante">{time}</strong>
          {intervalProgress !== undefined && <progress className={styles.intervalProgress} value={intervalProgress} max={1} aria-label="Progreso del intervalo" />}
          {(details || effort) && <p className={styles.details}>{[details, effort].filter(Boolean).join(" · ")}</p>}
          {instruction && <p className={styles.instruction}>{instruction}</p>}
        </div>
        {!hideNext && <div className={styles.upNext}>
          <span> Sigue </span>
          <strong>{next ?? "Fin de la sesión"}</strong>
          {nextInstruction && <p>{nextInstruction}</p>}
          {following && <p>Luego · {following}</p>}
        </div>}
        <footer className={styles.controls}>
          {remaining && <div className={styles.sessionMeta}><span>Tiempo restante de sesión</span><strong>{remaining}</strong></div>}
          <div className={styles.controlActions}>{controls}</div>
        </footer>
      </div>
      {script && showScript && <div ref={scriptPanel} className={styles.script}>{(elapsed || totalDuration) && <p className={styles.scriptSummary}>Sesión · {elapsed} / {totalDuration}</p>}{script}</div>}
    </div>
  </section>;
}
