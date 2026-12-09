import { generateBlockPhases, validateBlockTimer, type BlockTimerConfig } from "./block-timer.ts";
import { identifier, integer, object, onlyKeys, TrainingValidationError } from "./rules.ts";

export const TIMER_BODY_BYTES = 64 * 1024;
export const TIMER_SCHEMA_VERSION = 1;
export const TIMER_OPERATION_TTL = 7 * 24 * 60 * 60 * 1000;
export type TimerMode = "hiit" | "blocks" | "strength";
export type BlockTimerDraftConfig = Omit<BlockTimerConfig, "blocks" | "rounds" | "changeSeconds"> & {
  blocks: { name: string; kind: "work" | "rest"; durationSeconds: number | null }[];
  rounds: number | null; changeSeconds: number | null;
};
export type TimerSource = { id: string; version: number } | null;
export type TimerDraft = { config: BlockTimerDraftConfig; sourceSaved: TimerSource; version: number };
export type SavedTimer = { id: string; name: string; config: BlockTimerConfig; version: number; updatedAt: string };
export type RecentTimer = { id: string; config: BlockTimerConfig; schemaVersion: number; fingerprint: string; usedAt: string };
export type TimerState = { scope: string; writable: boolean; preferences: { mode: TimerMode; sound: boolean }; draft: TimerDraft | null; saved: SavedTimer[]; recent: RecentTimer[] };
export function normalizeTimerName(name: string) { return name.trim().replace(/\s+/gu, " "); }
function invalid(message: string): never { throw new TrainingValidationError(message); }
export function savedTimerName(value: unknown) {
  if (typeof value !== "string" || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(value.replace(/\s/gu, ""))) invalid("Nombre inválido.");
  const name = normalizeTimerName(value);
  if (!name || Array.from(name).length > 120) invalid("El nombre admite entre 1 y 120 caracteres.");
  return name;
}
export function timerDraftConfig(input: unknown): BlockTimerDraftConfig {
  const value = object(input); onlyKeys(value, ["blocks", "rounds", "changeSeconds", "omitFinalRest"]);
  if (!Array.isArray(value.blocks) || value.blocks.length > 50 || typeof value.omitFinalRest !== "boolean") invalid("Configuración inválida: hasta 50 bloques.");
  const nullable = (value: unknown, label: string, max: number, min = 1) => value === null ? null : integer(value, label, max, min);
  return {
    blocks: value.blocks.map(raw => {
      const block = object(raw); onlyKeys(block, ["name", "kind", "durationSeconds"]);
      if (typeof block.name !== "string" || Array.from(block.name).length > 80 || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(block.name.replace(/\s/gu, ""))) invalid("Nombre de bloque inválido: hasta 80 caracteres.");
      if (block.kind !== "work" && block.kind !== "rest") invalid("Tipo de bloque inválido.");
      return { name: block.name, kind: block.kind, durationSeconds: nullable(block.durationSeconds, "Duración", 3600) };
    }),
    rounds: nullable(value.rounds, "Vueltas", 100), changeSeconds: nullable(value.changeSeconds, "Cambio", 60, 0), omitFinalRest: value.omitFinalRest,
  };
}
export function timerSource(input: unknown): TimerSource {
  if (input === null) return null;
  const value = object(input); onlyKeys(value, ["id", "version"]);
  return { id: identifier(value.id), version: integer(value.version, "Versión", 2147483646) };
}
export function completeTimerConfig(input: unknown): BlockTimerConfig {
  const value = timerDraftConfig(input);
  if (value.rounds === null || value.changeSeconds === null || value.blocks.some(block => block.durationSeconds === null)) invalid("Completá la secuencia del temporizador.");
  const config = { ...value, blocks: value.blocks.map(block => ({ ...block, name: normalizeTimerName(block.name) })) } as BlockTimerConfig;
  const errors = validateBlockTimer(config);
  if (errors.length) invalid(errors[0].message);
  return config;
}
export function canonicalTimerConfig(config: BlockTimerConfig, schemaVersion = TIMER_SCHEMA_VERSION): string {
  return JSON.stringify({ schemaVersion, blocks: config.blocks.map(block => ({ name: normalizeTimerName(block.name), kind: block.kind, durationSeconds: block.durationSeconds })), rounds: config.rounds, changeSeconds: config.changeSeconds, omitFinalRest: config.omitFinalRest });
}
export function summarizeBlockTimerConfig(config: BlockTimerDraftConfig): string {
  const blocks = `${config.blocks.length} ${config.blocks.length === 1 ? "paso" : "pasos"}`;
  const rounds = config.rounds === null ? "repeticiones pendientes" : `${config.rounds} ${config.rounds === 1 ? "repetición" : "repeticiones"}`;
  let duration = "duración pendiente";
  if (config.rounds !== null && config.changeSeconds !== null && config.blocks.length && config.blocks.every(block => block.durationSeconds !== null)) {
    const seconds = generateBlockPhases(config as BlockTimerConfig).reduce((sum, phase) => sum + phase.durationMs, 0) / 1000;
    duration = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  }
  return `${blocks} · ${rounds} · ${duration}`;
}
// The existing clock uses numeric sentinels for empty fields; the wire format uses null.
export function draftFromEditor(config: BlockTimerConfig): BlockTimerDraftConfig {
  const valid = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max ? value : null;
  return { ...config, rounds: valid(config.rounds, 1, 100), changeSeconds: valid(config.changeSeconds, 0, 60), blocks: config.blocks.map(block => ({ ...block, durationSeconds: valid(block.durationSeconds, 1, 3600) })) };
}
export function editorFromDraft(config: BlockTimerDraftConfig): BlockTimerConfig {
  return { ...config, rounds: config.rounds ?? 0, changeSeconds: config.changeSeconds ?? -1, blocks: config.blocks.map(block => ({ ...block, durationSeconds: block.durationSeconds ?? 0 })) };
}
