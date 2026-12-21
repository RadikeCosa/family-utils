"use client";
import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_TIMER_CONFIG, validateTimerConfig, type TimerConfig,
} from "@/lib/training/simple-timer";
import { routineClock } from "@/lib/training/timer-preview";
import { focusClock } from "@/lib/training/focus-presentation";
import TimerLibrary from "./TimerLibrary";
import { thursdayRoutine, strengthARoutine, bikeOnlyRoutine, shortRoutine } from "@/lib/training/timer-reference";
import { routinePreview } from "@/lib/training/timer-preview";
import TimerDiaryReview from "./TimerDiaryReview";
import { useTimerStorage } from "./useTimerStorage";
import type { RoutineVersion } from "@/lib/training/timer-storage-contract";
import type { RoutineSource } from "@/lib/training/timer-node-client";
import TimerAdjustments from "./TimerAdjustments";
import StationEditor from "./StationEditor";
import RoutineEditor from "./RoutineEditor";
import QuickRoutineEditor from "./QuickRoutineEditor";
import { useSimpleTimer } from "./useSimpleTimer";
import styles from "./simple-timer.module.css";

const labels = { preparation: "PREPARACIÓN", work: "TRABAJO", rest: "DESCANSO", transition: "TRANSICIÓN" } as const;
type DurationFields = { minutes: string; seconds: string };
type Fields = { work: DurationFields; rest: DurationFields; preparation: string; rounds: string };
const initial: Fields = {
  work: { minutes: "01", seconds: "00" }, rest: { minutes: "00", seconds: "30" },
  preparation: String(DEFAULT_TIMER_CONFIG.preparationSeconds), rounds: String(DEFAULT_TIMER_CONFIG.rounds),
};
function integer(value: string): number {
  return /^\d+$/.test(value) ? Number(value) : NaN;
}
function configFrom(fields: Fields): TimerConfig {
  const duration = (value: DurationFields) => {
    const minutes = integer(value.minutes), seconds = integer(value.seconds);
    return seconds <= 59 ? minutes * 60 + seconds : NaN;
  };
  return { workSeconds: duration(fields.work), restSeconds: duration(fields.rest),
    preparationSeconds: integer(fields.preparation), rounds: integer(fields.rounds) };
}

function DurationInput({ label, value, onChange, error }: {
  label: string; value: DurationFields; onChange: (value: DurationFields) => void; error?: string;
}) {
  const id = label === "Trabajo" ? "timer-work" : "timer-rest";
  return <fieldset className={styles.duration}>
    <legend>{label}</legend>
    <div className={styles.durationFields}>
      <label>Minutos<input type="number" inputMode="numeric" min="0" max="60" step="1"
        value={value.minutes} onChange={event => onChange({ ...value, minutes: event.target.value })}
        aria-invalid={!!error} aria-describedby={error ? id : undefined} /></label>
      <label>Segundos<input type="number" inputMode="numeric" min="0" max="59" step="1"
        value={value.seconds} onChange={event => onChange({ ...value, seconds: event.target.value })}
        aria-invalid={!!error} aria-describedby={error ? id : undefined} /></label>
    </div>
    {error && <p id={id} className={styles.error}>{error}</p>}
  </fieldset>;
}

export default function SimpleTimer({ visible, onActiveChange, storageScope, storageEnabled, storageWritable, diaryEnabled }: {
  visible: boolean; onActiveChange: (active: boolean) => void;
  storageScope: string; storageEnabled: boolean; storageWritable: boolean; diaryEnabled: boolean;
}) {
  const [fields, setFields] = useState(initial);
  const [mode, setMode] = useState<"home" | "simple" | "station" | "routine" | "library">("home");
  const [routineVisited, setRoutineVisited] = useState(false);
  const [advancedRoot, setAdvancedRoot] = useState<import("@/lib/training/simple-timer").TimerGroup | null>(null);
  const [adjustmentMessage, setAdjustmentMessage] = useState("");
  const { snapshot, start, startNodes, confirm, pause, resume, reset, muted, toggleMute, testSound, audioUnavailable,
    voice, vibration, cueSupport, toggleVoice, toggleVibration, adjust, getAdjustmentOptions, getRun, restoreRun, changeVersion } = useSimpleTimer(visible);
  const storage = useTimerStorage(storageScope, storageEnabled, storageWritable, snapshot.status, getRun, restoreRun, pause, changeVersion);
  const beginStorage = storage.begin;
  const [loaded, setLoaded] = useState<RoutineVersion | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  const [source, setSource] = useState<RoutineSource>(null);
  const [storageMessage, setStorageMessage] = useState("");
  const canStart = useCallback(() => {
    if (storageEnabled && (!storage.ready || storage.blocked)) {
      setStorageMessage("Resolvé la sesión recuperable antes de iniciar otra.");
      return false;
    }
    return true;
  }, [storageEnabled, storage.ready, storage.blocked]);
  const startRoutine = useCallback((root: import("@/lib/training/simple-timer").TimerGroup) => {
    if (!canStart()) return;
    startNodes([root]); void beginStorage(source);
  }, [startNodes, canStart, beginStorage, source]);
  const startSimple = (config: TimerConfig) => {
    if (!canStart()) return;
    start(config); void storage.begin(null);
  };
  const startStation = (root: import("@/lib/training/simple-timer").TimerGroup) => {
    if (!canStart()) return;
    startNodes([root]); void storage.begin(null);
  };
  async function openSaved(id: string, version: number, action: "start" | "edit") {
    if (!storage.client) return;
    try {
      const value = await storage.client.version(id, version);
      const root = value.nodes[0];
      if (value.nodes.length !== 1 || root.type !== "group" || root.role !== "routine") {
        setStorageMessage("Esta versión no tiene una rutina editable."); return;
      }
      if (action === "start") {
        if (!canStart()) return;
        setSource({ id, version });
        startNodes(value.nodes);
        void beginStorage({ id, version });
      } else {
        loadRoutine(value);
      }
    } catch { setStorageMessage("No se pudo abrir la rutina."); }
  }
  function loadRoutine(value: RoutineVersion) {
    if (routineVisited && !window.confirm("¿Reemplazar el borrador del editor por esta versión?")) return;
    const root = value.nodes[0];
    if (value.nodes.length !== 1 || root.type !== "group" || root.role !== "routine") {
      setStorageMessage("Esta versión no tiene una rutina editable."); return;
    }
    setAdvancedRoot(null); setLoaded(value); setSource({ id: value.id, version: value.version }); setEditorKey(n => n + 1);
    setMode("routine"); setRoutineVisited(true); setStorageMessage("");
  }
  async function saveRoutine(root: import("@/lib/training/simple-timer").TimerGroup, copy: boolean) {
    const result = await storage.saveRoutine(copy || !source ? "create" : "revise",
      copy || !source ? { name: root.name, nodes: [root] } : { ...source, name: root.name, nodes: [root] });
    if (result) setSource({ id: result.id, version: result.version });
  }
  const config = configFrom(fields), errors = validateTimerConfig(config);
  const active = snapshot.status === "running" || snapshot.status === "paused";
  useEffect(() => { onActiveChange(active); }, [active, onActiveChange]);
  const phase = snapshot.current?.step.kind;
  const phaseLabel = snapshot.status === "finished" ? "FIN" : phase ? labels[phase] : "";
  const totalSeconds = config.preparationSeconds + config.workSeconds * config.rounds + config.restSeconds * (config.rounds - 1);
  const fieldError = (key: keyof TimerConfig) => errors[key] ? "Revisá el tiempo o valor ingresado." : undefined;
  return <section hidden={!visible} className={styles.root} aria-labelledby="simple-timer-title">
    <h2 id="simple-timer-title">Temporizador</h2>
    {snapshot.status === "idle" && mode !== "home" && <button type="button" onClick={() => setMode("home")}>← Inicio del temporizador</button>}
    {snapshot.status === "idle" && mode === "home" && <div className={styles.homeChoices}>
      <button type="button" onClick={() => setMode("library")}>Mis rutinas</button>
      <button type="button" onClick={() => { setRoutineVisited(true); setLoaded(null); setAdvancedRoot(null); setSource(null); setMode("routine"); }}>Crear rutina</button>
      <button type="button" onClick={() => setMode("simple")}>Temporizador rápido</button>
      <section aria-label="Rutinas de ejemplo"><h3>Rutinas de ejemplo</h3>
        {[[ "Jueves", thursdayRoutine ], ["Fuerza A", strengthARoutine], ["Bici sola", bikeOnlyRoutine], ["Sesión corta", shortRoutine]].map(([name, factory]) => {
          const make = factory as typeof thursdayRoutine;
          const root = make();
          return <div className={styles.homeRow} key={String(name)}>
            <span>{String(name)} · {routineClock(routinePreview(root).totalMs)}</span>
            <button type="button" onClick={() => { if (canStart()) { startNodes([root]); void beginStorage(null); } }}>Iniciar {String(name)}</button>
          </div>;
        })}
      </section>
      <details><summary>Más opciones</summary>
        <button type="button" onClick={() => setMode("station")}>Crear estación</button>
      </details>
    </div>}
    {storageEnabled && <>
      {storage.notice && <p role="status" className={styles.help}>{storage.notice}</p>}
      {active && storage.savedAt && <p className={styles.help}>Último checkpoint {new Date(storage.savedAt).toLocaleTimeString("es-AR")}.</p>}
      {storageMessage && <p role="alert" className={styles.error}>{storageMessage}</p>}
      {storage.pending && <section className={styles.duration} aria-labelledby="timer-recovery-title">
        <h3 id="timer-recovery-title">Sesión recuperable</h3>
        <p>Último progreso guardado. Si hubo una interrupción, revisá lo realizado antes de continuar.</p>
        <div className={styles.controls}>
          <button type="button" disabled={storage.busy || !storageWritable} onClick={async () => {
            if (active && !window.confirm("¿Reemplazar la sesión actual por el checkpoint?")) return;
            await storage.recover();
          }}>Recuperar en pausa</button>
          <button type="button" disabled={storage.busy || !storageWritable} onClick={() => {
            if (window.confirm("¿Descartar el checkpoint guardado?")) void storage.discard(storage.pending!);
          }}>Descartar checkpoint</button>
          <button type="button" onClick={() => void storage.refresh()}>Actualizar estado</button>
        </div>
      </section>}
      {snapshot.status === "idle" && mode === "library" && <section className={styles.duration}>
        <h3>Mis rutinas</h3>
        {!storageEnabled && <p>La biblioteca no está disponible.</p>}
        {storageEnabled && !storage.ready && <p role="status">Cargando rutinas…</p>}
        {storageEnabled && storage.ready && !storage.routines.length && <p>No hay rutinas disponibles.</p>}
        {storage.routines.map(item => <div className={styles.homeRow} key={item.id}>
          <span>{item.name}</span>
          <button type="button" onClick={() => void openSaved(item.id, item.version, "start")}>Iniciar {item.name}</button>
          <button type="button" onClick={() => void openSaved(item.id, item.version, "edit")}>Editar {item.name}</button>
        </div>)}
        {storageEnabled && <details><summary>Administrar biblioteca</summary><TimerLibrary storage={storage} onLoad={loadRoutine} /></details>}
      </section>}
    </>}
    {mode === "routine" && !loaded && !advancedRoot &&
      <div hidden={snapshot.status !== "idle"}><QuickRoutineEditor busy={storage.busy} onStart={startRoutine}
        onSave={storageEnabled && storageWritable ? root => void saveRoutine(root, true) : undefined}
        onAdvanced={setAdvancedRoot} /></div>}
    {routineVisited && (loaded || advancedRoot) && <div hidden={snapshot.status !== "idle" || mode !== "routine"}>
      <RoutineEditor key={editorKey} onStart={startRoutine} initialRoot={advancedRoot ?? (loaded?.nodes[0].type === "group" ? loaded.nodes[0] : undefined)}
        onSave={storageEnabled && storageWritable ? (root, copy) => void saveRoutine(root, copy) : undefined}
        canRevise={!!source} storageBusy={storage.busy} onTemplateChange={() => setSource(null)} />
    </div>}
    {snapshot.status === "idle" && mode === "routine" ? null :
    snapshot.status === "idle" && (mode === "home" || mode === "library") ? null :
    snapshot.status === "idle" && mode === "station" ? <StationEditor onStart={startStation} /> :
    snapshot.status === "idle" && mode === "simple" ? <form onSubmit={event => {
      event.preventDefault();
      if (!Object.keys(errors).length) startSimple(config);
    }} noValidate>
      <div className={styles.fields}>
        <DurationInput label="Trabajo" value={fields.work} onChange={work => setFields(current => ({ ...current, work }))} error={fieldError("workSeconds")} />
        <DurationInput label="Descanso" value={fields.rest} onChange={rest => setFields(current => ({ ...current, rest }))} error={fieldError("restSeconds")} />
        <label>Rondas<input type="number" inputMode="numeric" min="1" max="100" step="1" value={fields.rounds}
          onChange={event => setFields(current => ({ ...current, rounds: event.target.value }))}
          aria-invalid={!!errors.rounds} aria-describedby={errors.rounds ? "timer-round-error" : undefined} /></label>
        {errors.rounds && <p id="timer-round-error" className={styles.error}>{errors.rounds}</p>}
        <label>Preparación (segundos)<input type="number" inputMode="numeric" min="0" max="60" step="1" value={fields.preparation}
          onChange={event => setFields(current => ({ ...current, preparation: event.target.value }))}
          aria-invalid={!!errors.preparationSeconds} aria-describedby={errors.preparationSeconds ? "timer-prep-error" : undefined} /></label>
        {errors.preparationSeconds && <p id="timer-prep-error" className={styles.error}>{errors.preparationSeconds}</p>}
      </div>
      {errors.total && <p role="alert" className={styles.error}>{errors.total}</p>}
      {!Object.keys(errors).length && <p>Duración total {focusClock(totalSeconds * 1000)}</p>}
      <p className={styles.help}>Los avisos dependen del volumen y del modo silencio. En iPhone, comprobá que el modo silencio esté desactivado.</p>
      <button type="submit" className={styles.primary} disabled={!!Object.keys(errors).length}>Iniciar</button>
    </form> : <div className={styles.runner + " " + (phase ? styles[phase] : styles.finished) + (phase === "work" && snapshot.current?.step.intensity ? " " + styles[snapshot.current.step.intensity] : "")}>
      <div role="status" aria-live="polite" aria-atomic="true" className={styles.phase}>
        {phaseLabel}{snapshot.status === "paused" && " · En pausa"}
      </div>
      <div className={styles.clock} role="timer" aria-label="Tiempo restante" aria-live="off">{focusClock(snapshot.remainingMs)}</div>
      {snapshot.routine ? <>
        {(() => {
          const circuit = snapshot.current?.groups?.find(group => group.role === "circuit");
          const station = snapshot.current?.groups?.find(group => group.role === "station");
          return <>
            {circuit && <p>Circuito {circuit.siblingIndex}/{circuit.siblingCount} · {circuit.name} · Vuelta {circuit.round}/{circuit.rounds}</p>}
            {station && <p>Estación {station.siblingIndex}/{station.siblingCount} · {station.name}</p>}
          </>;
        })()}
        <p>Restante total: {routineClock(snapshot.totalMs - snapshot.elapsedMs)}</p>
      </> : <p>Ronda {Math.max(1, snapshot.round)} / {snapshot.rounds}</p>}
      {snapshot.current && (() => {
        const step = snapshot.current.step, details = step.details;
        const sides = { left: "Izquierdo", right: "Derecho", alternating: "Alternado", bilateral: "Bilateral", each: "Por lados" };
        const intensities = { easy: "Suave", moderate: "Moderado", hard: "Intenso" };
        return <>
          {details?.blockName && <p>{details.blockName}</p>}
          {details?.exerciseName && <h3>{details.exerciseName}</h3>}
          {step.intensity && <p>Intensidad: {intensities[step.intensity]}</p>}
          {details?.side && phase === "work" && <p>Lado: {sides[details.side]}</p>}
          {step.sideChange && <p>Cambiar al lado {sides[step.sideChange.to].toLowerCase()}</p>}
          {details?.instruction && <p>{details.instruction}</p>}
          {details?.material && <p>Material: {details.material}</p>}
          {details?.load && <p>Carga: {details.load}</p>}
          {details?.targetRepetitions && <p>Repeticiones: {details.targetRepetitions.min}–{details.targetRepetitions.max}</p>}
          {details?.effortReserve && <p>RIR: {details.effortReserve.min}–{details.effortReserve.max}</p>}
        </>;
      })()}
      <p>{snapshot.next ? "Después: " + (snapshot.next.step.details?.exerciseName ? snapshot.next.step.details.exerciseName + " · " : "") + labels[snapshot.next.step.kind] +
        ((snapshot.next.iterationPath[0] ?? 0) > snapshot.round && snapshot.round > 0 ? " · Ronda " + snapshot.next.iterationPath[0] : "") : "Sin pasos siguientes"}</p>
      {(phase === "rest" || phase === "transition") && snapshot.nextWork && <>
        <p>Próximo ejercicio: {snapshot.nextWork.step.details?.exerciseName || snapshot.nextWork.step.name}</p>
        {snapshot.nextWork.step.details?.material && <p>Material siguiente: {snapshot.nextWork.step.details.material}</p>}
      </>}
      <div className={styles.controls}>
        {snapshot.status === "running" && snapshot.current?.step.completion === "repetitions" &&
          <button type="button" onClick={confirm}>Terminé las repeticiones</button>}
        {active && <>
          <button type="button" onClick={() => {
            if (snapshot.status === "running") pause();
            else if (storage.canResume()) resume();
            else setStorageMessage("Recuperá el último checkpoint antes de reanudar.");
          }}>{snapshot.status === "running" ? "Pausar" : "Reanudar"}</button>
        </>}
        <button type="button" onClick={async () => {
          if (snapshot.elapsedMs > 0 && !window.confirm("¿Reiniciar y descartar el progreso?")) return;
          if (storageEnabled && snapshot.status === "finished" && !await storage.discard(undefined, getRun())) return;
          reset(); setAdjustmentMessage(""); setStorageMessage("");
          if (storageEnabled && snapshot.status !== "finished") void storage.discard();
        }}>Reiniciar</button>
      </div>
      {active && <TimerAdjustments snapshot={snapshot} adjust={adjust} getOptions={getAdjustmentOptions} announce={setAdjustmentMessage} />}
    </div>}
    {diaryEnabled && snapshot.status === "finished" && storage.finishedId &&
      <TimerDiaryReview key={storage.finishedId} sessionId={storage.finishedId} scope={storageScope} />}
    {diaryEnabled && snapshot.status === "finished" && !storage.finishedId && <p role="status">Esperando guardar la sesión para revisarla.</p>}
    <p role="status" aria-live="polite" className={styles.help}>{adjustmentMessage}</p>
    <details className={styles.audioControls}><summary>Sonido y avisos</summary>
      <button type="button" onClick={testSound}>Probar sonido</button>
      <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? "Activar sonido" : "Silenciar"}</button>
      <button type="button" onClick={toggleVoice} disabled={!cueSupport.voice} aria-pressed={voice}>Voz</button>
      <button type="button" onClick={toggleVibration} disabled={!cueSupport.vibration} aria-pressed={vibration}>Vibración</button>
    </details>
    {(voice || vibration) && <p className={styles.help}>Los avisos dependen del dispositivo y sus permisos.</p>}
    {audioUnavailable && <p className={styles.help} role="status">El sonido no está disponible. El temporizador sigue funcionando.</p>}
  </section>;
}
