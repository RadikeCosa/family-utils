import { validateBlockTimer, type BlockSnapshot, type BlockTimerConfig } from "./block-timer.ts";
import { canonicalTimerConfig, draftFromEditor, editorFromDraft, type BlockTimerDraftConfig, type TimerDraft } from "./timer-config.ts";

// A fresh sequence has no implicit preparation, rest or transition.
export function newTimerSequence(): BlockTimerConfig {
  return { blocks: [{ name: "Ejercicio", kind: "work", durationSeconds: 60 }], rounds: 1, changeSeconds: 0, omitFinalRest: false };
}

export type TimerDurationFields = { minutes: string; seconds: string };
export function timerDurationFields(durationSeconds: number | null): TimerDurationFields {
  if (durationSeconds === null) return { minutes: "", seconds: "" };
  return { minutes: String(Math.floor(durationSeconds / 60)).padStart(2, "0"), seconds: String(durationSeconds % 60).padStart(2, "0") };
}

// Keep raw input in the editor while it is invalid. Only this nullable result
// belongs in the persisted draft; never clamp or round a user's duration.
export function readTimerDuration({ minutes, seconds }: TimerDurationFields): { durationSeconds: number | null; error: string | null } {
  const invalid = (error: string) => ({ durationSeconds: null, error });
  if (minutes === "" || seconds === "") return invalid("Completá los minutos y los segundos.");
  if (!/^\d+$/.test(minutes) || !/^\d+$/.test(seconds)) return invalid("Ingresá minutos y segundos enteros, sin signos ni decimales.");
  const m = Number(minutes), s = Number(seconds);
  if (m > 60 || (m === 60 && s !== 0)) return invalid("La duración máxima es 60:00. Con 60 minutos, los segundos deben ser 0.");
  if (s > 59) return invalid("Los segundos deben estar entre 0 y 59.");
  if (m === 0 && s === 0) return invalid("La duración mínima es 00:01.");
  return { durationSeconds: m * 60 + s, error: null };
}

// No second persistence format: both legacy circuits and the unified sequence
// use the same nullable draft and version/source metadata.
export function restoreTimerSequence(draft: TimerDraft | null): TimerDraft {
  return draft ? structuredClone(draft) : { config: draftFromEditor(newTimerSequence()), sourceSaved: null, version: 0 };
}

export function timerSequenceChanged(current: BlockTimerDraftConfig, baseline: BlockTimerDraftConfig): boolean {
  return canonicalTimerConfig(editorFromDraft(current)) !== canonicalTimerConfig(editorFromDraft(baseline));
}

// Returns no preview for incomplete or invalid input, including over-four-hour
// drafts. Formula is checked against the executing phase engine in tests.
export function timerSequenceTotalSeconds(draft: BlockTimerDraftConfig): number | null {
  const config = editorFromDraft(draft);
  if (validateBlockTimer(config).length) return null;
  const last = config.blocks.at(-1)!;
  const omitted = config.omitFinalRest && last.kind === "rest" ? 1 : 0;
  const count = config.rounds * config.blocks.length - omitted;
  return config.rounds * config.blocks.reduce((sum, block) => sum + block.durationSeconds, 0)
    - omitted * last.durationSeconds + config.changeSeconds * Math.max(count - 1, 0);
}

export function timerDiarySeconds(snapshot: Pick<BlockSnapshot, "workMs" | "restMs">): number {
  return Math.floor((snapshot.workMs + snapshot.restMs) / 1000);
}
