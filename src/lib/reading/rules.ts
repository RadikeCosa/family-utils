import { isCivilDate } from "../calendar/civil.ts";
export function validMinutes(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 15 && value <= 180 && value % 5 === 0;
}
export function validDay(value: unknown, today: string): value is string {
  return isCivilDate(value) && value <= today;
}
export function readingLevel(minutes: number | null) {
  return !minutes ? 0 : minutes <= 15 ? 1 : minutes <= 30 ? 2 : minutes <= 60 ? 3 : 4;
}
export type ReadingDay = { date: string; minutes: number; book: string; version: number };
export type Reader = { memberId: string; name: string; book: string; version: number; days: ReadingDay[] };
export type ReadingState = { memberId: string; today: string; readers: Reader[] };
