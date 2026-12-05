import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalizedText, parsePlace, placeId, searchText } from "./places.ts";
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
