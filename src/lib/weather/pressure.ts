import { localTime, median } from "./rules.ts";
import type { WeatherHour } from "./types.ts";

export function validPressure(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

export const pressureStates = {
  low: { label: "Baja presión", description: "Menos de 1010 hPa en nuestra escala de referencia." },
  normal: { label: "Presión normal", description: "Entre 1010 y 1020 hPa en nuestra escala de referencia." },
  high: { label: "Alta presión", description: "Más de 1020 hPa en nuestra escala de referencia." },
} as const;

const formatter = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export function pressureReading(raw: unknown) {
  const valid = validPressure(raw);
  if (valid === null) return null;
  const value = Math.round(valid * 10) / 10;
  if (!Number.isFinite(value)) return null;
  const state = value < 1010 ? "low" : value > 1020 ? "high" : "normal";
  return { value, state, text: `${formatter.format(value)} hPa`, ...pressureStates[state] };
}

export function pressureSummary(hours: WeatherHour[], day: string, timezone: string, now: number) {
  const isToday = day === localTime(now, timezone).date;
  // Enumerate the local civil day, including DST and non-whole-hour timezones.
  const start = Date.parse(`${day}T00:00:00Z`) / 1000 - 86400;
  const offset = ((hours[0]?.time ?? 0) % 3600 + 3600) % 3600;
  const expected: number[] = [];
  for (let t = start + offset; t < start + 3 * 86400; t += 3600) {
    if (localTime(t, timezone).date === day && (!isToday || t + 3600 > now)) expected.push(t);
  }
  const byTime = new Map(hours.map(hour => [hour.time, hour]));
  const values = expected.flatMap(t => {
    const value = validPressure(byTime.get(t)?.pressureMsl);
    return value === null ? [] : [value];
  });
  const currentTime = expected.find(t => t <= now && t + 3600 > now) ?? null;
  const raw = isToday ? validPressure(currentTime === null ? null : byTime.get(currentTime)?.pressureMsl) : values.length ? median(values) : null;
  return {
    reading: pressureReading(raw), currentTime,
    min: pressureReading(values.length ? Math.min(...values) : null),
    max: pressureReading(values.length ? Math.max(...values) : null),
    available: values.length, expected: expected.length,
    partial: values.length > 0 && values.length < expected.length,
  };
}
