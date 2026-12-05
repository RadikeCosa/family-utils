import { normalizedText, WeatherInputError } from "./places.ts";
import type { WeatherPlace } from "./types.ts";
export type Locality = { name: string; province: string; countryCode: string };
export function localityPayload(raw: unknown): Locality {
  if (!raw || typeof raw !== "object") throw new WeatherInputError("No pudimos identificar tu localidad. Podés buscarla manualmente.");
  const value = raw as Record<string, unknown>;
  const name = typeof value.city === "string" && value.city.trim() ? value.city.trim() : typeof value.locality === "string" ? value.locality.trim() : "";
  const province = typeof value.principalSubdivision === "string" ? value.principalSubdivision.trim() : "";
  const countryCode = typeof value.countryCode === "string" ? value.countryCode.toUpperCase() : "";
  if (name.length < 3 || name.length > 80 || province.length > 200 || !/^[A-Z]{2}$/.test(countryCode) || /[\p{Cc}\p{Cf}]/u.test(name + province)) throw new WeatherInputError("No pudimos identificar tu localidad. Podés buscarla manualmente.");
  // Deliberately copy only locality labels; never coordinates or the original payload.
  return { name, province, countryCode };
}
export function strictLocalityMatch(locality: Locality, candidates: WeatherPlace[], truncated: boolean) {
  if (truncated || !locality.province) return null;
  const matches = candidates.filter(p => normalizedText(p.name) === normalizedText(locality.name) && normalizedText(p.province) === normalizedText(locality.province) && p.countryCode === locality.countryCode);
  return matches.length === 1 ? matches[0].id : null;
}
