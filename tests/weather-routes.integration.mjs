import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import pg from "pg";
import { normalizeForecast } from "../src/lib/weather/provider.ts";
const connectionString = process.env.FAMILY_UTILS_TEST_DATABASE_URL;
if (!connectionString) throw new Error("Weather routes require isolated PostgreSQL");
const dbURL = new URL(connectionString);
if (!["localhost", "127.0.0.1"].includes(dbURL.hostname) || dbURL.pathname !== "/champions_test") throw new Error("Weather routes require local champions_test");
const delay = ms => new Promise(r => setTimeout(r, ms));
test("weather real routes: flag, membership, persisted cache and stale fallback", { timeout: 120000 }, async () => {
  const pool = new pg.Pool({ connectionString }), users = [], families = [], servers = [];
  const start = async (port, enabled) => {
    const origin = `http://localhost:${port}`;
    const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { env: { ...process.env, NODE_ENV: "production", DATABASE_URL: connectionString, BETTER_AUTH_URL: origin, BETTER_AUTH_SECRET: "weather-test-only-secret-at-least-32-characters", CODE_PEPPER: "weather-test-only-pepper-at-least-32-characters", WEATHER_ENABLED: enabled, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: "ignore" }); servers.push(server);
    for (let i = 0; i < 150; i++) { try { if ((await fetch(`${origin}/acceso`)).status === 200) return origin; } catch {} await delay(100); }
    throw new Error("Weather test server did not start");
  };
  try {
    const origin = await start(3397, "true"), disabled = await start(3398, "false");
    assert.equal((await fetch(`${disabled}/api/weather`)).status, 404);
    assert.equal((await fetch(`${disabled}/clima`)).status, 404);
    assert.equal((await fetch(`${origin}/api/weather`)).status, 401);
    assert.match((await fetch(`${origin}/clima`, { redirect: "manual" })).headers.get("location"), /acceso/);
    const prep = await fetch(`${origin}/api/access/prepare`, { method: "POST", headers: { Origin: origin, "x-forwarded-for": "192.0.2.167" } }); assert.equal(prep.status, 200);
    const cookie = prep.headers.getSetCookie().map(c => c.split(";", 1)[0]).join("; ");
    const session = await fetch(`${origin}/api/auth/get-session`, { headers: { Cookie: cookie } }).then(r => r.json()); users.push(session.user.id);
    const { rows: [family] } = await pool.query("insert into families(name) values('Weather fixture') returning id"); families.push(family.id);
    const { rows: [member] } = await pool.query("insert into members(family_id,name,role) values($1,'Alex','administrator') returning id", [family.id]);
    await pool.query("insert into member_devices(member_id,auth_user_id) values($1,$2)", [member.id, session.user.id]);
    const forecast = normalizeForecast(JSON.parse(readFileSync(new URL("./fixtures/weather/neuquen-live-unix.json", import.meta.url), "utf8")));
    // Synthetic clock alignment only: recorded numeric weather values remain unchanged.
    const delta = Math.floor(Date.now() / 3600000) * 3600 - forecast.hours[0].time;
    forecast.hours.forEach(h => h.time += delta);
    await pool.query("insert into weather_cache(key,place_id,payload,fetched_at) values('open-meteo:v1:3843123',3843123,$1::jsonb,now()) on conflict(key) do update set payload=$1::jsonb,fetched_at=now(),lease_token=NULL,lease_until=NULL,retry_at=NULL", [JSON.stringify(forecast)]);
    const get = () => fetch(`${origin}/api/weather`, { headers: { Cookie: cookie } });
    const response = await get(); assert.equal(response.status, 200); assert.match(response.headers.get("cache-control"), /no-store/);
    const data = await response.json(); assert.equal(data.place.id, 3843123); assert.equal(data.stale, false); assert.equal(data.forecast.hours.length, 168);
    await pool.query("update weather_cache set fetched_at=now()-interval '4 hours',retry_at=now()+interval '5 minutes' where key='open-meteo:v1:3843123'");
    assert.equal((await get().then(r => r.json())).stale, true);
    await pool.query("update weather_cache set fetched_at=now()-interval '25 hours' where key='open-meteo:v1:3843123'");
    assert.equal((await get().then(r => r.json())).forecast, null);
    await pool.query("update members set archived_at=now() where id=$1", [member.id]);
    assert.equal((await get()).status, 401);
  } finally {
    for (const s of servers) { const done = new Promise(r => s.once("exit", r)); s.kill("SIGTERM"); await done; }
    await pool.query("delete from weather_cache where key='open-meteo:v1:3843123'");
    for (const id of families) await pool.query("delete from families where id=$1", [id]);
    for (const id of users) await pool.query('delete from "user" where id=$1', [id]);
    await pool.end();
  }
});
