import { diaryDate } from "./diary.ts";
import { integer, object, onlyKeys, TrainingValidationError } from "./rules.ts";

export type DiaryObservations = {
  bikeEffort?: number | null; loads?: string; repetitions?: string;
  leftDiscomfort?: string; rightDiscomfort?: string; notes?: string; finishReason?: string;
  nextDayKnees?: string; nextDayShoulders?: string; nextDayEnergy?: string;
};
export type TimerDiaryReview = {
  date: string; effort: number; durationSeconds: number; confirmedBikeSeconds: number | null;
  observations: DiaryObservations;
};
const fields = ["loads","repetitions","leftDiscomfort","rightDiscomfort","notes","finishReason",
  "nextDayKnees","nextDayShoulders","nextDayEnergy"] as const;
export function diaryObservations(value: unknown): DiaryObservations {
  const raw = object(value ?? {}); onlyKeys(raw, ["bikeEffort", ...fields]);
  const result: DiaryObservations = {};
  if (raw.bikeEffort != null) result.bikeEffort = integer(raw.bikeEffort, "Esfuerzo de bici", 10);
  for (const field of fields) {
    if (raw[field] === undefined || raw[field] === "") continue;
    const text = raw[field];
    if (typeof text !== "string" || text.length > 1000 || /[\u0000-\u0008\u000b-\u001f]/.test(text))
      throw new TrainingValidationError("Observación inválida.");
    if (text.trim()) result[field] = text.trim();
  }
  return result;
}
export function timerDiaryReview(value: unknown, today: string): TimerDiaryReview {
  const raw = object(value);
  onlyKeys(raw, ["date","effort","durationSeconds","confirmedBikeSeconds","observations"]);
  const date = diaryDate(raw.date);
  if (date > today) throw new TrainingValidationError("No se puede registrar una sesión futura.");
  return { date, effort: integer(raw.effort, "Esfuerzo global", 10),
    durationSeconds: integer(raw.durationSeconds, "Duración", 14400, 0),
    confirmedBikeSeconds: raw.confirmedBikeSeconds == null ? null : integer(raw.confirmedBikeSeconds, "Bici confirmada", 14400, 0),
    observations: diaryObservations(raw.observations) };
}
