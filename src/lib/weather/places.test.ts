import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalizedText, parsePlace, placeId, placeLabel, searchText } from "./places.ts";
import { DEFAULT_PLACE_IDS } from "./config.ts";
test("search input limits and stable normalized cache key", () => {
  assert.equal(searchText("  San   Martín  "), "San Martín");
  assert.equal(normalizedText(" SAN MARTÍN "), "san martin");
  for (const text of ["ab", "a".repeat(81), "Neu\u0000quén", null]) assert.throws(() => searchText(text));
  for (const id of [0, -1, "3843123", 2.5, 2147483648]) assert.throws(() => placeId(id));
});
test("real geocoding fixture preserves canonical city and timezone; invalid coordinates rejected", () => {
  const raw = JSON.parse(readFileSync(new URL("../../../tests/fixtures/weather/neuquen-geocoding.json", import.meta.url), "utf8")).results[0];
  const p = parsePlace(raw); assert.equal(p.id, 3843123); assert.equal(p.countryCode, "AR"); assert.equal(p.timezone, "America/Argentina/Salta");
  assert.throws(() => parsePlace({ ...raw, latitude: 91 })); assert.throws(() => parsePlace({ ...raw, timezone: "fake" }));
});
test("family defaults identify Neuquén, Canals in Córdoba and Córdoba capital using real catalog responses", () => {
  const read = (name: string) => JSON.parse(readFileSync(new URL(`../../../tests/fixtures/weather/${name}-geocoding.json`, import.meta.url), "utf8")).results.map(parsePlace);
  const canals = read("canals").find((p: {id:number}) => p.id === 3862883);
  const capital = read("cordoba").find((p: {id:number}) => p.id === 3860259);
  assert.deepEqual(DEFAULT_PLACE_IDS, [3843123, canals.id, capital.id]);
  for (const place of [canals, capital]) { assert.equal(place.province, "Provincia de Córdoba"); assert.equal(place.countryCode, "AR"); assert.equal(place.timezone, "America/Argentina/Cordoba"); }
  assert.equal(placeLabel(canals), "Canals"); assert.equal(placeLabel(capital), "Córdoba capital");
});
