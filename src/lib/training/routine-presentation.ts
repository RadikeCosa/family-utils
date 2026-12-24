import type { RoutinePhase } from "./routine-timer.ts";

const normalized = (text: string) => text.toLocaleLowerCase("es").normalize("NFD").replace(/\p{M}/gu, "").trim();
const labels = { preparation: "Preparación", work: "Trabajo", transition: "Transición", rest: "Descanso", "side-change": "Cambio de lado", recovery: "Recuperación activa" };
export type RoutineTone = keyof typeof labels | "very-easy" | "easy" | "moderate" | "high" | "sprint";
const knownTypes: Record<string, keyof typeof labels> = {
  preparacion: "preparation", trabajo: "work", transicion: "transition", pausa: "rest", descanso: "rest",
  "cambio de lado": "side-change", "pausa y cambio": "side-change", "recuperacion activa": "recovery",
};
function bike(phase: RoutinePhase) { return /^bici(?:cleta)?(?:\s|$)/.test(normalized(phase.movement ?? "")); }
function legacyLabel(phase: RoutinePhase) {
  const suffix = " · " + phase.description;
  return phase.description && phase.instruction.endsWith(suffix) ? phase.instruction.slice(0, -suffix.length) : phase.instruction;
}
function phaseInfo(phase: RoutinePhase) {
  const p = phase.presentation;
  const label = p?.label ?? legacyLabel(phase);
  const type = p?.type ?? knownTypes[normalized(label)] ?? (phase.kind === "rest" ? "rest" : "work");
  const intensity = p?.intensity ?? (bike(phase) && type === "work" && /^(muy suave|suave|moderado|medio|alto|agil|sprint)( · |$)/.test(normalized(label)) ? label : undefined);
  const key = normalized(intensity ?? "").split(" · ")[0];
  const tone: RoutineTone = type !== "work" ? type : key === "muy suave" ? "very-easy" : key === "suave" ? "easy" : key === "moderado" || key === "medio" ? "moderate" : key === "alto" || key === "agil" ? "high" : key === "sprint" ? "sprint" : "work";
  const details = [p?.equipment, p?.load && `${p.load.value} ${p.load.unit}`].filter(Boolean).join(" · ");
  const effort = p?.effortTarget ? `${p.effortTarget.qualifier === "maximum" ? "Máximo" : "Objetivo"} ${p.effortTarget.value}/10` : undefined;
  const instruction = p ? phase.instruction : phase.description && phase.instruction.endsWith(" · " + phase.description) ? phase.description : phase.instruction;
  return { type, tone, label, intensity, action: p?.action, details, effort, instruction };
}
function target(phase: RoutinePhase) {
  const info = phaseInfo(phase);
  return info.intensity || info.action || phase.movement || phase.name;
}
function actionable(phase: RoutinePhase) {
  return ["work", "recovery"].includes(phaseInfo(phase).type) && phase.kind !== "rest";
}
export function routinePresentation(phases: RoutinePhase[], index: number) {
  const phase = phases[index];
  if (!phase) return null;
  const info = phaseInfo(phase);
  const preparing = ["preparation", "transition", "side-change"].includes(info.type);
  const destination = preparing ? phases.slice(index + 1).find(actionable) : undefined;
  const shown = destination ?? phase;
  const shownInfo = phaseInfo(shown);
  const next = phases[index + 1];
  const after = next && !actionable(next) ? phases.slice(index + 2).find(actionable) : undefined;
  const title = preparing ? target(shown) : info.intensity || info.action || (info.type === "rest" ? "Descanso" : phase.movement || phase.name);
  const format = (p: RoutinePhase) => {
    const i = phaseInfo(p);
    const name = ["preparation", "transition", "side-change", "rest"].includes(i.type) ? labels[i.type] : target(p);
    return [name, p.side].filter(Boolean).join(" · ");
  };
  const blockStarts = phases.filter((p, i) => i === 0 || p.blockStartMs !== phases[i - 1].blockStartMs);
  const blockPosition = blockStarts.findIndex(p => p.blockStartMs === phase.blockStartMs);
  const context = [bike(phase) ? [phase.movement, phase.circuitName].filter(Boolean).join(" · ") : phase.circuitName,
    !bike(shown) && target(shown) !== shown.movement ? shown.movement : undefined,
    phase.rounds > 1 ? `Vuelta ${phase.round}/${phase.rounds}` : undefined,
    `Paso ${blockPosition + 1}/${blockStarts.length}`].filter(Boolean).join(" · ");
  return {
    tone: info.tone, stageLabel: labels[info.type], context, title,
    side: shown.side, instruction: preparing ? info.instruction : shownInfo.instruction, details: shownInfo.details || undefined, effort: shownInfo.effort,
    next: next ? `${preparing && next === shown ? ["Trabajo", next.side].filter(Boolean).join(" · ") : format(next)} · ${formatDuration(next.durationMs)}` : undefined,
    following: after ? `${format(after)} · ${formatDuration(after.durationMs)}` : undefined,
    nextInstruction: next ? phaseInfo(next).details || undefined : undefined,
    blockEndMs: phase.blockStartMs + phase.blockDurationMs,
  };
}
function formatDuration(ms: number) {
  const seconds = Math.ceil(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
export function routineScreen(phases: RoutinePhase[], index: number, paused: boolean) {
  const view = routinePresentation(phases, index);
  if (!view) return { stage: "paused" as const, context: "Sesión", movement: "Fin de la sesión" };
  const stage = paused ? "paused" as const : view.tone === "rest" || view.tone === "recovery" ? "rest" as const
    : ["preparation", "transition", "side-change"].includes(view.tone) ? "preparation" as const : "work" as const;
  return { stage, context: view.context, movement: view.title, side: view.side, instruction: view.instruction,
    tone: view.tone, stageLabel: view.stageLabel, details: view.details, effort: view.effort,
    next: view.next, following: view.following, nextInstruction: view.nextInstruction };
}
