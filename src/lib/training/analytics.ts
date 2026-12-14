import { addCivilDays, civilWeekStart } from "../calendar/civil.ts";
import { TrainingValidationError } from "./rules.ts";
import type { DiaryContext } from "./diary.ts";
export const PERIODS = ["4-semanas", "semana", "mes", "todo"] as const;
export type AnalyticsPeriod = typeof PERIODS[number];
export type DateRange = { start: string; end: string };
export type ActivityMetrics = { sessions: number; activeDays: number; durationSessions: number; durationSeconds: number; averageSeconds: number | null };
export type AnalyticsResponse = DiaryContext & { period: AnalyticsPeriod; range: DateRange; firstActivity: string | null; metrics: ActivityMetrics; comparison: { range: DateRange; metrics: ActivityMetrics; differentLength: boolean } | null; comparisonOmitted: "all" | "insufficient-history" | null };
export function analyticsPeriod(value: unknown): AnalyticsPeriod {
  if (value == null) return "4-semanas";
  if (!PERIODS.includes(value as AnalyticsPeriod)) throw new TrainingValidationError("Período inválido.");
  return value as AnalyticsPeriod;
}
export function dayCount(range: DateRange) { return Math.round((Date.parse(range.end) - Date.parse(range.start)) / 86400000) + 1; }
export function analyticsRanges(period: AnalyticsPeriod, today: string, first: string | null) {
  const start = period === "4-semanas" ? addCivilDays(today, -27) : period === "semana" ? civilWeekStart(today) : period === "mes" ? `${today.slice(0, 7)}-01` : first ?? today;
  const range = { start, end: today };
  let previous: DateRange | null = null;
  if (period === "4-semanas") previous = { start: addCivilDays(start, -28), end: addCivilDays(start, -1) };
  if (period === "semana") previous = { start: addCivilDays(start, -7), end: addCivilDays(today, -7) };
  if (period === "mes") {
    const last = addCivilDays(start, -1), prefix = last.slice(0, 7);
    previous = { start: `${prefix}-01`, end: `${prefix}-${String(Math.min(Number(today.slice(-2)), Number(last.slice(-2)))).padStart(2, "0")}` };
  }
  const comparisonOmitted = period === "todo" ? "all" as const : !first || previous!.start < first ? "insufficient-history" as const : null;
  return { range, previous: comparisonOmitted ? null : previous, comparisonOmitted };
}
export function activityMetrics(row: Record<string, unknown>): ActivityMetrics {
  const sessions = Number(row.sessions ?? 0), activeDays = Number(row.active_days ?? 0), durationSessions = Number(row.duration_sessions ?? 0), durationSeconds = Number(row.duration_seconds ?? 0);
  return { sessions, activeDays, durationSessions, durationSeconds, averageSeconds: durationSessions ? durationSeconds / durationSessions : null };
}
