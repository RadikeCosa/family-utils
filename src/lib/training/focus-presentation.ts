import type { BlockPhase, BlockSnapshot } from "./block-timer.ts";
import type { HiitSnapshot } from "./hiit.ts";

export const FOCUS_COLORS = {
  preparation: "#FFC857", warmup: "#FFC857", work: "#38D986", rest: "#4DA6FF", change: "#B39AFF", paused: "#D9E1E8",
  ink: "#101820", paper: "#FFFFFF", hover: "#283845", pressed: "#354B5C", disabled: "#455766",
} as const;
export type FocusStage = "preparation" | "warmup" | "work" | "rest" | "change";
export type FocusActivity = { name: string; description?: string; instruction?: string; group?: string; side?: "Derecho" | "Izquierdo" | "Ambos lados" };
export type FocusPresentation = {
  contextLabel?: string; stage: FocusStage; phaseKey: string; paused: boolean; round: number; rounds: number; roundLabel: "Ronda" | "Vuelta" | "Repetición";
  current: FocusActivity; next: FocusActivity | null; remainingMs: number; elapsedMs: number; totalMs: number;
  phaseElapsedMs: number; phaseDurationMs: number;
};
export const STAGE_LABELS: Record<FocusStage, string> = { preparation: "Preparación", warmup: "Calentamiento", work: "Trabajo", rest: "Descanso", change: "Cambio" };
function activity(phase: BlockPhase | undefined, strength: boolean): FocusActivity | null {
  if (!phase) return null;
  const name = strength ? phase.movement || phase.name : phase.name;
  return { name, group: strength && phase.group !== name ? phase.group : undefined, side: strength ? phase.side : undefined };
}
export function blockFocus(snapshot: BlockSnapshot, phases: BlockPhase[], rounds: number, strength = false): FocusPresentation {
  const phase = snapshot.phase;
  const nextPhase = phases.slice(snapshot.phaseIndex + 1).find(item => item.kind !== "change");
  const next = activity(nextPhase, strength);
  return {
    stage: phase?.kind === "change" ? "change" : phase?.stage === "warmup" ? "warmup" : phase?.kind === "rest" ? "rest" : "work",
    phaseKey: String(snapshot.phaseIndex), paused: snapshot.paused, round: phase?.round ?? rounds, rounds, roundLabel: "Vuelta",
    current: phase?.kind === "change" ? next ?? { name: phase.nextName ?? "Siguiente actividad" } : activity(phase ?? undefined, strength) ?? { name: "Finalizado" },
    next, remainingMs: snapshot.remainingMs, elapsedMs: snapshot.elapsedMs, totalMs: snapshot.totalMs,
    phaseElapsedMs: snapshot.phaseElapsedMs, phaseDurationMs: phase?.durationMs ?? 1,
  };
}
export function hiitFocus(snapshot: HiitSnapshot, rounds: number, totalMs: number): FocusPresentation {
  const stage = snapshot.stage === "complete" ? "work" : snapshot.stage;
  const nextStage = snapshot.nextStage && snapshot.nextStage !== "complete" ? snapshot.nextStage : null;
  return {
    stage, phaseKey: `${snapshot.stage}-${snapshot.round}`, paused: snapshot.paused, round: snapshot.round, rounds, roundLabel: "Ronda",
    current: { name: STAGE_LABELS[stage] }, next: nextStage ? { name: STAGE_LABELS[nextStage] } : null,
    remainingMs: snapshot.remainingMs, elapsedMs: snapshot.elapsedMs, totalMs,
    phaseElapsedMs: snapshot.stageElapsedMs, phaseDurationMs: snapshot.stageDurationMs,
  };
}
export function focusContext(model: FocusPresentation) {
  if (model.contextLabel) return model.contextLabel;
  return model.stage === "warmup" || model.round === 0 ? "Entrada en calor" : model.stage === "preparation" ? "Preparate" : `${model.roundLabel} ${model.round} de ${model.rounds}`;
}
export function spokenSide(side: FocusActivity["side"]) {
  return side === "Ambos lados" ? side : side ? `Lado ${side.toLowerCase()}` : "";
}
function spokenActivity(value: FocusActivity) { return [value.group, value.name, spokenSide(value.side)].filter(Boolean).join(". "); }
export function focusAnnouncement(model: FocusPresentation, previous?: Pick<FocusPresentation, "paused" | "round">) {
  const label = model.roundLabel === "Repetición" && model.stage === "work" ? "Ejercicio" : STAGE_LABELS[model.stage];
  const current = [model.current.group, model.current.name !== label ? model.current.name : "", spokenSide(model.current.side)].filter(Boolean);
  const context = focusContext(model);
  if (model.paused || previous?.paused) return [model.paused ? "Sesión pausada" : "Sesión reanudada", label, ...current, context].join(". ") + ".";
  const newRound = previous && previous.round !== model.round && model.round > 0 && model.stage !== "preparation";
  if (model.stage === "change") return [...(newRound ? [context] : []), "Cambio", `Preparate para ${spokenActivity(model.current)}`, ...(newRound ? [] : [context])].join(". ") + ".";
  if (model.current.instruction) current.push(model.current.instruction);
  const next = model.next ? `Después, ${spokenActivity(model.next)}` : "Última etapa";
  return (newRound ? [context, label, ...current, next] : [label, ...current, context, next]).join(". ") + ".";
}
export function focusEventKey(model: FocusPresentation) { return `${model.phaseKey}:${model.round}:${model.paused}`; }
export function focusClock(ms: number) {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
