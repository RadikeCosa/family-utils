import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clothingLevel, clothingSummary, forecastDates, localTime, precipitationEpisodes, rainSummary, remainingHours, summarize, windLevel } from "./rules.ts";
import { fetchForecast, normalizeForecast } from "./provider.ts";
import type { WeatherHour } from "./types.ts";
const tz = "America/Argentina/Salta";
const hour = (i: number, overrides: Partial<WeatherHour> = {}): WeatherHour => ({ time: Date.parse("2026-11-01T03:00:00Z") / 1000 + i * 3600, temperature: 20, apparent: 20, probability: 0, precipitation: 0, wind: 0, gusts: 0, pressureMsl: null, ...overrides });
const raw = JSON.parse(readFileSync(new URL("../../../tests/fixtures/weather/neuquen-history-unix.json", import.meta.url), "utf8"));
function realDay(day: string) {
  const indexes: number[] = raw.hourly.time.flatMap((t: number, i: number) => localTime(t, raw.timezone).date === day ? [i] : []);
  return normalizeForecast({ ...raw, hourly: Object.fromEntries(Object.entries(raw.hourly).map(([k, v]) => [k, indexes.map(i => (v as unknown[])[i])])) });
}
test("rain episodes bridge one dry hour, separate two, never include trailing dry hours", () => {
  const hours = Array.from({ length: 9 }, (_, i) => hour(i, { probability: [60, 0, 60, 0, 0, 50, 0, 0, 0][i] }));
  const episodes = precipitationEpisodes(hours);
  assert.equal(episodes.length, 2); assert.equal(episodes[0].intermittent, true);
  assert.equal(episodes[0].end, hour(3).time); assert.equal(episodes[1].end, hour(6).time);
});
test("rain low probability with mm and absent probability use explicit non-contradictory messages", () => {
  assert.match(rainSummary([hour(1, { precipitation: 0.1, probability: 10 })], tz).messages[0], /aunque la probabilidad informada es baja/);
  assert.match(rainSummary([hour(1, { precipitation: 0.1, probability: null })], tz).messages[0], /probabilidad no disponible/);
  const dry = rainSummary([hour(1, { probability: null })], tz);
  assert.equal(dry.probability, null); assert.match(dry.messages[0], /Sin precipitación prevista/);
  assert.match(rainSummary([hour(1, { probability: null, precipitation: null })], tz).messages[0], /Sin datos suficientes/);
});
test("midnight episode stays continuous while daily amounts only include selected hours", () => {
  const hours = [hour(23, { probability: 60, precipitation: 1 }), hour(24, { probability: 60, precipitation: 2 })];
  const summary = rainSummary(hours.slice(0, 1), tz, hours);
  assert.match(summary.messages[0], /día siguiente/); assert.equal(summary.amount, 1);
});
test("remaining hours retain current interval and exclude elapsed rain and gusts", () => {
  const hours = [hour(0, { probability: 100, gusts: 90 }), hour(1), hour(2)];
  const left = remainingHours(hours, hour(1).time + 1);
  assert.equal(left.length, 2); assert.equal(summarize(left, tz).wind.level, 0); assert.equal(summarize(left, tz).rain.probability, 0);
});
test("wind distinct thresholds and missing data", () => {
  assert.equal(windLevel({ wind: 24.9, gusts: 39.9 }), 0);
  assert.equal(windLevel({ wind: 25, gusts: 0 }), 1);
  assert.equal(windLevel({ wind: 0, gusts: 40 }), 1);
  assert.equal(windLevel({ wind: 40, gusts: 0 }), 2);
  assert.equal(windLevel({ wind: null, gusts: 60 }), 2);
  assert.equal(windLevel({ wind: null, gusts: 0 }), null);
});
test("clothing half-open boundaries, median, heat and madrugada", () => {
  assert.deepEqual([9.9, 10, 17.9, 18, 22.9, 23].map(clothingLevel), [3, 2, 2, 1, 1, 0]);
  const hours = Array.from({ length: 24 }, (_, i) => hour(i, { apparent: i < 6 ? 8 : i < 12 ? 18 : i < 20 ? (i === 12 ? 20 : 33) : 12 }));
  const s = clothingSummary(hours, tz);
  assert.equal(s.bands[0].label, "Esta madrugada"); assert.equal(s.bands[2].value, 33);
  assert.ok(s.bands[2].additions.some(m => m.includes("Calor fuerte")));
  assert.ok(s.bands[2].additions.some(m => m.includes("capa")));
  assert.ok(s.changes.some(m => m.includes("Manga corta por la tarde; llevá abrigo para volver de noche")));
  assert.equal(clothingSummary(remainingHours(hours, hour(6).time), tz).bands[0].label, "Mañana");
});
test("recorded real warm afternoon justifies fixed median instead of minimum", () => {
  const d = realDay("2026-10-28"), band = clothingSummary(d.hours, d.timezone).bands.find(b => b.label === "Tarde")!;
  assert.equal(band.min, 20.1); assert.equal(band.level, 0); assert.ok(band.value >= 23);
  assert.ok(band.additions.some(m => m.includes("Sumá una capa")));
});
test("recorded real day has two precipitation episodes and wind fixture crosses thresholds", () => {
  const rain = realDay("2026-10-02"); assert.ok(precipitationEpisodes(rain.hours).length >= 2);
  assert.ok(realDay("2026-10-02").hours.some(h => windLevel(h) === 2));
});
test("normalization rejects invalid units, null is never interpreted as zero; optional probability", () => {
  const sample = JSON.parse(readFileSync(new URL("../../../tests/fixtures/weather/neuquen-live-unix.json", import.meta.url), "utf8"));
  assert.equal(normalizeForecast(sample).hours.length, 168);
  sample.hourly.precipitation_probability = [];
  assert.equal(normalizeForecast(sample).hours[0].probability, null);
  sample.hourly.precipitation_probability = null;
  assert.equal(normalizeForecast(sample).hours[0].probability, null);
  sample.hourly.temperature_2m[0] = null;
  assert.equal(normalizeForecast(sample).hours[0].temperature, null);
  sample.hourly_units.wind_speed_10m = "m/s";
  assert.throws(() => normalizeForecast(sample));
});
test("local day follows chosen timezone including DST, not host timezone", () => {
  const t = Date.parse("2026-11-01T04:30:00Z") / 1000;
  assert.equal(localTime(t, "America/Los_Angeles").date, "2026-10-31");
  assert.equal(localTime(t, tz).hour, 1);
});

test("eight cached days preserve seven visible days across midnight without a new provider call", () => {
  const hours = Array.from({ length: 192 }, (_, i) => hour(i));
  assert.equal(forecastDates(hours, hour(23).time + 1800, tz).length, 7);
  const after = forecastDates(hours, hour(24).time, tz);
  assert.equal(after.length, 7); assert.equal(after[0], "2026-11-02"); assert.equal(after.at(-1), "2026-11-08");
});
test("multi-day episodes label their actual end date", () => {
  const hours = Array.from({ length: 60 }, (_, i) => hour(i, { probability: 80 }));
  const result = rainSummary(hours.slice(24, 48), tz, hours);
  assert.match(result.messages[0], /del 01\/11/); assert.match(result.messages[0], /del 03\/11/);
});

test("small positive millimeters without probability are never described as absent", () => {
  const summary = rainSummary([hour(1, { probability: null, precipitation: 0.04 })], tz);
  assert.match(summary.messages[0], /cantidades pequeñas/);
  assert.equal(summary.messages.some(m => m.startsWith("Sin precipitación")), false);
});
test("provider rejects an otherwise valid archived response instead of overwriting current cache", async () => {
  const saved = globalThis.fetch;
  const archived = JSON.parse(readFileSync(new URL("../../../tests/fixtures/weather/neuquen-live-unix.json", import.meta.url), "utf8"));
  archived.hourly.time = archived.hourly.time.map((_: unknown, i: number) => 946684800 + i * 3600);
  let requested: URL | undefined;
  globalThis.fetch = async (input) => { requested = new URL(String(input)); return new Response(JSON.stringify(archived), { headers: { "Content-Type": "application/json" } }); };
  try {
    await assert.rejects(fetchForecast({ id: 3843123, name: "Neuquén", province: "Neuquén", country: "Argentina", countryCode: "AR", latitude: -38.95, longitude: -68.05, timezone: tz }), /current hour/);
    assert.equal(requested!.searchParams.get("forecast_days"), "8");
    assert.ok(requested!.searchParams.get("hourly")!.split(",").includes("pressure_msl"));
    assert.equal(requested!.searchParams.get("wind_speed_unit"), "kmh");
    for (const key of Object.keys(archived.hourly)) archived.hourly[key] = archived.hourly[key].slice(0, 24);
    const current = Math.floor(Date.now() / 3600_000) * 3600;
    archived.hourly.time = Array.from({ length: 24 }, (_, i) => current - (23 - i) * 3600);
    await assert.rejects(fetchForecast({ id: 3843123, name: "Neuquén", province: "Neuquén", country: "Argentina", countryCode: "AR", latitude: -38.95, longitude: -68.05, timezone: tz }), /seven visible days/);
  } finally { globalThis.fetch = saved; }
});

import { pressureReading, pressureStates, pressureSummary } from "./pressure.ts";
test("pressure rounds the displayed value before classifying, with useful meteorological range descriptions", () => {
  for (const [raw, value, state] of [[1009.94,1009.9,"low"],[1009.96,1010,"normal"],[1010,1010,"normal"],[1020,1020,"normal"],[1020.04,1020,"normal"],[1020.06,1020.1,"high"]] as const) {
    const reading = pressureReading(raw)!;
    assert.equal(reading.value, value); assert.equal(reading.state, state);
    assert.equal(reading.label, pressureStates[state].label);
  }
  assert.equal(pressureReading(1009.96)!.text, "1.010,0 hPa");
  assert.equal(pressureStates.low.description, "Menos de 1010 hPa en nuestra escala de referencia.");
  assert.equal(pressureStates.normal.description, "Entre 1010 y 1020 hPa en nuestra escala de referencia.");
  assert.equal(pressureStates.high.description, "Más de 1020 hPa en nuestra escala de referencia.");
  for (const raw of [undefined,null,NaN,Infinity,-Infinity,0,-1,"1015"]) assert.equal(pressureReading(raw), null);
});
test("pressure today uses current hour and remaining range, counts missing hours without substitution", () => {
  const hours = Array.from({length:24},(_,i)=>hour(i,{pressureMsl:i < 12 ? 990 : 1010+i}));
  const now = hour(12).time+1800;
  let result = pressureSummary(hours,"2026-11-01",tz,now);
  assert.equal(result.reading!.value,1022); assert.equal(result.min!.value,1022); assert.equal(result.max!.value,1033);
  assert.equal(result.expected,12); assert.equal(result.available,12); assert.equal(result.partial,false);
  hours[12].pressureMsl=null;
  result=pressureSummary(hours,"2026-11-01",tz,now);
  assert.equal(result.reading,null); assert.equal(result.min!.value,1023); assert.equal(result.available,11); assert.equal(result.partial,true);
  const missing=pressureSummary(hours.filter(h=>h.time!==hour(13).time),"2026-11-01",tz,now);
  assert.equal(missing.expected,12); assert.equal(missing.available,10);
  const empty=pressureSummary([],"2026-11-01",tz,now);
  assert.equal(empty.available,0); assert.equal(empty.partial,false); assert.equal(empty.reading,null);
  assert.equal(pressureSummary(hours,"2026-11-01",tz,hour(23).time+3599).expected,1);
  assert.equal(pressureSummary(hours,"2026-11-02",tz,hour(24).time).expected,24);
});
test("future pressure median uses original values then rounds, including even and odd partial coverage", () => {
  const hours=[hour(0,{pressureMsl:1009.94}),hour(1,{pressureMsl:1009.98})];
  const summary=pressureSummary(hours,"2026-11-01",tz,hour(-1).time);
  assert.equal(summary.reading!.value,1010); assert.equal(summary.reading!.state,"normal"); assert.equal(summary.partial,true);
  hours.push(hour(2,{pressureMsl:1025}));
  assert.equal(pressureSummary(hours,"2026-11-01",tz,hour(-1).time).reading!.value,1010);
});
test("pressure coverage follows local civil day including DST", () => {
  const summary=pressureSummary([],"2026-03-08","America/New_York",Date.parse("2026-03-07T12:00Z")/1000);
  assert.equal(summary.expected,23);
});
test("optional pressure requests hPa but malformed pressure only degrades pressure", () => {
  const sample=JSON.parse(readFileSync(new URL("../../../tests/fixtures/weather/neuquen-live-unix.json",import.meta.url),"utf8"));
  sample.hourly_units.pressure_msl="hPa";
  sample.hourly.pressure_msl=sample.hourly.time.map(()=>1015.2);
  sample.hourly.pressure_msl.splice(0,6,null,"bad",-1,0,Infinity,NaN);
  const forecast=normalizeForecast(sample);
  assert.deepEqual(forecast.hours.slice(0,6).map(h=>h.pressureMsl),[null,null,null,null,null,null]);
  assert.equal(forecast.hours[6].pressureMsl,1015.2);
  assert.equal(forecast.hours[0].temperature,sample.hourly.temperature_2m[0]);
  for (const malformed of [undefined,[],[1015],"bad",null]) {
    sample.hourly.pressure_msl=malformed;
    assert.ok(normalizeForecast(sample).hours.every(h=>h.pressureMsl===null));
  }
  sample.hourly.pressure_msl=sample.hourly.time.map(()=>1015);
  sample.hourly_units.pressure_msl="Pa";
  assert.ok(normalizeForecast(sample).hours.every(h=>h.pressureMsl===null));
  delete sample.hourly.pressure_msl;
  assert.equal(normalizeForecast(sample).hours[0].pressureMsl,null);
});
