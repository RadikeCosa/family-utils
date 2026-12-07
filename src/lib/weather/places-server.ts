import { getPool } from "@/db";
import type { MemberContext } from "@/lib/auth/context";
import type { PoolClient } from "pg";
import { NEUQUEN_ID } from "./config";
import { MAX_PLACES, normalizedText, parsePlace, placeId, searchText } from "./places";
import type { WeatherPlace } from "./types";
export class WeatherError extends Error { constructor(message: string, public status = 400) { super(message); } }
export async function selectedPlace(actor: MemberContext) {
  const { rows: [row] } = await getPool().query("SELECT place_id FROM weather_preferences WHERE member_id=$1 AND family_id=$2", [actor.memberId, actor.familyId]);
  return row?.place_id ?? NEUQUEN_ID;
}
export async function familyPlaces(actor: MemberContext) {
  const { rows } = await getPool().query('SELECT p.id,p.name,p.province,p.country,p.country_code AS "countryCode",p.latitude::float8,p.longitude::float8,p.timezone FROM weather_family_places f JOIN weather_places p ON p.id=f.place_id WHERE f.family_id=$1 ORDER BY (p.id=3843123) DESC,p.name,p.id', [actor.familyId]);
  return { places: rows as WeatherPlace[], selectedId: await selectedPlace(actor), canRemove: actor.role === "administrator", maximum: MAX_PLACES };
}
async function familyTransaction<T>(actor: MemberContext, operation: (client: PoolClient, role: string) => Promise<T>) {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM families WHERE id=$1 FOR UPDATE", [actor.familyId]);
    const { rows: [member] } = await client.query("SELECT role FROM members WHERE id=$1 AND family_id=$2 AND archived_at IS NULL FOR SHARE", [actor.memberId, actor.familyId]);
    if (!member) throw new WeatherError("Ingresá a tu familia.", 403);
    const result = await operation(client, member.role); await client.query("COMMIT"); return result;
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
}
export async function addFamilyPlace(actor: MemberContext, value: unknown) {
  const id = placeId(value);
  // Only canonical, server-obtained catalog rows are accepted; never client coordinates.
  if (!(await getPool().query("SELECT 1 FROM weather_places WHERE id=$1", [id])).rowCount) throw new WeatherError("Buscá y elegí una ciudad de la lista.");
  await familyTransaction(actor, async client => {
    const { rows } = await client.query("SELECT place_id FROM weather_family_places WHERE family_id=$1", [actor.familyId]);
    if (!rows.some(p => p.place_id === id)) {
      if (rows.length >= MAX_PLACES) throw new WeatherError("La familia ya tiene 20 lugares. Un administrador puede quitar uno.", 409);
      await client.query("INSERT INTO weather_family_places(family_id,place_id) VALUES($1,$2) ON CONFLICT DO NOTHING", [actor.familyId, id]);
    }
    await client.query("INSERT INTO weather_preferences(member_id,family_id,place_id) VALUES($1,$2,$3) ON CONFLICT(member_id) DO UPDATE SET place_id=$3", [actor.memberId, actor.familyId, id]);
  });
  return familyPlaces(actor);
}
export async function selectFamilyPlace(actor: MemberContext, value: unknown) {
  const id = placeId(value);
  await familyTransaction(actor, async client => {
    const { rowCount } = await client.query("SELECT 1 FROM weather_family_places WHERE family_id=$1 AND place_id=$2", [actor.familyId, id]);
    if (!rowCount) throw new WeatherError("Ese lugar no está en tu familia.", 404);
    await client.query("INSERT INTO weather_preferences(member_id,family_id,place_id) VALUES($1,$2,$3) ON CONFLICT(member_id) DO UPDATE SET place_id=$3", [actor.memberId, actor.familyId, id]);
  });
  return familyPlaces(actor);
}
export async function removeFamilyPlace(actor: MemberContext, value: unknown) {
  const id = placeId(value);
  await familyTransaction(actor, async (client, role) => {
    if (role !== "administrator") throw new WeatherError("Solo administradores pueden quitar lugares.", 403);
    if (id === NEUQUEN_ID) throw new WeatherError("Neuquén siempre queda disponible.", 409);
    await client.query("DELETE FROM weather_family_places WHERE family_id=$1 AND place_id=$2", [actor.familyId, id]);
    // Composite FK deletes affected preferences: readers fall back to seeded Neuquén.
  });
  return familyPlaces(actor);
}
export async function searchPlaces(actor: MemberContext, input: unknown, countryCode?: string) {
  const text = searchText(input), key = `${countryCode ?? "*"}:${normalizedText(text)}`;
  if (countryCode && !/^[A-Z]{2}$/.test(countryCode)) throw new WeatherError("País inválido.");
  const pool = getPool();
  const { rows: [cached] } = await pool.query("SELECT places FROM weather_search_cache WHERE key=$1 AND fetched_at > now()-interval '24 hours'", [key]);
  if (cached) return { places: cached.places as WeatherPlace[], truncated: cached.places.length >= 100 };
  const { rows: [limit] } = await pool.query(`INSERT INTO weather_search_limits(member_id,attempts) VALUES($1,1) ON CONFLICT(member_id) DO UPDATE SET
    attempts=CASE WHEN weather_search_limits.window_started_at <= now()-interval '1 minute' THEN 1 ELSE weather_search_limits.attempts+1 END,
    window_started_at=CASE WHEN weather_search_limits.window_started_at <= now()-interval '1 minute' THEN now() ELSE weather_search_limits.window_started_at END RETURNING attempts`, [actor.memberId]);
  if (limit.attempts > 20) throw new WeatherError("Esperá un minuto antes de volver a buscar.", 429);
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.search = new URLSearchParams({ name: text, language: "es", count: "100", ...(countryCode ? { countryCode } : {}) }).toString();
  let places: WeatherPlace[];
  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error();
    const result = await response.json();
    if (result.error || (result.results !== undefined && !Array.isArray(result.results)) || result.results?.length > 100) throw new Error();
    places = (result.results ?? []).map(parsePlace);
  } catch { throw new WeatherError("No pudimos buscar lugares. Conservamos tu ubicación anterior.", 503); }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const p of places) await client.query("INSERT INTO weather_places(id,name,province,country,country_code,latitude,longitude,timezone) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(id) DO NOTHING", [p.id, p.name, p.province, p.country, p.countryCode, p.latitude, p.longitude, p.timezone]);
    await client.query("INSERT INTO weather_search_cache(key,places) VALUES($1,$2::jsonb) ON CONFLICT(key) DO UPDATE SET places=$2::jsonb,fetched_at=now()", [key, JSON.stringify(places)]);
    await client.query("DELETE FROM weather_search_cache WHERE key IN (SELECT key FROM weather_search_cache WHERE fetched_at < now()-interval '30 days' LIMIT 50)");
    await client.query("COMMIT");
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
  return { places, truncated: places.length >= 100 };
}
