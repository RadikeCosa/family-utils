import { randomUUID } from "node:crypto";
import { getPool } from "@/db";
import { NEUQUEN_ID } from "./config";
import { loadForecast, type ForecastStore } from "./cache";
import { fetchForecast } from "./provider";
import type { Forecast, WeatherPlace } from "./types";
export async function getWeatherPlace(id = NEUQUEN_ID): Promise<WeatherPlace> {
  const { rows: [row] } = await getPool().query('SELECT id,name,province,country,country_code AS "countryCode",latitude::float8,longitude::float8,timezone FROM weather_places WHERE id=$1', [id]);
  if (!row) throw new Error("Weather place missing");
  return row;
}
export const forecastStore: ForecastStore = {
  async read(key) {
    const { rows: [row] } = await getPool().query('UPDATE weather_cache SET last_used_at=now() WHERE key=$1 RETURNING payload,fetched_at AS "fetchedAt",retry_at AS "retryAt"', [key]);
    return row ?? null;
  },
  async acquire(key, placeId, token) {
    const result = await getPool().query(`INSERT INTO weather_cache(key,place_id,lease_until,lease_token) VALUES($1,$2,now()+interval '15 seconds',$3)
      ON CONFLICT(key) DO UPDATE SET lease_until=now()+interval '15 seconds',lease_token=$3
      WHERE (weather_cache.lease_until IS NULL OR weather_cache.lease_until <= now()) AND (weather_cache.retry_at IS NULL OR weather_cache.retry_at <= now()) AND (weather_cache.fetched_at IS NULL OR weather_cache.fetched_at <= now()-interval '3 hours' OR NOT (coalesce(weather_cache.payload->'hours'->0,'{}'::jsonb) ? 'pressureMsl')) RETURNING key`, [key, placeId, token]);
    return result.rowCount === 1;
  },
  async success(key, token, payload: Forecast) {
    await getPool().query("UPDATE weather_cache SET payload=$3::jsonb,fetched_at=now(),retry_at=NULL,lease_until=NULL,lease_token=NULL WHERE key=$1 AND lease_token=$2", [key, token, JSON.stringify(payload)]);
    await getPool().query("DELETE FROM weather_cache WHERE key IN (SELECT key FROM weather_cache WHERE last_used_at < now()-interval '30 days' AND (lease_until IS NULL OR lease_until < now()) LIMIT 50)");
  },
  async failure(key, token) { await getPool().query("UPDATE weather_cache SET retry_at=now()+interval '5 minutes',lease_until=NULL,lease_token=NULL WHERE key=$1 AND lease_token=$2", [key, token]); },
};
export async function getWeather(id = NEUQUEN_ID) {
  return loadForecast(await getWeatherPlace(id), forecastStore, fetchForecast, { now: () => Date.now(), token: randomUUID, sleep: ms => new Promise(r => setTimeout(r, ms)) });
}
