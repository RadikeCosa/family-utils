"use client";
import { useEffect, useLayoutEffect, useImperativeHandle, useId, useRef, useState, type CSSProperties, type Ref } from "react";
import { FOCUS_COLORS, STAGE_LABELS, focusAnnouncement, focusClock, focusContext, focusEventKey, type FocusPresentation } from "@/lib/training/focus-presentation";
import styles from "./timer-focus.module.css";

type Action = { label: string; onClick: () => void; disabled?: boolean; destructive?: boolean };
type Props = {
  routineDetails?: { instruction?: string; note?: string | null };
  model: FocusPresentation; unified?: boolean; readOnly?: boolean; focused?: boolean; sound: boolean; capability?: string; controlRef?: Ref<HTMLButtonElement>;
  onPause: () => void; onResume: () => void; onSound: () => void; actions: Action[];
};
export default function TimerFocus({ model, routineDetails, unified = false, readOnly = false, focused = true, sound, capability, controlRef, onPause, onResume, onSound, actions }: Props) {
  const [options, setOptions] = useState(false), [instructions, setInstructions] = useState(false);
  const instructionsTrigger = useRef<HTMLButtonElement>(null), instructionsHeading = useRef<HTMLHeadingElement>(null), scrollArea = useRef<HTMLDivElement>(null);
  const routineMode = !!routineDetails;
  function closeInstructions() { setInstructions(false); if (scrollArea.current) scrollArea.current.scrollTop = 0; instructionsTrigger.current?.focus({ preventScroll: true }); }
  const trigger = useRef<HTMLButtonElement>(null), localControl = useRef<HTMLButtonElement>(null), panelId = useId();
  useEffect(() => { localControl.current?.focus({ preventScroll: true }); }, [model.paused]);
  useLayoutEffect(() => { if (instructions) { instructionsHeading.current?.focus(); instructionsHeading.current?.scrollIntoView({ block: "start" }); } }, [instructions]);
  useLayoutEffect(() => { if (focused && routineMode) { window.scrollTo(0, 0); if (scrollArea.current) scrollArea.current.scrollTop = 0; } }, [focused, routineMode]);
  useImperativeHandle(controlRef, () => localControl.current!, []);
  const keyboardNavigation = useRef(false);
  const previousEvent = useRef<{ key: string; model: FocusPresentation } | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const key = focusEventKey(model);
    if (previousEvent.current?.key === key) return;
    // Populate an already-mounted live region, once per semantic event, including initial entry.
    if (status.current) status.current.textContent = focusAnnouncement(model, previousEvent.current?.model);
    previousEvent.current = { key, model };
  }, [model]);
  const background = FOCUS_COLORS[model.paused ? "paused" : model.stage];
  useLayoutEffect(() => {
    if (!focused) return;
    const root = document.documentElement;
    const previous = root.style.getPropertyValue("--timer-focus-background");
    root.style.setProperty("--timer-focus-background", background);
    return () => { if (previous) root.style.setProperty("--timer-focus-background", previous); else root.style.removeProperty("--timer-focus-background"); };
  }, [background, focused]);
  const tokens = {
    "--focus-background": background, "--focus-ink": FOCUS_COLORS.ink, "--focus-paper": FOCUS_COLORS.paper,
    "--focus-hover": FOCUS_COLORS.hover, "--focus-pressed": FOCUS_COLORS.pressed, "--focus-disabled": FOCUS_COLORS.disabled,
  } as CSSProperties;
  const label = unified && model.stage === "work" ? "Ejercicio" : STAGE_LABELS[model.stage];
  const context = focusContext(model);
  const showContext = !(routineMode && model.stage === "warmup" && context === "Entrada en calor");
  return <section className={styles.focus} style={tokens} data-timer-focus={focused ? model.paused ? "paused" : model.stage : undefined} data-testid="timer-focus" data-routine-focus={routineDetails ? "true" : undefined} data-stage={model.stage} data-paused={model.paused} aria-label="Sesión del temporizador" onPointerDown={() => { keyboardNavigation.current = false; }} onKeyDown={event => {
    if (event.key === "Tab") keyboardNavigation.current = true;
    if (event.key === "Escape" && options) { event.preventDefault(); setOptions(false); trigger.current?.focus({ preventScroll: true }); } else if (event.key === "Escape" && instructions) { event.preventDefault(); closeInstructions(); }
  }}>
    <div ref={scrollArea} className={styles.scroll} tabIndex={model.current.description ? 0 : undefined} role={model.current.description ? "region" : undefined} aria-label={model.current.description ? "Actividad e instrucciones" : undefined}>
      <header className={styles.context}>
        <p className={styles.hiitStage}>{model.paused ? `PAUSADO · ${label.toUpperCase()}` : label.toUpperCase()}</p>
        {showContext && <p>{context}</p>}
      </header>
      <div className={`${styles.content} ${model.stage === "change" ? styles.changing : ""}`}>
        <div className={styles.activity} data-testid="focus-activity">
          {(!unified || model.stage === "change") && <span className={styles.caption}>{model.stage === "change" ? "Preparate para" : "Ahora"}</span>}
          {model.current.group && model.current.group !== model.current.name && <p className={styles.group}>{model.current.group}</p>}
          <h1 className={styles.exercise}>{model.current.name}</h1>
          {routineDetails && model.current.description && <p className={`${styles.description} ${styles.routineDescription}`}>{model.current.description}</p>}
          {!routineDetails && model.current.description && <p className={styles.description}>{model.current.description}</p>}
          {!routineDetails && model.current.instruction && <p className={styles.instruction}>{model.current.instruction}</p>}
          {model.current.side && <p className={styles.side}>{model.current.side.toUpperCase()}</p>}
          {model.stage === "change" ? <div className={styles.changeProgress}><label htmlFor={`${panelId}-change`}>Progreso del cambio</label><progress id={`${panelId}-change`} max={model.phaseDurationMs || 1} value={model.phaseElapsedMs} /></div> : <>{unified && <span className={styles.caption}>{routineDetails ? "Tiempo restante del bloque" : "Tiempo restante"}</span>}<p className={styles.hiitClock} aria-live="off">{unified ? focusClock(model.remainingMs).padStart(5, "0") : focusClock(model.remainingMs)}</p></>}
          {routineDetails?.instruction && <p className={styles.instruction}>{routineDetails.instruction}</p>}
        </div>
        {model.stage !== "change" && <aside className={styles.next} aria-label="Siguiente">
          <span className={styles.caption}>{model.next ? "Siguiente" : "Última etapa"}</span>
          {model.next?.group && model.next.group !== model.next.name && <p>{model.next.group}</p>}
          {model.next && <p className={styles.nextName}>{model.next.name}</p>}
          {model.next?.side && <p className={styles.nextSide}>{model.next.side.toUpperCase()}</p>}
        </aside>}
      </div>
      {routineDetails && <section id={`${panelId}-instructions`} className={styles.routineInstructions} hidden={!instructions} aria-label="Instrucciones de Fuerza">
        <h2 ref={instructionsHeading} tabIndex={-1}>Instrucciones y notas</h2>
        <p>{model.paused ? "La sesión está en pausa." : "El reloj sigue en marcha."}</p>
        <h3>{model.current.name}</h3>
        {model.current.description ? <p>{model.current.description}</p> : <p>Este bloque no tiene instrucciones adicionales.</p>}
        {routineDetails.instruction && <><h3>Etapa actual</h3><p>{routineDetails.instruction}</p></>}
        {routineDetails.note && <><h3>Tu nota privada</h3><p>{routineDetails.note}</p></>}
        <button type="button" onClick={closeInstructions}>Cerrar instrucciones</button>
      </section>}
      {capability && <p className={styles.capability}>{capability}</p>}
      {readOnly && <p className={styles.capability}>Modo de consulta. Tus anotaciones se conservan y se pueden consultar.</p>}
    </div>
    <div className={styles.dock}>
      <label className={styles.progressLabel} htmlFor={`${panelId}-total`}>Progreso total</label>
      <progress id={`${panelId}-total`} aria-label="Progreso total del entrenamiento" max={model.totalMs || 1} value={model.elapsedMs} />
      <div className={styles.controls}>
        <button ref={localControl} type="button" className={styles.mainControl} onClick={model.paused ? onResume : onPause}>{model.paused ? "Reanudar" : "Pausar"}</button>
        <button type="button" aria-pressed={sound} aria-label={sound ? "Silenciar avisos · Sonido activo" : "Activar avisos · Sonido silenciado"} onClick={onSound}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 4 6 8H3v8h3l5 4V4Z" />{sound ? <path d="M15 8c3 2 3 6 0 8m3-11c5 4 5 10 0 14" /> : <path d="m16 9 6 6m0-6-6 6" />}</svg><span>{sound ? "Sonido activo" : "Sonido silenciado"}</span></button>
        {routineDetails && <button ref={instructionsTrigger} type="button" aria-expanded={instructions} aria-controls={`${panelId}-instructions`} onClick={() => {
          if (instructions) closeInstructions(); else { setOptions(false); setInstructions(true); }
        }}>Instrucciones</button>}
        <button ref={trigger} type="button" aria-expanded={options} aria-controls={panelId} onClick={() => setOptions(value => !value)}>Más opciones</button>
      </div>
      <div id={panelId} hidden={!options} className={styles.options} onFocus={event => {
        const target = event.target, panel = event.currentTarget;
        // WebKit can resolve :focus-visible after focus. Scroll only this panel,
        // after layout, and never move an action during a pointer press.
        requestAnimationFrame(() => {
          if (!keyboardNavigation.current && !target.matches(":focus-visible")) return;
          const bounds = target.getBoundingClientRect(), viewport = panel.getBoundingClientRect();
          panel.scrollTop += bounds.top - viewport.top - (panel.clientHeight - bounds.height) / 2;
        });
      }}>
        <p>Opciones de la sesión</p>
        {actions.map((action, index) => <div key={action.label} className={action.destructive && !actions[index - 1]?.destructive ? styles.dangerGroup : undefined}>
          {action.destructive && !actions[index - 1]?.destructive && <p>Cerrar o descartar</p>}
          <button type="button" disabled={action.disabled} onClick={action.onClick}>{action.label}</button>
        </div>)}
      </div>
    </div>
    <p ref={status} className={styles.srOnly} role="status" aria-live="polite" aria-atomic="true" />
  </section>;
}
