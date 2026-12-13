import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { test } from "node:test";
import { geographyEnabled } from "./config.ts";
import { appCatalog } from "../navigation/catalog.ts";

const { countries } = JSON.parse(readFileSync(new URL("./content.json", import.meta.url), "utf8")) as { countries: { id: string; name: string; capital: string; flag: string; flagDescription: string; coordinates: number[] }[] };

test("12 sovereign countries, unique descriptive flags and complete static resources", () => {
  assert.equal(countries.length, 12);
  assert.equal(new Set(countries.map(c => c.id)).size, 12);
  assert.equal(new Set(countries.map(c => c.flagDescription)).size, 12);
  for (const country of countries) {
    assert.ok(country.capital);
    assert.equal(country.coordinates.length, 2);
    assert.match(country.flag, /^\/geografia\/flags\/[a-f0-9]{24}\.svg$/);
    const svg = readFileSync(`public${country.flag}`, "utf8");
    assert.doesNotMatch(svg, /<title|<desc|<metadata|flag-icons|https?:\/\/(?!www\.w3\.org)/);
    for (const id of svg.matchAll(/\bid="([^"]+)"/g)) assert.match(id[1], /^i[a-f0-9]{16}$/);
    for (const reference of svg.matchAll(/(?:url\(#|href="#)([^)"]+)/g)) assert.ok(svg.includes(`id="${reference[1]}"`));
    assert.ok(existsSync(`public/geografia/maps/${country.id}.svg`));
    assert.ok(!country.flagDescription.toLocaleLowerCase('es').includes(country.name.toLocaleLowerCase('es')));
  }
  const desc = (id: string) => countries.find(c => c.id === id)!.flagDescription;
  assert.match(desc('co'), /mitad.*Sin escudo ni estrellas/);
  assert.match(desc('ec'), /doble altura.*escudo.*cóndor/);
  assert.match(desc('ve'), /iguales.*Ocho estrellas/);
  assert.equal(countries.find(c => c.id === 'bo')?.capital, 'Sucre');
  const map = readFileSync('public/geografia/maps/south-america.svg','utf8');
  assert.doesNotMatch(map,/Malvinas|Falkland|Esequibo/);
});

test("capability defaults off and controls navigation", () => {
  const previous = process.env.GEOGRAPHY_ENABLED;
  try {
    delete process.env.GEOGRAPHY_ENABLED;
    assert.equal(geographyEnabled(), false);
    process.env.GEOGRAPHY_ENABLED = '1';
    assert.equal(geographyEnabled(), false);
    process.env.GEOGRAPHY_ENABLED = 'true';
    assert.equal(geographyEnabled(), true);
  } finally {
    if (previous === undefined) delete process.env.GEOGRAPHY_ENABLED;
    else process.env.GEOGRAPHY_ENABLED = previous;
  }
  const base = { recipes:false, library:false, sports:false, champions:false, training:false };
  assert.equal(appCatalog(base).some(app => app.id === 'geography'),false);
  assert.equal(appCatalog({...base,geography:true}).find(app => app.id === 'geography')?.href,'/geografia');
});
