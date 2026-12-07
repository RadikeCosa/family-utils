import type { WeatherPlace } from "./types.ts";
export class WeatherInputError extends Error {}
export const MAX_PLACES = 20;
export function normalizedText(value: string) { return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/g, " "); }
export function searchText(value: unknown) {
  if (typeof value !== "string") throw new WeatherInputError("Ingresá una ciudad de 3 a 80 caracteres.");
  const text = value.trim().replace(/\s+/g, " ");
  if (text.length < 3 || text.length > 80 || /[\p{Cc}\p{Cf}]/u.test(text)) throw new WeatherInputError("Ingresá una ciudad de 3 a 80 caracteres.");
  return text;
}
export function placeId(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > 2147483647) throw new WeatherInputError("Elegí un lugar válido.");
  return value;
}
export function parsePlace(value: unknown): WeatherPlace {
  if (!value || typeof value !== "object") throw new Error("Invalid geocoding response");
  const p = value as Record<string, unknown>;
  const text = (key: string, optional = false) => {
    const value = p[key];
    if (optional && value === undefined) return "";
    if (typeof value !== "string" || !value.trim() || value.length > 200 || /[\p{Cc}\p{Cf}]/u.test(value)) throw new Error("Invalid place text");
    return value;
  };
  const timezone = text("timezone"); new Intl.DateTimeFormat("es-AR", { timeZone: timezone });
  if (typeof p.latitude !== "number" || !Number.isFinite(p.latitude) || Math.abs(p.latitude) > 90 || typeof p.longitude !== "number" || !Number.isFinite(p.longitude) || Math.abs(p.longitude) > 180) throw new Error("Invalid place coordinates");
  const countryCode = text("country_code"); if (!/^[A-Z]{2}$/.test(countryCode)) throw new Error("Invalid country");
  return { id: placeId(p.id), name: text("name"), province: text("admin1", true), country: text("country"), countryCode, latitude: p.latitude, longitude: p.longitude, timezone };
}
export function placeLabel(place: { id: number; name: string }) {
  return place.id === 3843123 ? "Neuquén" : place.id === 3860259 ? "Córdoba capital" : place.name;
}
