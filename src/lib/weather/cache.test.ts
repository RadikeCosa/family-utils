import test from "node:test";
import assert from "node:assert/strict";
import { cachedResult, FRESH_MS, FALLBACK_MS, loadForecast, type CacheEntry, type ForecastStore } from "./cache.ts";
import type { Forecast, WeatherPlace } from "./types.ts";
const now = Date.parse("2026-12-05T12:00:00Z");
const place: WeatherPlace = { id: 3843123, name: "Neuquén", province: "Neuquén", country: "Argentina", countryCode: "AR", latitude: -38.95, longitude: -68.05, timezone: "America/Argentina/Salta" };
const payload: Forecast = { timezone: place.timezone, hours: [{ time: now / 1000, temperature: 20, apparent: 20, wind: 0, gusts: 0, pressureMsl: null, probability: 0, precipitation: 0 }] };
function memory(entry: CacheEntry | null = null) {
  let current = entry, owner: string | null = null;
  const store: ForecastStore = {
    async read() { return current; },
    async acquire(_key, _id, token) { if (owner || (current?.retryAt && current.retryAt.getTime() > now)) return false; owner = token; return true; },
    async success(_key, token, value) { if (token === owner) { current = { payload: value, fetchedAt: new Date(now), retryAt: null }; owner = null; } },
    async failure(_key, token) { if (token === owner) { current = { payload: current?.payload ?? null, fetchedAt: current?.fetchedAt ?? null, retryAt: new Date(now + 300_000) }; owner = null; } },
  };
  return store;
}
const deps = () => { let clock = now; return { now: () => clock, token: () => crypto.randomUUID(), sleep: async (ms: number) => { clock += ms; await new Promise(r => setTimeout(r, 1)); } }; };
test("fresh cache avoids provider; expired first request waits for new response", async () => {
  let calls = 0;
  const fetcher = async () => { calls++; return payload; };
  const fresh = await loadForecast(place, memory({ payload, fetchedAt: new Date(now - 1000), retryAt: null }), fetcher, deps());
  assert.equal(fresh.stale, false); assert.equal(calls, 0);
  const result = await loadForecast(place, memory({ payload, fetchedAt: new Date(now - FRESH_MS), retryAt: null }), fetcher, deps());
  assert.equal(calls, 1); assert.equal(result.fetchedAt, new Date(now).toISOString());
});
test("all provider failures including abort and 429 preserve last successful timestamp and throttle retry", async () => {
  for (const error of [new Error("429"), new DOMException("timeout", "TimeoutError"), new Error("invalid response")]) {
    let calls = 0;
    const store = memory({ payload, fetchedAt: new Date(now - FRESH_MS), retryAt: null });
    const fetcher = async () => { calls++; throw error; };
    const a = await loadForecast(place, store, fetcher, deps()), b = await loadForecast(place, store, fetcher, deps());
    assert.equal(a.stale, true); assert.equal(b.forecast, payload); assert.equal(calls, 1); assert.equal(a.fetchedAt, new Date(now - FRESH_MS).toISOString());
  }
});
test("fallback expires after 24h or exhausted coverage and missing cache is unavailable", async () => {
  assert.equal(cachedResult(place, { payload, fetchedAt: new Date(now - FALLBACK_MS - 1), retryAt: null }, now).forecast, null);
  assert.equal(cachedResult(place, { payload, fetchedAt: new Date(now - 1), retryAt: null }, now + 3600_000).forecast, null);
  const result = await loadForecast(place, memory(), async () => { throw Error(); }, deps());
  assert.equal(result.forecast, null);
});
test("concurrent callers share a single fetch and wait for its result", async () => {
  const store = memory(); let calls = 0;
  const fetcher = async () => { calls++; await new Promise(r => setTimeout(r, 10)); return payload; };
  const results = await Promise.all(Array.from({ length: 8 }, () => loadForecast(place, store, fetcher, deps())));
  assert.equal(calls, 1); assert.ok(results.every(r => r.forecast === payload));
});
test("waiters stop after five seconds when another process never finishes", async () => {
  const store = memory({ payload, fetchedAt: new Date(now - FRESH_MS), retryAt: null });
  await store.acquire("key", place.id, "other");
  const result = await loadForecast(place, store, async () => { throw Error("must not fetch"); }, deps());
  assert.equal(result.stale, true); assert.equal(result.forecast, payload);
});

test("fresh legacy payload upgrades pressure once and concurrent readers wait for the renewed forecast", async () => {
  const legacy = structuredClone(payload);
  Reflect.deleteProperty(legacy.hours[0], "pressureMsl");
  const updated = structuredClone(payload); updated.hours[0].pressureMsl = 1015.4;
  const store = memory({payload:legacy,fetchedAt:new Date(now-1000),retryAt:null});
  let calls=0;
  const fetcher=async()=>{calls++;await new Promise(r=>setTimeout(r,10));return updated;};
  const results=await Promise.all(Array.from({length:8},()=>loadForecast(place,store,fetcher,deps())));
  assert.equal(calls,1); assert.ok(results.every(r=>r.forecast?.hours[0].pressureMsl===1015.4));
  await loadForecast(place,store,fetcher,deps()); assert.equal(calls,1);
});
test("legacy pressure upgrade failure preserves the fresh forecast and throttles retries", async () => {
  const legacy=structuredClone(payload); Reflect.deleteProperty(legacy.hours[0],"pressureMsl");
  const store=memory({payload:legacy,fetchedAt:new Date(now-1000),retryAt:null});
  let calls=0;
  const fetcher=async()=>{calls++;throw Error("provider unavailable");};
  const first=await loadForecast(place,store,fetcher,deps());
  const second=await loadForecast(place,store,fetcher,deps());
  assert.equal(first.forecast,legacy); assert.equal(second.forecast,legacy);
  assert.equal(first.fetchedAt,new Date(now-1000).toISOString()); assert.equal(calls,1);
});
test("explicitly missing pressure in a new payload does not cause continuous provider refreshes", async () => {
  let calls=0;
  const store=memory({payload,fetchedAt:new Date(now-1000),retryAt:null});
  await loadForecast(place,store,async()=>{calls++;return payload;},deps());
  assert.equal(calls,0);
});
