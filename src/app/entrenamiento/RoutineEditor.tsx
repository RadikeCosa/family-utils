"use client";
import { memo, useMemo, useState } from "react";
import { compileTimeline, MAX_TIMER_MS, type Side, type TimerGroup, type TimerNode } from "@/lib/training/simple-timer";
import { bikeOnlyRoutine, shortRoutine, strengthARoutine, thursdayRoutine } from "@/lib/training/timer-reference";
import { compareAlternative, editStation, resizeStation, selectCircuitRounds, stationInRound, type EditScope } from "@/lib/training/timer-routine";
import { routineClock, routinePreview } from "@/lib/training/timer-preview";
import { stationNode } from "@/lib/training/timer-station";
import styles from "./simple-timer.module.css";

const templates = { thursday: thursdayRoutine, strength: strengthARoutine, bike: bikeOnlyRoutine, short: shortRoutine };
type Template = keyof typeof templates;
const templateLabels: Record<Template, string> = { thursday: "Jueves", strength: "Fuerza A", bike: "Bici sola", short: "Sesión corta" };
const duration = (node: TimerNode) => compileTimeline([node]).at(-1)!.endMs;
const clock = routineClock;

function updateExercise(group: TimerGroup, name: string, material: string, side: Side | ""): TimerGroup {
  const visit = (node: TimerNode): TimerNode => node.type === "group" ?
    { ...node, children: node.children.map(visit) } :
    node.kind === "work" ? { ...node, name, details: { ...node.details, exerciseName: name,
      material, ...(side ? { side } : {}) } } : node;
  return { ...group, name, children: group.children.map(visit) };
}

function StationForm({ node, onApply }: { node: TimerGroup; onApply: (node: TimerGroup) => void }) {
  const first = compileTimeline([node]).find(item => item.step.kind === "work")?.step;
  const [name, setName] = useState(first?.details?.exerciseName ?? node.name ?? "");
  const [material, setMaterial] = useState(first?.details?.material ?? "");
  const [side, setSide] = useState<Side | "">(first?.details?.side ?? "");
  const [seconds, setSeconds] = useState(String(duration(node) / 1000));
  const [error, setError] = useState("");
  const [alternative, setAlternative] = useState("");
  const [objective, setObjective] = useState("");
  const [equipment, setEquipment] = useState("");
  const objectives = [...new Set(node.alternatives?.map(alt => alt.objective) ?? [])];
  const equipmentOptions = [...new Set(node.alternatives?.flatMap(alt => alt.equipment.length ? alt.equipment : ["Sin material"]) ?? [])];
  const option = alternative === "" ? undefined : node.alternatives?.[Number(alternative)];
  const comparison = option ? compareAlternative(node, option.node) : null;
  return <form className={styles.duration} onSubmit={event => {
    event.preventDefault();
    try {
      let next = node;
      if (option) {
        const original = { ...node, alternatives: undefined };
        next = { ...structuredClone(option.node), id: node.id, role: "station",
          alternatives: [{ node: original, objective: "Volver al ejercicio anterior", equipment: [] },
            ...(node.alternatives ?? []).filter((_, index) => index !== Number(alternative))] };
      } else {
        if (!name.trim() || !/^\d+$/.test(seconds)) throw new Error("Revisá nombre y duración.");
        next = updateExercise(node, name.trim(), material, side);
        if (Number(seconds) * 1000 !== duration(node)) next = resizeStation(next, Number(seconds) * 1000);
      }
      onApply(next); setError(""); setAlternative("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Edición inválida."); }
  }}>
    <div className={styles.fields}>
      <label>Ejercicio<input value={name} onChange={e => setName(e.target.value)} /></label>
      <label>Duración (segundos)<input type="number" min="1" value={seconds} onChange={e => setSeconds(e.target.value)} /></label>
      <details className={styles.extraFields}><summary>Opciones del ejercicio</summary>
      <label>Material<input value={material} onChange={e => setMaterial(e.target.value)} /></label>
      <label>Lado<select value={side} onChange={e => setSide(e.target.value as Side | "")}>
        <option value="">Sin indicación</option><option value="bilateral">Bilateral</option>
        <option value="alternating">Alternado</option><option value="each">Por lados</option><option value="left">Izquierdo</option><option value="right">Derecho</option>
      </select></label>
      {!!node.alternatives?.length && <>
        <label>Objetivo<select value={objective} onChange={e => { setObjective(e.target.value); setAlternative(""); }}>
          <option value="">Todos</option>{objectives.map(value => <option key={value}>{value}</option>)}
        </select></label>
        <label>Equipamiento disponible<select value={equipment} onChange={e => { setEquipment(e.target.value); setAlternative(""); }}>
          <option value="">Todo</option>{equipmentOptions.map(value => <option key={value}>{value}</option>)}
        </select></label>
      </>}
      {!!node.alternatives?.length && <label>Alternativa<select value={alternative} onChange={e => setAlternative(e.target.value)}>
        <option value="">Mantener y editar</option>
        {node.alternatives.map((alt, index) => (!objective || alt.objective === objective) &&
          (!equipment || (alt.equipment.length ? alt.equipment.includes(equipment) : equipment === "Sin material")) &&
          <option key={index} value={index}>{alt.node.name} · {alt.objective}</option>)}
      </select></label>}
      </details>
    </div>
    {option && comparison && <p>Equipo: {option.equipment.join(", ") || "Sin material"} ·
      Duración {comparison.durationDeltaMs === 0 ? "sin cambios" : (comparison.durationDeltaMs / 1000) + " s de diferencia"} ·
      Lado {comparison.sideChanged ? "diferente" : "sin cambios"}. {option.toleranceNote}</p>}
    {error && <p role="alert">{error}</p>}
    <button type="submit">Aplicar edición</button>
  </form>;
}

function CircuitEditor({ circuit, selectedRounds, onRounds, onChange, onRemove }: {
  circuit: TimerGroup; selectedRounds: number; onRounds: (n: number) => void;
  onChange: (group: TimerGroup) => void; onRemove: () => void;
}) {
  const [round, setRound] = useState(1);
  const stations = circuit.children.filter(node => node.type === "group" && node.role === "station");
  const [selected, setSelected] = useState(stations[0]?.id ?? "");
  const [scope, setScope] = useState<EditScope>("round");
  const selectedId = stations.some(station => station.id === selected) ? selected : stations[0]?.id ?? "";
  const node = selectedId ? stationInRound(circuit, selectedId, Math.min(round, circuit.repeats)) : null;
  const rest = circuit.children.find(child => child.type === "step" && child.kind === "rest");
  const move = (id: string, direction: number) => {
    const children = [...circuit.children], index = children.findIndex(child => child.id === id);
    const stationIndex = stations.findIndex(station => station.id === id);
    const targetId = stations[stationIndex + direction]?.id;
    const target = children.findIndex(child => child.id === targetId);
    if (index < 0 || target < 0) return;
    [children[index], children[target]] = [children[target], children[index]];
    onChange({ ...circuit, children });
  };
  const add = () => {
    let number = 1;
    while (circuit.children.some(child => child.id === "new-" + number)) number++;
    const added: TimerGroup = { ...stationNode({ id: "new-" + number, name: "Nueva estación", mode: "window",
      durationMs: 60000, details: { exerciseName: "Nueva estación" } }), role: "station" };
    const children = [...circuit.children], index = rest ? children.indexOf(rest) : children.length;
    children.splice(index, 0, added); onChange({ ...circuit, children }); setSelected(added.id);
  };
  return <fieldset className={styles.duration}>
    <legend>{circuit.name ?? circuit.id}</legend>
    <div className={styles.fields}>
      <label>Vueltas al iniciar<input type="number" min="1" max={circuit.repeats} value={selectedRounds}
        onChange={e => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 1 && n <= circuit.repeats) onRounds(n); }} /></label>
      <button type="button" onClick={() => onRounds(circuit.repeats)}>Restaurar vueltas originales</button>
      <label>Vuelta para editar<select value={round} onChange={e => setRound(Number(e.target.value))}>
        {Array.from({ length: circuit.repeats }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
      </select></label>
      <label>Aplicar a<select value={scope} onChange={e => setScope(e.target.value as EditScope)}>
        <option value="round">Esta vuelta</option><option value="remaining">Esta y restantes</option><option value="all">Todas</option>
      </select></label>
      {rest?.type === "step" && <label>Descanso programado (segundos)<input type="number" min="1"
      defaultValue={rest.durationMs / 1000} onBlur={e => {
        const seconds = Number(e.target.value);
        if (!Number.isInteger(seconds) || seconds < 1) { e.target.value = String(rest.durationMs / 1000); return; }
        onChange({ ...circuit, children: circuit.children.map(child => child.id === rest.id ? { ...rest, durationMs: seconds * 1000 } : child) });
      }} /></label>}
    {rest && <label><input type="checkbox" checked={!circuit.finalRestId}
        onChange={e => onChange({ ...circuit, finalRestId: e.target.checked ? undefined : rest.id })} /> Incluir descanso final</label>}
    </div>
    <details className={styles.routineMatrix} open>
      <summary>Tabla por vueltas</summary>
      <table>
        <caption>Ejercicios por estación y vuelta</caption>
        <thead><tr><th scope="col">Estación</th>{Array.from({ length: circuit.repeats }, (_, i) =>
          <th scope="col" key={i}>Vuelta {i + 1}</th>)}</tr></thead>
        <tbody>{stations.map((station, index) => <tr key={station.id}>
          <th scope="row">{index + 1} · {station.name}</th>
          {Array.from({ length: circuit.repeats }, (_, i) => {
            const current = stationInRound(circuit, station.id, i + 1);
            return <td key={i}><button type="button" aria-label={`Editar estación ${index + 1}, vuelta ${i + 1}`}
              onClick={() => { setSelected(station.id); setRound(i + 1); }}>
              {current?.type === "group" ? current.name : "Omitida"}
            </button></td>;
          })}
        </tr>)}</tbody>
      </table>
    </details>
    <ol className={styles.stationList}>{stations.map((station, index) => {
      const current = stationInRound(circuit, station.id, round);
      return <li key={station.id}>
        <span>{current?.type === "group" ? current.name : "Omitida"}</span>
        <button type="button" onClick={() => setSelected(station.id)}>Editar estación {index + 1}</button>
        <button type="button" aria-label={"Subir estación " + (index + 1)} disabled={index === 0} onClick={() => move(station.id, -1)}>↑</button>
        <button type="button" aria-label={"Bajar estación " + (index + 1)} disabled={index === stations.length - 1} onClick={() => move(station.id, 1)}>↓</button>
      </li>;
    })}</ol>
    {node?.type === "group" && <StationForm key={selectedId + ":" + round + ":" + JSON.stringify(node)}
      node={node} onApply={next => onChange(editStation(circuit, selectedId, next, round, scope))} />}
    {selectedId && <div className={styles.controls}>
      <button type="button" onClick={() => onChange(editStation(circuit, selectedId, null, round, scope))}>Omitir estación</button>
      {!node && <button type="button" onClick={() => onChange(editStation(circuit, selectedId,
        circuit.children.find(child => child.id === selectedId)!, round, scope))}>Restaurar estación</button>}
    </div>}
    {circuit.children.filter(child => child.type === "step" && child.kind === "transition").map(child =>
      child.type === "step" && <div key={child.id} className={styles.controls}>
        <label>Transición adicional (segundos)<input type="number" min="1" value={child.durationMs / 1000}
          onChange={e => { const seconds = Number(e.target.value);
            if (Number.isInteger(seconds) && seconds > 0) onChange({ ...circuit,
              children: circuit.children.map(n => n.id === child.id ? { ...child, durationMs: seconds * 1000 } : n) }); }} /></label>
        <button type="button" onClick={() => onChange({ ...circuit, children: circuit.children.filter(n => n.id !== child.id) })}>Quitar transición</button>
      </div>)}
    <div className={styles.controls}><button type="button" onClick={add}>Agregar estación</button>
      {selectedId && <button type="button" onClick={() => {
        let n = 1; while (circuit.children.some(child => child.id === "transition-" + n)) n++;
        const children = [...circuit.children], index = children.findIndex(child => child.id === selectedId);
        children.splice(index + 1, 0, { type: "step", id: "transition-" + n, name: "Transición",
          kind: "transition", timeCategory: "additionalTransition", durationMs: 5000 });
        onChange({ ...circuit, children });
      }}>Agregar transición después de la estación</button>}
      <button type="button" onClick={onRemove}>Quitar circuito</button></div>
  </fieldset>;
}

function RoutineEditor({ onStart, initialRoot, onSave, canRevise, storageBusy, onTemplateChange }: {
  onStart: (root: TimerGroup) => void; initialRoot?: TimerGroup;
  onSave?: (root: TimerGroup, copy: boolean) => void; canRevise?: boolean; storageBusy?: boolean;
  onTemplateChange?: () => void;
}) {
  const [template, setTemplate] = useState<Template | "saved">(initialRoot ? "saved" : "thursday");
  const [root, setRoot] = useState<TimerGroup>(() => initialRoot ? structuredClone(initialRoot) : thursdayRoutine());
  const [routineName, setRoutineName] = useState(initialRoot?.name ?? "Jueves");
  const [rounds, setRounds] = useState<Record<string, number>>({});
  const [error, setError] = useState("");
  const circuits = root.children.filter((node): node is TimerGroup => node.type === "group" && node.role === "circuit");
  const execution = useMemo(() => ({ ...root, children: root.children.map(node =>
    node.type === "group" && node.role === "circuit" ? selectCircuitRounds(node, rounds[node.id] ?? node.repeats) : node) }), [root, rounds]);
  const preview = useMemo(() => {
    try { return routinePreview(execution); } catch { return null; }
  }, [execution]);
  const changeCircuit = (id: string, next: TimerGroup | null) => setRoot(old => ({ ...old,
    children: old.children.flatMap(node => node.id === id ? next ? [next] : [] : [node]) }));
  const insertBeforeClosing = (children: TimerNode[], node: TimerNode) => {
    const index = children.findIndex(child => child.id === "cooldown");
    const result = [...children]; result.splice(index < 0 ? result.length : index, 0, node); return result;
  };
  const addStandalone = () => {
    let n = 1; while (root.children.some(child => child.id === "station-" + n)) n++;
    const station: TimerGroup = { ...stationNode({ id: "station-" + n, name: "Nueva estación",
      mode: "window", durationMs: 60000 }), role: "station" };
    setRoot(old => ({ ...old, children: insertBeforeClosing(old.children, station) }));
  };
  const addCircuit = () => {
    let n = 1;
    while (root.children.some(node => node.id === "circuit-" + n)) n++;
    const source = circuits[0];
    const next: TimerGroup = source ? { ...structuredClone(source), id: "circuit-" + n, name: "Circuito " + n } :
      { type: "group", id: "circuit-" + n, name: "Circuito " + n, role: "circuit", repeats: 1,
        children: [{ ...stationNode({ id: "station", name: "Estación", mode: "window", durationMs: 60000 }), role: "station" }] };
    setRoot(old => ({ ...old, children: insertBeforeClosing(old.children, next) }));
  };
  const toggleSection = (id: string, checked: boolean) => {
    const existing = root.children.filter(node => node.id !== id);
    if (checked) {
      const reference = thursdayRoutine().children.find(node => node.id === id) ??
        { type: "group" as const, id: "prep", name: "Preparación", role: "section" as const, repeats: 1,
          children: [{ type: "step" as const, id: "prepare", name: "Preparación", kind: "preparation" as const, durationMs: 5000 }] };
      if (id === "prep" || id === "warmup") existing.unshift(reference); else existing.push(reference);
      const order = (node: TimerNode) => node.id === "prep" ? 0 : node.id === "warmup" ? 1 : node.id === "cooldown" ? 3 : 2;
      existing.sort((a, b) => order(a) - order(b));
    }
    setRoot(old => ({ ...old, children: existing }));
  };
  return <div className={styles.routineEditor}>
    <label>Plantilla de rutina<select value={template} onChange={e => {
      const value = e.target.value as Template;
      if (!(value in templates)) return;
      setTemplate(value); setRoot(templates[value]()); setRoutineName(templateLabels[value]); setRounds({}); setError(""); onTemplateChange?.();
    }}>{template === "saved" && <option value="saved">Rutina guardada</option>}{Object.entries(templateLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    <fieldset className={styles.duration}><legend>Secciones</legend>
      {[["prep", "Preparación"], ["warmup", "Calentamiento"], ["cooldown", "Cierre"]].map(([id, label]) =>
        <label key={id}><input type="checkbox" checked={root.children.some(node => node.id === id)}
          onChange={e => toggleSection(id, e.target.checked)} /> {label}</label>)}
    </fieldset>
    {circuits.map(circuit => <CircuitEditor key={circuit.id} circuit={circuit}
      selectedRounds={rounds[circuit.id] ?? circuit.repeats}
      onRounds={n => setRounds(old => ({ ...old, [circuit.id]: n }))}
      onChange={next => changeCircuit(circuit.id, next)} onRemove={() => changeCircuit(circuit.id, null)} />)}
    {root.children.filter((node): node is TimerGroup => node.type === "group" && node.role === "section").map(section =>
      <details key={section.id} className={styles.duration}><summary>{section.name} · Editar tiempos</summary>
        {section.children.map(child => child.type === "step" && <label key={child.id}>{child.name} (segundos)
          <input type="number" min="1" defaultValue={child.durationMs / 1000} onBlur={e => {
            const seconds = Number(e.target.value);
            if (!Number.isInteger(seconds) || seconds <= 0) { e.target.value = String(child.durationMs / 1000); return; }
            setRoot(old => ({ ...old, children: old.children.map(node => node.id === section.id ?
              { ...section, children: section.children.map(step => step.id === child.id ? { ...child, durationMs: seconds * 1000 } : step) } : node) }));
          }} /></label>)}
      </details>)}
    {root.children.filter((node): node is TimerGroup => node.type === "group" && node.role === "station").map(node =>
      <fieldset key={node.id} className={styles.duration}><legend>{node.name}</legend>
        <StationForm key={JSON.stringify(node)} node={node} onApply={next => setRoot(old => ({ ...old,
          children: old.children.map(child => child.id === node.id ? next : child) }))} />
        <button type="button" onClick={() => setRoot(old => ({ ...old, children: old.children.filter(child => child.id !== node.id) }))}>
          Quitar estación
        </button>
      </fieldset>)}
    <button type="button" onClick={addStandalone}>Agregar estación independiente</button>
    <button type="button" onClick={addCircuit}>Agregar circuito</button>
    <section className={styles.duration} aria-labelledby="routine-preview-title">
      <h3 id="routine-preview-title">Vista previa</h3>
      {preview ? <>
        <p>Duración total: {clock(preview.totalMs)}</p>
        {preview.circuits.map(circuit => <div key={circuit.id}><h4>{circuit.name} · {clock(circuit.durationMs)}</h4>
          <ol>{circuit.perRound.map((ms, i) => <li key={i}>Vuelta {i + 1}: {clock(ms)}</li>)}</ol></div>)}
        <p>Bici suave {clock(preview.bike.easy)} · moderada {clock(preview.bike.moderate)} · intensa {clock(preview.bike.hard)}</p>
        <p>Descanso programado {clock(preview.categories.scheduledRest)} · cambios incluidos {clock(preview.categories.includedChange)} · transiciones adicionales {clock(preview.categories.additionalTransition)}</p>
        {preview.includedSideWindows > 0 && <p>Cambios por lados incluidos en {preview.includedSideWindows} ventanas, sin duración separada.</p>}
        <p>Equipo: {preview.equipment.join(", ") || "Sin material indicado"}</p>
        {preview.warnings.map(warning => <p key={warning} role="status">{warning}</p>)}
      </> : <p role="alert">La rutina contiene tiempos inválidos.</p>}
    </section>
    {onSave && <fieldset className={styles.duration}><legend>Guardar rutina</legend>
      <label>Nombre de la rutina<input value={routineName} maxLength={120} onChange={e => setRoutineName(e.target.value)} /></label>
      <div className={styles.controls}>
        <button type="button" disabled={!preview || preview.totalMs > MAX_TIMER_MS || !routineName.trim() || storageBusy}
          onClick={() => onSave({ ...root, name: routineName.trim() }, true)}>Guardar como nueva</button>
        {canRevise && <button type="button" disabled={!preview || preview.totalMs > MAX_TIMER_MS || !routineName.trim() || storageBusy}
          onClick={() => onSave({ ...root, name: routineName.trim() }, false)}>Guardar nueva versión</button>}
      </div>
    </fieldset>}
    {error && <p role="alert">{error}</p>}
    <button type="button" className={styles.primary} disabled={!preview || preview.totalMs > MAX_TIMER_MS}
      onClick={() => { try { onStart(execution); } catch { setError("Revisá la rutina antes de iniciar."); } }}>
      Iniciar rutina
    </button>
    {preview && preview.totalMs > MAX_TIMER_MS && <p role="alert">La duración total no puede superar 4 horas.</p>}
  </div>;
}

export default memo(RoutineEditor);
