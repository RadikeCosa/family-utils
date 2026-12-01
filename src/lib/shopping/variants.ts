import { parseQuantitySpec, formatQuantity, type QuantitySpec } from "./quantity.ts";
export function variantPresentation(row: { container: string; contentAmount: string | null; contentUnit: string | null }): Extract<QuantitySpec, {kind: "container"}> {
  const spec = parseQuantitySpec({ version: 1, kind: "container", container: row.container, amount: null,
    content: row.contentAmount === null ? null : { amount: row.contentAmount, unit: row.contentUnit } });
  if (spec.kind !== "container") throw new Error("Invalid variant presentation");
  return spec;
}
export function variantLabel(variant: { name: string; brand: string | null; presentation: Extract<QuantitySpec, {kind: "container"}> }): string {
  return [variant.name, variant.brand || "Sin marca", formatQuantity(variant.presentation)].join(" · ");
}
