import { addCivilDays, civilLabel, civilWeekStart } from "../calendar/civil.ts";
import { diaryDate, type DayCounts } from "./diary.ts";

export type MonthWeek = { start: string; days: (string | null)[] };
export function activityMonth(today: string) {
  diaryDate(today);
  const key = today.slice(0, 7), start = `${key}-01`;
  let end = start;
  while (addCivilDays(end, 1).startsWith(key)) end = addCivilDays(end, 1);
  const weeks: MonthWeek[] = [];
  for (let monday = civilWeekStart(start); monday <= end; monday = addCivilDays(monday, 7)) {
    weeks.push({ start: monday, days: Array.from({ length: 7 }, (_, i) => { const day = addCivilDays(monday, i); return day.startsWith(key) ? day : null; }) });
  }
  return { key, start, end, weeks, label: new Intl.DateTimeFormat("es-AR", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(`${start}T12:00:00Z`)) };
}
export function selectedMonthDay(requested: string | null, today: string) {
  if (!requested) return { date: today, invalid: false };
  try { diaryDate(requested); if (requested.slice(0, 7) === today.slice(0, 7)) return { date: requested, invalid: false }; } catch { /* Old links return to the current month. */ }
  return { date: today, invalid: true };
}
export function activityLevel(count: number) { return Math.min(3, Math.max(0, count)); }
export function activityDayLabel(date: string, today: string, counts: DayCounts | null, unavailable = false) {
  const prefix = `${civilLabel(date)}${date === today ? ", hoy" : date > today ? ", futuro" : ""}`;
  if (!counts) return `${prefix}. ${unavailable ? "Datos no disponibles" : "Cargando actividad"}. Consultar día`;
  return `${prefix}. ${counts.training_completed} ${counts.training_completed === 1 ? "actividad realizada" : "actividades realizadas"}; ${counts.rest_completed} ${counts.rest_completed === 1 ? "descanso realizado" : "descansos realizados"}; ${counts.training_planned + counts.rest_planned} planes pendientes; ${counts.training_missed + counts.rest_missed} no realizados. Consultar día`;
}
