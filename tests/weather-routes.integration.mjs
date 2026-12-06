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
  const pool = new pg.Pool({ connectionString }), users = [], families = [], servers = [], placeIds = [];
  const start = async (port, enabled, geo = "true") => {
    const origin = `http://localhost:${port}`;
    const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { env: { ...process.env, NODE_ENV: "production", DATABASE_URL: connectionString, BETTER_AUTH_URL: origin, BETTER_AUTH_SECRET: "weather-test-only-secret-at-least-32-characters", CODE_PEPPER: "weather-test-only-pepper-at-least-32-characters", WEATHER_ENABLED: enabled, WEATHER_GEOLOCATION_ENABLED: geo, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: "ignore" }); servers.push(server);
    for (let i = 0; i < 150; i++) { try { if ((await fetch(`${origin}/acceso`)).status === 200) return origin; } catch {} await delay(100); }
    throw new Error("Weather test server did not start");
  };
  try {
    const port = Number(process.env.WEATHER_ROUTE_TEST_PORT ?? 3397);
    const origin = await start(port, "true"), disabled = await start(port + 1, "false"), noGeo = await start(port + 2, "true", "false");
    assert.equal((await fetch(`${noGeo}/api/weather/resolve`, { method: "POST" })).status, 404);
    assert.equal((await fetch(`${origin}/api/weather/resolve`, { method: "POST" })).status, 401);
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
    async function actorFor(familyId, role = "member") {
      const response = await fetch(`${origin}/api/access/prepare`, { method: "POST", headers: { Origin: origin, "x-forwarded-for": `192.0.2.${170 + users.length}` } }); assert.equal(response.status, 200);
      const c = response.headers.getSetCookie().map(x => x.split(";", 1)[0]).join("; ");
      const session = await fetch(`${origin}/api/auth/get-session`, { headers: { Cookie: c } }).then(r => r.json()); users.push(session.user.id);
      const { rows: [m] } = await pool.query("insert into members(family_id,name,role) values($1,'Weather tester',$2) returning id", [familyId, role]);
      await pool.query("insert into member_devices(member_id,auth_user_id) values($1,$2)", [m.id, session.user.id]); return { cookie: c, id: m.id };
    }
    const peer = await actorFor(family.id);
    const { rows: [otherFamily] } = await pool.query("insert into families(name) values('Other weather fixture') returning id"); families.push(otherFamily.id);
    const outsider = await actorFor(otherFamily.id);
    async function req(who, path, method = "GET", body, originHeader = origin) {
      const r = await fetch(`${origin}/api/weather/${path}`, { method, headers: { Cookie: who.cookie, Origin: originHeader, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
      return { status: r.status, value: await r.json() };
    }
    const owner = { cookie, id: member.id };
    assert.deepEqual((await req(owner, "places")).value.places.map(p => p.id), [3843123,3862883,3860259], "new-family trigger seeds all three defaults");
    assert.equal((await req(owner, "selection", "PUT", { placeId: 3862883 })).value.selectedId, 3862883);
    assert.equal((await req(peer, "places")).value.selectedId, 3843123, "default place selections remain personal");
    assert.equal((await req(peer, "selection", "PUT", { placeId: 3862883 })).value.selectedId, 3862883);
    assert.equal((await req(owner, "places", "DELETE", { placeId: 3862883 })).status, 200);
    assert.equal((await req(peer, "places")).value.selectedId, 3843123, "removing a default place restores Neuquén");
    assert.equal((await req(owner, "places", "POST", { placeId: 3862883 })).status, 200);
    assert.equal((await req(owner, "selection", "PUT", { placeId: 3843123 })).value.selectedId, 3843123);
    for (let n = 0; n < 21; n++) {
      const id = 1900000000 + n; placeIds.push(id);
      await pool.query("insert into weather_places(id,name,province,country,country_code,latitude,longitude,timezone) values($1,$2,'Fixture province','Fixture country','AR',-38,-68,'America/Argentina/Salta')", [id, `Fixture city ${n}`]);
    }
    const id = placeIds[0];
    assert.equal((await req(owner, "places", "POST", { placeId: "invalid" })).status, 400);
    assert.equal((await req(owner, "places", "POST", { placeId: id }, "https://foreign.invalid")).status, 403);
    assert.equal((await req(owner, "places", "POST", { placeId: id })).value.selectedId, id);
    assert.equal((await req(peer, "places")).value.selectedId, 3843123, "selection is personal");
    assert.equal((await req(outsider, "selection", "PUT", { placeId: id })).status, 404);
    assert.equal((await req(peer, "selection", "PUT", { placeId: id })).value.selectedId, id);
    assert.equal((await req(peer, "places")).value.selectedId, id, "selection is stored on member, not browser");
    assert.equal((await req(peer, "places", "DELETE", { placeId: id })).status, 403);
    assert.equal((await req(owner, "places", "DELETE", { placeId: 3843123 })).status, 409);
    await pool.query("insert into weather_cache(key,place_id,payload,fetched_at) values($1,$2,$3,now())", [`open-meteo:v1:${id}`, id, JSON.stringify(forecast)]);
    assert.equal((await req(owner, "places", "DELETE", { placeId: id })).value.selectedId, 3843123);
    assert.equal((await req(peer, "places")).value.selectedId, 3843123);
    assert.equal((await pool.query("select key from weather_cache where place_id=$1", [id])).rowCount, 1, "removing family link retains shared cache");
    const adds = await Promise.all(placeIds.map(placeId => req(owner, "places", "POST", { placeId })));
    assert.equal(adds.filter(r => r.status === 200).length, 17); assert.equal(adds.filter(r => r.status === 409).length, 4);
    const list = (await req(owner, "places")).value; assert.equal(list.places.length, 20);
    const linkedId = list.places.find(p => p.id !== 3843123).id;
    assert.equal((await req(owner, "places", "POST", { placeId: linkedId })).status, 200, "duplicate allowed at maximum without increasing count");
    assert.equal((await req(owner, "selection", "PUT", { placeId: 3843123 })).value.selectedId, 3843123);
    const page = await fetch(`${origin}/clima`, { headers: { Cookie: cookie } });
    assert.match(page.headers.get("content-security-policy"), /connect-src 'self' https:\/\/api.bigdatacloud.net/);
    const city = { id: linkedId, name: "Fixture city", province: "Fixture province", country: "Fixture country", countryCode: "AR", latitude: -38, longitude: -68, timezone: "America/Argentina/Salta" };
    await pool.query("insert into weather_search_cache(key,places) values('AR:fixture city',$1) on conflict(key) do update set places=$1,fetched_at=now()", [JSON.stringify([city])]);
    assert.equal((await req(owner, "resolve", "POST", { name: city.name, province: city.province, countryCode: "AR" })).value.matchId, linkedId);
    assert.equal((await req(owner, "resolve", "POST", { name: city.name, province: "Different province", countryCode: "AR" })).value.matchId, null);
    assert.equal((await req(owner, "resolve", "POST", { name: city.name, province: city.province, countryCode: "AR", latitude: -38 })).status, 400);
    assert.equal((await req(owner, "search?q=ab")).status, 400);
    await pool.query("insert into weather_search_limits(member_id,attempts) values($1,20) on conflict(member_id) do update set attempts=20,window_started_at=now()", [member.id]);
    assert.equal((await req(owner, "search?q=uncached-weather-limit-fixture")).status, 429);
    await pool.query("insert into weather_search_cache(key,places) values('*:weather cached fixture','[]') on conflict(key) do update set fetched_at=now()");
    assert.equal((await req(owner, "search?q=weather%20cached%20fixture")).status, 200, "cached search bypasses provider quota");
    await pool.query("update members set archived_at=now() where id=$1", [member.id]);
    assert.equal((await get()).status, 401);
  } finally {
    for (const s of servers) {
      if (s.exitCode !== null || s.signalCode !== null) continue;
      const done = new Promise(r => s.once("exit", r)); s.kill("SIGTERM");
      await Promise.race([done, delay(3000)]);
      if (s.exitCode === null && s.signalCode === null) { s.kill("SIGKILL"); await done; }
    }
    await pool.query("delete from weather_cache where key='open-meteo:v1:3843123'");
    for (const id of families) await pool.query("delete from families where id=$1", [id]);
    for (const id of users) await pool.query('delete from "user" where id=$1', [id]);
    await pool.query("delete from weather_cache where place_id=ANY($1::int[])", [placeIds]);
    await pool.query("delete from weather_places where id=ANY($1::int[])", [placeIds]);
    await pool.query("delete from weather_search_cache where key='*:weather cached fixture'");
    await pool.query("delete from weather_search_cache where key='AR:fixture city'");
    await pool.end();
  }
});
