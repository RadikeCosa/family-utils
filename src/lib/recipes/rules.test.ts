import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { cleanText, parseIngredients, draftText } from "./rules.ts";
import { canonical, fingerprint, issueOperation, OPERATION_TTL, verifyOperation } from "./operation.ts";
import { parseTransfer } from "./transfer-rules.ts";
test("recipe input permits partial recipes and culinary quantities with bounded text", () => {
  assert.equal(cleanText(" \r\nPrimero\rDespués  ", 100), "Primero\nDespués");
  assert.equal(cleanText(" ", 100), null);
  assert.equal(cleanText("½ taza", 100), "½ taza");
  const id = randomUUID();
  assert.deepEqual(parseIngredients([{ id, name: " Sal ", quantity: "a gusto" }]), [{ id, name: "Sal", quantity: "a gusto" }]);
  assert.throws(() => parseIngredients([{ id, name: "A" }, { id: id.toUpperCase(), name: "B" }]));
  assert.throws(() => cleanText("x".repeat(161), 160));
  assert.throws(() => cleanText("\0", 100));
  assert.throws(() => cleanText("\ud800", 100));
  assert.throws(() => parseIngredients(Array.from({ length: 101 }, () => ({ id: randomUUID(), name: "A" }))));
});
test("operation tokens use server time, reject tampering and are bound to family/member", () => {
  const token = issueOperation("test-secret", "f", "m", 1000);
  assert.equal(verifyOperation("test-secret", token, "f", "m", 1001).expiresAt, 1000 + OPERATION_TTL);
  assert.throws(() => verifyOperation("test-secret", token, "other", "m", 1001), /INVALID_OPERATION/);
  assert.throws(() => verifyOperation("other-secret", token, "f", "m", 1001), /INVALID_OPERATION/);
  assert.throws(() => verifyOperation("test-secret", token, "f", "m", 1000 + OPERATION_TTL), /OPERATION_EXPIRED/);
});
test("validated transfer fingerprints ignore key and observed-set order while retaining decisions", () => {
  const a = randomUUID(), b = randomUUID();
  const item = (id: string) => ({ id, name: "Harina", brand: null, quantity: "1 paquete", version: 1, purchased: true });
  const row = { ingredientId: randomUUID(), name: "Harina", quantity: "½ taza", action: "add", observed: [item(a), item(b)] };
  const body = { recipeId: randomUUID(), destination: { newListName: " Semana " }, rows: [row] };
  const first = parseTransfer(body), second = parseTransfer({ rows: [{ ...row, observed: [...row.observed].reverse() }], destination: { newListName: "Semana" }, recipeId: body.recipeId });
  assert.equal(fingerprint(first), fingerprint(second));
  assert.notEqual(fingerprint(first), fingerprint({ ...second, destination: { newListName: "Otra" } }));
  assert.equal(canonical({ b: 2, a: 1 }), canonical({ a: 1, b: 2 }));
  assert.throws(() => parseTransfer({ ...body, rows: [row, row] }));
});

import { normalizeTagNameV1, parseTags } from "./tags.ts";
import { encodeRecipeCursor, decodeRecipeCursor, type RecipeCursor } from "./cursor.ts";
import { readRecipeFilters } from "./filters.ts";
test("tag identity v1 preserves ñ, deduplicates after cleaning and counts Unicode points", () => {
  assert.equal(normalizeTagNameV1("AÑO"), "año");
  assert.notEqual(normalizeTagNameV1("año"), normalizeTagNameV1("ano"));
  assert.equal(normalizeTagNameV1("  VERA\u0301NO  familiar "), "verano familiar");
  assert.deepEqual(parseTags([" #deVerano ", "DeVerano", "#año", "ano"]), [
    { name: "ano", slug: "ano" }, { name: "año", slug: "año" }, { name: "deVerano", slug: "deverano" },
  ]);
  assert.equal(parseTags(Array(30).fill("verano")).length, 1);
  assert.equal(parseTags(["𐐀".repeat(40)])[0].name.length, 80);
  assert.throws(() => parseTags(["𐐀".repeat(41)]));
  assert.throws(() => parseTags(Array.from({ length: 11 }, (_, n) => `tag${n}`)));
  for (const invalid of ["#", "a/b", "a\0b", "##verano", "🍲", "---"]) assert.throws(() => parseTags([invalid]));
  assert.throws(() => parseTags(null));
});
test("signed recipe cursors preserve microseconds and reject tampering and invalid shapes", () => {
  const value: RecipeCursor = { v: 1, family: "12345678-1234-1234-1234-123456789012", query: '["",false,[]]', revision: "17",
    last: { used: null, updated: "2026-11-10 12:00:00.123456+00", created: "2026-11-10 10:00:00+00", id: "12345678-1234-1234-1234-123456789012" } };
  const encoded = encodeRecipeCursor(value, "test-secret");
  assert.deepEqual(decodeRecipeCursor(encoded, "test-secret"), value);
  assert.throws(() => decodeRecipeCursor(encoded, "other-secret"));
  assert.throws(() => decodeRecipeCursor(encoded + ".extra", "test-secret"));
  assert.throws(() => decodeRecipeCursor(encodeRecipeCursor({ ...value, v: 2 } as unknown as RecipeCursor, "test-secret"), "test-secret"));
});
test("recipe URLs preserve repeated tag slugs and canonicalize archive state", () => {
  const f = readRecipeFilters(new URLSearchParams("tag=deVerano&tag=DeVerano&tag=año&archived=1&q=Sopa"));
  assert.deepEqual(f.slugs, ["año", "deverano"]);
  assert.equal(new URLSearchParams(f.queryKey).get("archived"), "true");
});

test("copyable recipe draft includes tags in canonical order", () => {
  const draft = { title: "Sopa", note: null, yieldText: null, preparation: null, ingredients: [], tags: ["deVerano", "almuerzo"] };
  assert.equal(draftText(draft), "Sopa\n#almuerzo #deVerano\nIngredientes\nPreparación");
  assert.equal(parseTags(["a", "a" + "\u0301".repeat(42)]).length, 1);
});

import { parseSections, validateParts, recipeParts } from "./rules.ts";
test("recipe parts validate identity, membership and combined preparation budget", () => {
  const id = randomUUID(), ingredient = randomUUID();
  const sections = parseSections([{ id, name: " Salsa blanca ", preparation: " Mezclar\r\nCocinar " }]);
  assert.deepEqual(sections, [{ id, name: "Salsa blanca", preparation: "Mezclar\nCocinar" }]);
  const ingredients = parseIngredients([{ id: ingredient, name: "Leche", quantity: "500 ml", sectionId: id.toUpperCase() }]);
  assert.equal(ingredients[0].sectionId, id);
  validateParts(null, ingredients, sections);
  assert.throws(() => validateParts(null, ingredients, []), /sección/);
  assert.throws(() => validateParts("x".repeat(20000), ingredients, sections), /20.000/);
  validateParts("x".repeat(20000 - sections[0].preparation!.length), ingredients, sections);
  for (const bad of [null, [{ id, name: " " }], [{ id, name: "A" }, { id: id.toUpperCase(), name: "B" }], Array.from({ length: 21 }, () => ({ id: randomUUID(), name: "A" }))]) assert.throws(() => parseSections(bad));
  assert.throws(() => parseIngredients([{ id: ingredient, name: "A", sectionId: 2 }]));
});
test("grouped draft preserves part order, repeated ingredients, plain text and incomplete parts", () => {
  const sauce = randomUUID(), finish = randomUUID();
  const draft = { title: "Pastas", note: null, yieldText: null, preparation: "Servir", sections: [{ id: sauce, name: "Salsa", preparation: "Mezclar" }, { id: finish, name: "Armado", preparation: null }], ingredients: [{ id: randomUUID(), name: "Sal", quantity: "a gusto", sectionId: sauce }, { id: randomUUID(), name: "Sal", quantity: null }] };
  assert.deepEqual(recipeParts(draft).map(p => [p.name, p.ingredients.length]), [["Principal", 1], ["Salsa", 1], ["Armado", 0]]);
  assert.equal(draftText(draft), "Pastas\nPrincipal\nIngredientes\nSal\nPreparación\nServir\nSalsa\nIngredientes\nSal · a gusto\nPreparación\nMezclar\nArmado\nIngredientes\nPreparación");
});

import { parseRecipePage, recipePageHref, recipePageNumbers, RECIPE_PAGE_SIZE } from "./pagination.ts";
test("numbered recipe pages accept positive safe integers and reject malformed URLs", () => {
  assert.equal(RECIPE_PAGE_SIZE, 20);
  for (const [raw, expected] of [["1", 1], ["002", 2], ["9007199254740991", Number.MAX_SAFE_INTEGER]] as const) assert.equal(parseRecipePage(raw), expected);
  for (const raw of [null, "", "0", "-1", "1.5", " 2 ", "NaN", "Infinity", "9007199254740992", "2x"]) assert.equal(parseRecipePage(raw), null);
});
test("recipe page links preserve search, repeated filters and menu context without mutating input", () => {
  const params = new URLSearchParams("q=Pan+casero&tag=horno&tag=familia&archived=true&fecha=2026-12-10&page=2");
  const before = params.toString(); const href = recipePageHref(params, 3), next = new URL(href, "https://family.invalid").searchParams;
  assert.equal(next.get("q"), "Pan casero"); assert.deepEqual(next.getAll("tag"), ["horno", "familia"]);
  assert.equal(next.get("archived"), "true"); assert.equal(next.get("fecha"), "2026-12-10"); assert.equal(next.get("page"), "3");
  assert.equal(new URL(recipePageHref(params, 1), "https://family.invalid").searchParams.has("page"), false);
  assert.equal(params.toString(), before);
});
test("compact recipe pagination keeps current, neighbouring and endpoint pages", () => {
  assert.deepEqual(recipePageNumbers(2, 3), [1, 2, 3]);
  assert.deepEqual(recipePageNumbers(1, 20), [1, 2, "ellipsis", 20]);
  assert.deepEqual(recipePageNumbers(10, 20), [1, "ellipsis", 9, 10, 11, "ellipsis", 20]);
  assert.deepEqual(recipePageNumbers(20, 20), [1, "ellipsis", 19, 20]);
});
