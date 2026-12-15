import { addCivilDays, civilWeekStart, isCivilDate } from "../calendar/civil.ts";
import { TrainingValidationError } from "./rules.ts";
import type { DiaryContext } from "./diary.ts";
export const PERIODS = ["4-semanas", "semana", "mes", "todo"] as const;
export type AnalyticsPeriod = typeof PERIODS[number];
export type DateRange = { start: string; end: string };
export type ActivityMetrics = { sessions: number; activeDays: number; durationSessions: number; durationSeconds: number; averageSeconds: number | null };
export type ActivityStreaks = { currentWeeks: number; longestWeeks: number };
export type BestWeek = DateRange & { activeDays: number };
export type SeriesScale = { maxActiveDays: number; maxSessions: number; maxDurationSeconds: number | null };
export type AnalyticsResponse = DiaryContext & { period: AnalyticsPeriod; range: DateRange; firstActivity: string | null; metrics: ActivityMetrics; comparison: { range: DateRange; metrics: ActivityMetrics; differentLength: boolean } | null; comparisonOmitted: "all" | "insufficient-history" | null; streaks: ActivityStreaks; bestWeek: BestWeek | null };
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

export type ActivityDetails = { longestSeconds: number | null; lastActivity: string | null; effort: { soft: number; moderate: number; hard: number; recorded: number } };
export type SeriesBucket = DateRange & { key: string; partial: boolean; metrics: ActivityMetrics };
export type AnalyticsDetailResponse = AnalyticsResponse & { details: ActivityDetails; series: { unit: "week" | "month"; page: number; pageCount: number; scale: SeriesScale; items: SeriesBucket[] }; calendar: { month: string; previous: string | null; next: string | null; days: { date: string; inRange: boolean; sessions: number }[] } };
export const SERIES_PAGE_SIZE = 6;
export const MONTH_PAGE_SIZE = SERIES_PAGE_SIZE;
export function monthStart(day: string) { return `${day.slice(0, 7)}-01`; }
export function shiftMonth(day: string, amount: number) {
  const date = new Date(`${monthStart(day)}T12:00:00Z`); date.setUTCMonth(date.getUTCMonth() + amount); return date.toISOString().slice(0, 10);
}
export function requestedMonth(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}$/.test(value) || !isCivilDate(`${value}-01`) || value < "1900-01" || value > "2200-12") throw new TrainingValidationError("Mes inválido.");
  return value;
}
export function requestedSeriesPage(value: unknown): number {
  if (value == null) return 0;
  if (typeof value !== "string" || !/^(0|[1-9]\d{0,2})$/.test(value) || Number(value) > 601) throw new TrainingValidationError("Página de evolución inválida.");
  return Number(value);
}
export function analyticsSeries(range: DateRange, requestedPage = 0) {
  const unit = dayCount(range) > 182 ? "month" as const : "week" as const;
  const firstBucket = unit === "month" ? monthStart(range.start) : civilWeekStart(range.start);
  const lastBucket = unit === "month" ? monthStart(range.end) : civilWeekStart(range.end);
  const bucketCount = unit === "month"
    ? (Number(lastBucket.slice(0, 4)) - Number(firstBucket.slice(0, 4))) * 12 + Number(lastBucket.slice(5, 7)) - Number(firstBucket.slice(5, 7)) + 1
    : Math.floor(dayCount({ start: firstBucket, end: lastBucket }) / 7) + 1;
  const pageCount = Math.ceil(bucketCount / SERIES_PAGE_SIZE), page = Math.min(requestedPage, pageCount - 1);
  const firstIndex = Math.max(0, bucketCount - (page + 1) * SERIES_PAGE_SIZE);
  const lastIndex = bucketCount - 1 - page * SERIES_PAGE_SIZE;
  const shiftBucket = (date: string, amount: number) => unit === "month" ? shiftMonth(date, amount) : addCivilDays(date, amount * 7);
  const firstPageBucket = shiftBucket(firstBucket, firstIndex), lastPageBucket = shiftBucket(firstBucket, lastIndex);
  const items: Omit<SeriesBucket, "metrics">[] = [];
  for (let key = firstPageBucket; key <= lastPageBucket; key = shiftBucket(key, 1)) {
    const last = unit === "month" ? addCivilDays(shiftMonth(key, 1), -1) : addCivilDays(key, 6), start = key < range.start ? range.start : key, end = last > range.end ? range.end : last;
    items.push({ key, start, end, partial: key !== start || last !== end });
  }
  return { unit, page, pageCount, range: { start: items[0].start, end: items.at(-1)!.end }, items };
}
export function analyticsCalendar(range: DateRange, requested: string | null) {
  const lower = range.start.slice(0,7), upper = range.end.slice(0,7), month = requested && requested >= lower && requested <= upper ? requested : upper;
  const first = `${month}-01`, last = addCivilDays(shiftMonth(first,1),-1), end = addCivilDays(civilWeekStart(last),6);
  const days = [];
  for (let date = civilWeekStart(first); date <= end; date = addCivilDays(date,1)) days.push({ date, inRange: date >= range.start && date <= range.end && date.slice(0,7) === month, sessions: 0 });
  return { month, previous: month > lower ? shiftMonth(first,-1).slice(0,7) : null, next: month < upper ? shiftMonth(first,1).slice(0,7) : null, days };
}
