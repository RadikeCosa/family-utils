import { validPressure } from "./pressure.ts";
import { forecastDates } from "./rules.ts";
import { FRESH_MS } from "./cache.ts";
import type { Forecast, WeatherHour, WeatherPlace } from "./types.ts";
const fields = { temperature: "temperature_2m", apparent: "apparent_temperature", probability: "precipitation_probability", precipitation: "precipitation", wind: "wind_speed_10m", gusts: "wind_gusts_10m" } as const;
export const HOURLY_FIELDS = [...Object.values(fields), "pressure_msl"].join(",");
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid provider response");
  return value as Record<string, unknown>;
}
export function normalizeForecast(raw: unknown): Forecast {
  const data = record(raw), hourly = record(data.hourly), units = record(data.hourly_units);
  if (typeof data.timezone !== "string") throw new Error("Missing timezone");
  new Intl.DateTimeFormat("es-AR", { timeZone: data.timezone });
  if (!Array.isArray(hourly.time) || hourly.time.length < 24 || hourly.time.length > 400) throw new Error("Invalid hourly coverage");
  const expected = { temperature: "°C", apparent: "°C", probability: "%", precipitation: "mm", wind: "km/h", gusts: "km/h" };
  for (const [key, field] of Object.entries(fields)) {
    const values = hourly[field];
    // Probability can be completely absent in models without this field.
    if (key === "probability" && (values == null || (Array.isArray(values) && values.length === 0))) continue;
    if (!Array.isArray(values) || values.length !== hourly.time.length || units[field] !== expected[key as keyof typeof expected]) throw new Error(`Invalid hourly field: ${field}`);
  }
  if (units.time !== "unixtime") throw new Error("Unix timestamp units required");
  // Pressure is optional: malformed pressure must never discard the other variables.
  const pressure = units.pressure_msl === "hPa" && Array.isArray(hourly.pressure_msl) && hourly.pressure_msl.length === hourly.time.length ? hourly.pressure_msl : [];
  const hours = hourly.time.map((time: unknown, i: number): WeatherHour => {
    if (typeof time !== "number" || !Number.isSafeInteger(time) || !Number.isFinite(new Date(time * 1000).getTime())) throw new Error("Unix timestamps required");
    const hour = { time, pressureMsl: validPressure(pressure[i]) } as WeatherHour;
    for (const [key, field] of Object.entries(fields)) {
      const value = (hourly[field] as unknown[] | undefined)?.[i] ?? null;
      if (value !== null && (typeof value !== "number" || !Number.isFinite(value))) throw new Error("Invalid hourly value");
      if (typeof value === "number" && ((["probability", "precipitation", "wind", "gusts"].includes(key) && value < 0) || (key === "probability" && value > 100))) throw new Error("Hourly value outside range");
      Object.assign(hour, { [key]: value });
    }
    return hour;
  });
  if (hours.some((h, i) => i > 0 && h.time - hours[i - 1].time !== 3600)) throw new Error("Non-contiguous hourly series");
  if (!hours.some(h => h.temperature !== null || h.apparent !== null || h.precipitation !== null || h.wind !== null)) throw new Error("Empty forecast");
  return { timezone: data.timezone, hours };
}
export async function fetchForecast(place: WeatherPlace): Promise<Forecast> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({ latitude: String(place.latitude), longitude: String(place.longitude), hourly: HOURLY_FIELDS, timezone: "auto", timeformat: "unixtime", forecast_days: "8", temperature_unit: "celsius", wind_speed_unit: "kmh", precipitation_unit: "mm" }).toString();
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error("Weather provider unavailable");
  const forecast = normalizeForecast(await response.json());
  const now = Date.now() / 1000;
  if (!forecast.hours.some(h => h.time <= now && h.time + 3600 > now)) throw new Error("Forecast does not cover the current hour");
  if (forecastDates(forecast.hours, now + FRESH_MS / 1000, forecast.timezone).length < 7) throw new Error("Forecast does not provide seven visible days");
  return forecast;
}
