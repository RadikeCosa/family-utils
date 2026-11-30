export const MEASURE_UNITS = ["g", "kg", "ml", "litre"] as const;
export const CONTAINERS = ["package", "jar", "bottle", "can", "bag", "box", "bulk"] as const;
export type MeasureUnit = typeof MEASURE_UNITS[number];
export type Container = typeof CONTAINERS[number];
export type QuantitySpec =
  | { version: 1; kind: "unit"; amount: string }
  | { version: 1; kind: "measure"; amount: string; unit: MeasureUnit }
  | { version: 1; kind: "container"; amount: string | null; container: Container; content: { amount: string; unit: MeasureUnit | "unit" } | null };
export class QuantityError extends Error {
  status: 400 | 409;
  constructor(message: string, status: 400 | 409 = 400) { super(message); this.status = status; }
}
export function decimal(value: unknown, integer = false): string {
  if (typeof value !== "string" || !/^\d{1,9}(?:[.,]\d{1,3})?$/.test(value.trim())) throw new QuantityError("Usá un número positivo, sin miles y con hasta tres decimales.");
  const [whole, fraction = ""] = value.trim().replace(",", ".").split(".");
  const head = whole.replace(/^0+(?=\d)/, "");
  const tail = fraction.replace(/0+$/, "");
  if ((head === "0" && !tail) || (integer && tail)) throw new QuantityError(integer ? "Indicá un número entero positivo." : "La cantidad debe ser mayor que cero.");
  return head + (tail ? `.${tail}` : "");
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new QuantityError("Revisá la cantidad estructurada.");
  return value as Record<string, unknown>;
}
function keys(value: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(value).some(key => !allowed.includes(key))) throw new QuantityError("La cantidad contiene campos desconocidos.");
}
export function parseQuantitySpec(value: unknown): QuantitySpec {
  const spec = record(value);
  if (spec.version !== 1) throw new QuantityError("Versión de cantidad no compatible.");
  if (spec.kind === "unit") {
    keys(spec, ["version", "kind", "amount"]);
    return { version: 1, kind: "unit", amount: decimal(spec.amount, true) };
  }
  if (spec.kind === "measure" && MEASURE_UNITS.includes(spec.unit as MeasureUnit)) {
    keys(spec, ["version", "kind", "amount", "unit"]);
    return { version: 1, kind: "measure", amount: decimal(spec.amount), unit: spec.unit as MeasureUnit };
  }
  if (spec.kind === "container" && CONTAINERS.includes(spec.container as Container)) {
    keys(spec, ["version", "kind", "amount", "container", "content"]);
    let content: Extract<QuantitySpec, {kind: "container"}>["content"] = null;
    if (spec.content != null) {
      const input = record(spec.content); keys(input, ["amount", "unit"]);
      if (input.unit !== "unit" && !MEASURE_UNITS.includes(input.unit as MeasureUnit)) throw new QuantityError("Unidad de contenido inválida.");
      content = { amount: decimal(input.amount, input.unit === "unit"), unit: input.unit as MeasureUnit | "unit" };
    }
    if (spec.container === "bulk" && content) throw new QuantityError("El contenido interior de un bulto todavía no está disponible.");
    return { version: 1, kind: "container", amount: spec.amount == null ? null : decimal(spec.amount, true), container: spec.container as Container, content };
  }
  throw new QuantityError("Elegí unidad, medida o envase.");
}
export const CONTAINER_LABELS: Record<Container, [string, string]> = {
  package: ["paquete", "paquetes"], jar: ["frasco", "frascos"], bottle: ["botella", "botellas"], can: ["lata", "latas"], bag: ["bolsa", "bolsas"], box: ["caja", "cajas"], bulk: ["bulto cerrado", "bultos cerrados"],
};
export function measureText(amount: string, unit: MeasureUnit | "unit") {
  const label = unit === "litre" ? (amount === "1" ? "litro" : "litros") : unit === "unit" ? (amount === "1" ? "unidad" : "unidades") : unit;
  return `${amount.replace(".", ",")} ${label}`;
}
export function formatQuantity(spec: QuantitySpec): string {
  if (spec.kind === "unit") return measureText(spec.amount, "unit");
  if (spec.kind === "measure") return measureText(spec.amount, spec.unit);
  const label = CONTAINER_LABELS[spec.container][spec.amount === null || spec.amount === "1" ? 0 : 1];
  return `${spec.amount === null ? "" : `${spec.amount} `}${label}${spec.content ? ` de ${measureText(spec.content.amount, spec.content.unit)}` : ""}`;
}
export type QuantityColumns = {
  quantitySpecVersion: number | null; quantityKind: string | null; quantityAmount: string | null; quantityUnit: string | null;
  quantityContainer: string | null; quantityContentAmount: string | null; quantityContentUnit: string | null;
};
export function quantityColumns(spec: QuantitySpec | null): QuantityColumns {
  return {
    quantitySpecVersion: spec?.version ?? null, quantityKind: spec?.kind ?? null, quantityAmount: spec?.amount ?? null,
    quantityUnit: spec?.kind === "measure" ? spec.unit : null,
    quantityContainer: spec?.kind === "container" ? spec.container : null,
    quantityContentAmount: spec?.kind === "container" ? spec.content?.amount ?? null : null,
    quantityContentUnit: spec?.kind === "container" ? spec.content?.unit ?? null : null,
  };
}
export function quantityFromColumns(row: QuantityColumns): QuantitySpec | null {
  if (row.quantitySpecVersion === null) return null;
  return parseQuantitySpec({ version: row.quantitySpecVersion, kind: row.quantityKind, amount: row.quantityAmount,
    ...(row.quantityKind === "measure" ? { unit: row.quantityUnit } : {}),
    ...(row.quantityKind === "container" ? { container: row.quantityContainer, content: row.quantityContentAmount === null ? null : { amount: row.quantityContentAmount, unit: row.quantityContentUnit } } : {}),
  });
}
export function quantityWrite(body: Record<string, unknown>, current?: QuantityColumns & { quantity: string | null }) {
  const previous = current ? quantityFromColumns(current) : null;
  if (!("quantitySpec" in body)) {
    if (previous && body.quantity !== undefined && body.quantity !== current!.quantity) throw new QuantityError("La cantidad tiene una presentación estructurada. Recargá y revisala antes de reemplazarla.", 409);
    return { ...quantityColumns(previous), quantity: previous ? current!.quantity : typeof body.quantity === "string" ? body.quantity.trim() || null : null };
  }
  const spec = body.quantitySpec === null ? null : parseQuantitySpec(body.quantitySpec);
  const unchanged = JSON.stringify(spec) === JSON.stringify(previous);
  return { ...quantityColumns(spec), quantity: spec ? unchanged && current ? current.quantity : formatQuantity(spec) : typeof body.quantity === "string" ? body.quantity.trim() || null : null };
}
