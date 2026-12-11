import type { Forecast, WeatherPlace, WeatherResult } from "./types.ts";
export const FRESH_MS = 3 * 3600_000, FALLBACK_MS = 24 * 3600_000;
export type CacheEntry = { payload: Forecast | null; fetchedAt: Date | null; retryAt: Date | null };
export interface ForecastStore {
  read(key: string): Promise<CacheEntry | null>;
  acquire(key: string, placeId: number, token: string): Promise<boolean>;
  success(key: string, token: string, payload: Forecast): Promise<void>;
  failure(key: string, token: string): Promise<void>;
}
// An absent field identifies a pre-pressure payload. Explicit nulls mean the
// provider was already consulted and must keep the usual three-hour cache.
export const needsPressureUpgrade = (payload: Forecast | null | undefined) =>
  Boolean(payload?.hours.length && !Object.hasOwn(payload.hours[0], "pressureMsl"));
const freshEntry = (entry: CacheEntry | null, now: number) =>
  Boolean(entry?.fetchedAt && now - entry.fetchedAt.getTime() < FRESH_MS && !needsPressureUpgrade(entry.payload));
export const forecastKey = (id: number) => `open-meteo:v1:${id}`;
export function cachedResult(place: WeatherPlace, entry: CacheEntry | null, now: number): WeatherResult {
  const age = entry?.fetchedAt ? now - entry.fetchedAt.getTime() : Infinity;
  const forecast = age >= 0 && age <= FALLBACK_MS && entry?.payload?.hours.some(h => h.time + 3600 > now / 1000) ? entry.payload : null;
  return { place, forecast, fetchedAt: entry?.fetchedAt?.toISOString() ?? null, stale: age >= FRESH_MS };
}
export async function loadForecast(place: WeatherPlace, store: ForecastStore, fetcher: (p: WeatherPlace) => Promise<Forecast>, deps = { now: () => Date.now(), token: () => crypto.randomUUID(), sleep: (ms: number) => new Promise<void>(r => setTimeout(r, ms)) }): Promise<WeatherResult> {
  const key = forecastKey(place.id), started = deps.now();
  let entry = await store.read(key);
  if (freshEntry(entry, started)) {
    const result = cachedResult(place, entry, started);
    if (result.forecast) return result;
  }
  if (entry?.retryAt && entry.retryAt.getTime() > started) return cachedResult(place, entry, started);
  const token = deps.token();
  if (await store.acquire(key, place.id, token)) {
    try { await store.success(key, token, await fetcher(place)); }
    catch { await store.failure(key, token); }
    entry = await store.read(key);
  } else {
    while (deps.now() - started < 5000) {
      await deps.sleep(100);
      entry = await store.read(key);
      if (freshEntry(entry, deps.now()) || (entry?.retryAt && entry.retryAt.getTime() > deps.now())) break;
    }
  }
  return cachedResult(place, entry, deps.now());
}
