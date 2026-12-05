import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { localityPayload, strictLocalityMatch } from "./geolocation.ts";
import { parsePlace } from "./places.ts";
import { weatherGeolocationEnabled } from "./config.ts";
const cases = JSON.parse(readFileSync(new URL("../../../tests/fixtures/weather/argentina-catalog.json", import.meta.url), "utf8")).cases;
test("only locality labels leave the client; GPS and raw provider payload are excluded", () => {
  const payload = localityPayload({ city: "Córdoba", principalSubdivision: "Provincia de Córdoba", countryCode: "AR", latitude: -31.4, longitude: -64.2, localityInfo: { private: "ignored" } });
  assert.deepEqual(Object.keys(payload), ["name", "province", "countryCode"]);
  assert.equal(JSON.stringify(payload).includes("latitude"), false);
  assert.equal(localityPayload({ locality: "Rosario", principalSubdivision: "Santa Fe", countryCode: "ar" }).name, "Rosario");
  assert.throws(() => localityPayload({ city: "", countryCode: "AR" }));
});
test("ten real Argentine catalogs: synthetic matching labels resolve strictly, province mismatch remains manual", () => {
  assert.equal(cases.length, 10);
  for (const c of cases) {
    const places = c.response.results.map(parsePlace), place = places.find((p: { countryCode: string; province: string }) => p.countryCode === "AR" && p.province);
    assert.ok(place, c.query);
    const locality = { name: place.name, province: place.province, countryCode: place.countryCode };
    // These labels simulate BigDataCloud; they are not archived responses from it.
    assert.equal(strictLocalityMatch(locality, [place], false), place.id);
    assert.equal(strictLocalityMatch({ ...locality, province: "Provincia diferente" }, [place], false), null);
    assert.equal(strictLocalityMatch({ ...locality, province: "" }, [place], false), null);
    assert.equal(strictLocalityMatch(locality, [place, { ...place, id: place.id + 1 }], false), null);
    assert.equal(strictLocalityMatch(locality, [place], true), null);
  }
});
test("GPS capability requires both independent flags", () => {
  const weather = process.env.WEATHER_ENABLED, geo = process.env.WEATHER_GEOLOCATION_ENABLED;
  try {
    process.env.WEATHER_GEOLOCATION_ENABLED = "true"; process.env.WEATHER_ENABLED = "false"; assert.equal(weatherGeolocationEnabled(), false);
    process.env.WEATHER_ENABLED = "true"; assert.equal(weatherGeolocationEnabled(), true);
    process.env.WEATHER_GEOLOCATION_ENABLED = "false"; assert.equal(weatherGeolocationEnabled(), false);
  } finally { if (weather === undefined) delete process.env.WEATHER_ENABLED; else process.env.WEATHER_ENABLED = weather; if (geo === undefined) delete process.env.WEATHER_GEOLOCATION_ENABLED; else process.env.WEATHER_GEOLOCATION_ENABLED = geo; }
});
