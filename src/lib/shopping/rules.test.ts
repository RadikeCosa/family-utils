import assert from "node:assert/strict";
import test from "node:test";
import { normalizeProductName, productInput, shoppingItemOrder, shoppingPermissions } from "./rules.ts";

test("shopping permissions distinguish ownership from active editing", () => {
  assert.deepEqual(shoppingPermissions("owner", "owner", [], true), { canManage: true, canEdit: false });
  assert.deepEqual(shoppingPermissions("owner", "editor", ["editor"], false), { canManage: false, canEdit: true });
  assert.deepEqual(shoppingPermissions("owner", "viewer", ["editor"], false), { canManage: false, canEdit: false });
});
test("product names normalize without affecting display or requiring brand/quantity", () => {
  assert.equal(normalizeProductName("  CAFÉ   molido  "), "cafe molido");
  assert.deepEqual(productInput({ name: " Café " }), { name: "Café", brand: null, quantity: null });
  assert.deepEqual(productInput({ name: "Leche", quantity: "2 paquetes", brand: " Marca " }), { name: "Leche", quantity: "2 paquetes", brand: "Marca" });
  for (const input of [{ name: " " }, { name: 5 }, { name: "A", quantity: 2 }, { name: "x".repeat(161) }]) assert.equal(productInput(input), null);
});
test("unchecking restores the original position among pending products", () => {
  const original = [
    { id: "a", createdAt: "2026-10-01", purchased: true },
    { id: "b", createdAt: "2026-10-02", purchased: false },
    { id: "c", createdAt: "2026-10-03", purchased: true },
  ];
  assert.deepEqual([...original].sort(shoppingItemOrder).map((item) => item.id), ["b", "a", "c"]);
  original[0].purchased = false;
  assert.deepEqual([...original].sort(shoppingItemOrder).map((item) => item.id), ["a", "b", "c"]);
});

// Decimal arithmetic stays textual from the API to PostgreSQL numeric.
import { decimal, parseQuantitySpec, formatQuantity, quantityColumns, quantityFromColumns, quantityWrite } from "./quantity.ts";
test("structured quantities normalize decimals and reject rounding and non-finite numbers", () => {
  assert.equal(decimal("1,500"), "1.5");
  assert.equal(decimal("000001.000"), "1");
  assert.equal(decimal("999999999.999"), "999999999.999");
  for (const value of ["0", "-1", "NaN", "Infinity", "1e3", "1.000,5", "1000000000", "0.0001", "1.0000", 1.5]) assert.throws(() => decimal(value));
  assert.throws(() => decimal("1.5", true));
  assert.equal(decimal("1.000", true), "1");
});
test("Spanish descriptions and optional container count have explicit meaning", () => {
  for (const [amount, expected] of [["1", "1 litro"], ["2", "2 litros"], ["1,5", "1,5 litros"]]) assert.equal(formatQuantity(parseQuantitySpec({ version: 1, kind: "measure", unit: "litre", amount })), expected);
  for (const [amount, expected] of [["1", "1 paquete de 500 g"], ["3", "3 paquetes de 500 g"], [null, "paquete de 500 g"]]) {
    const spec = parseQuantitySpec({ version: 1, kind: "container", container: "package", amount, content: { amount: "500.000", unit: "g" } });
    assert.equal(formatQuantity(spec), expected);
    assert.deepEqual(quantityFromColumns(quantityColumns(spec)), spec);
  }
  assert.equal(formatQuantity(parseQuantitySpec({ version: 1, kind: "container", container: "bulk", amount: "2", content: null })), "2 bultos cerrados");
  for (const input of [
    { version: 2, kind: "unit", amount: "1" }, { version: 1, kind: "unit", amount: null },
    { version: 1, kind: "container", container: "jar", amount: "0" },
    { version: 1, kind: "container", container: "jar", content: { amount: "1.5", unit: "unit" } },
    { version: 1, kind: "container", container: "bulk", content: { amount: "12", unit: "unit" } },
    { version: 1, kind: "measure", unit: "spoon", amount: "1" },
  ]) assert.throws(() => parseQuantitySpec(input));
});
test("cached clients compare against saved text, even after a formatter change", () => {
  const spec = parseQuantitySpec({ version: 1, kind: "measure", amount: "1", unit: "litre" });
  const current = { ...quantityColumns(spec), quantity: "Formato histórico: un litro" };
  assert.equal(formatQuantity(spec), "1 litro");
  assert.deepEqual(quantityWrite({ quantity: current.quantity }, current), current);
  assert.deepEqual(quantityWrite({ quantitySpec: spec }, current), current, "same structure never regenerates saved text");
  assert.deepEqual(quantityWrite({ brand: "Otra" }, current), current);
  assert.throws(() => quantityWrite({ quantity: "1 litro" }, current), { status: 409 });
  assert.throws(() => quantityWrite({ quantity: ` ${current.quantity} ` }, current), { status: 409 });
  const free = quantityWrite({ quantitySpec: null, quantity: "a gusto" }, current);
  assert.equal(free.quantitySpecVersion, null); assert.equal(free.quantity, "a gusto");
  assert.equal(quantityWrite({ quantitySpec: { ...spec, amount: "2" } }, current).quantity, "2 litros");
});

import { variantLabel, variantPresentation } from "./variants.ts";
test("learned presentations contain no purchase count and preserve exact measurement units", () => {
  const jar = variantPresentation({ container: "jar", contentAmount: "450.000", contentUnit: "g" });
  assert.equal(jar.amount, null); assert.deepEqual(jar.content, { amount: "450", unit: "g" });
  assert.equal(variantLabel({ name: "Mermelada", brand: null, presentation: jar }), "Mermelada · Sin marca · frasco de 450 g");
  assert.deepEqual(variantPresentation({ container: "bulk", contentAmount: null, contentUnit: null }), { version: 1, kind: "container", amount: null, container: "bulk", content: null });
  assert.throws(() => variantPresentation({ container: "bulk", contentAmount: "12", contentUnit: "unit" }));
});
