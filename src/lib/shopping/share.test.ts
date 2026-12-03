import assert from "node:assert/strict";
import test from "node:test";
import { shoppingPendingMessage } from "./share.ts";
const item = (name: string, purchased = false, quantity: string | null = null, brand: string | null = null) => ({ name, purchased, quantity, brand });
test("pending products, optional fields, original order and repeated products", () => {
  assert.deepEqual(shoppingPendingMessage({ name: " Supermercado ", items: [item("Leche", false, "2 litros", "Marca A"), item("Comprado", true), item(" Pan "), item("Leche"), item("Vacío", false, " ", " ")] }), {
    title: "Supermercado", text: "Supermercado\n• Leche — 2 litros — Marca A\n• Pan\n• Leche\n• Vacío",
  });
});
test("empty, purchased or blank-only products do not count as content", () => {
  for (const items of [[], [item("Listo", true)], [item(""), item("  ", false, "2", "Marca")]]) assert.equal(shoppingPendingMessage({ name: "Lista", items }), null);
});
test("structured quantities and literal special characters", () => {
  assert.equal(shoppingPendingMessage({ name: "*Lista*", items: [{ ...item("_Pan_ ~casero~", false, "viejo"), quantitySpec: { version: 1, kind: "measure", amount: "2", unit: "litre" } }] })!.text, "*Lista*\n• _Pan_ ~casero~ — 2 litros");
});
