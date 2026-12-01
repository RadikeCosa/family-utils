"use client";
import { CONTAINERS, CONTAINER_LABELS, MEASURE_UNITS, type Container, type MeasureUnit, type QuantitySpec } from "@/lib/shopping/quantity";
import styles from "./quantity-editor.module.css";
const unitLabels = { g: "Gramos (g)", kg: "Kilos (kg)", ml: "Mililitros (ml)", litre: "Litros", unit: "Unidades" };
export default function QuantityEditor({ quantity, spec, onChange, freeLabel = "Cantidad (opcional)" }: {
  freeLabel?: string;
  quantity: string; spec: QuantitySpec | null;
  onChange: (quantity: string, spec: QuantitySpec | null) => void;
}) {
  const selection = !spec ? "free" : spec.kind === "unit" ? "unit" : spec.kind === "measure" ? spec.unit : spec.container;
  return <fieldset className={styles.editor}><legend>Cantidad de compra</legend>
    <label>Cómo lo comprás<select name="quantityMode" autoComplete="off" value={selection} onChange={event => {
      const value = event.target.value;
      if (value === "free") onChange(quantity, null);
      else if (value === "unit") onChange(quantity, { version: 1, kind: "unit", amount: "" });
      else if (MEASURE_UNITS.includes(value as MeasureUnit)) onChange(quantity, { version: 1, kind: "measure", amount: "", unit: value as MeasureUnit });
      else onChange(quantity, { version: 1, kind: "container", amount: null, container: value as Container, content: null });
    }}><option value="free">Sin cantidad o texto libre</option><option value="unit">Unidades</option>
      <optgroup label="Peso y volumen">{MEASURE_UNITS.map(unit => <option key={unit} value={unit}>{unitLabels[unit]}</option>)}</optgroup>
      <optgroup label="Envases">{CONTAINERS.map(container => <option key={container} value={container}>{CONTAINER_LABELS[container][0]}</option>)}</optgroup>
    </select></label>
    {!spec ? <label>{freeLabel}<input name="quantityText" autoComplete="off" maxLength={100} placeholder="Ej.: a gusto" value={quantity} onChange={event => onChange(event.target.value, null)} /></label> : <>
      <label>{spec.kind === "container" ? "Número de envases (opcional)" : "Cantidad"}<input name="quantityAmount" autoComplete="off" required={spec.kind !== "container"} inputMode={spec.kind === "measure" ? "decimal" : "numeric"} maxLength={13} value={spec.amount ?? ""} onChange={event => onChange(quantity, { ...spec, amount: spec.kind === "container" && !event.target.value ? null : event.target.value } as QuantitySpec)} /></label>
      {spec.kind === "container" && <>
        {spec.amount === null && <p className={styles.hint}>Cantidad de envases sin indicar.</p>}
        {spec.container !== "bulk" && <>
          <label>Contenido por envase<select name="quantityContentUnit" autoComplete="off" value={spec.content?.unit ?? "none"} onChange={event => onChange(quantity, { ...spec, content: event.target.value === "none" ? null : { amount: spec.content?.amount ?? "", unit: event.target.value as MeasureUnit | "unit" } })}><option value="none">Sin indicar</option>{[...MEASURE_UNITS, "unit" as const].map(unit => <option key={unit} value={unit}>{unitLabels[unit]}</option>)}</select></label>
          {spec.content && <label>Cantidad por envase<input name="quantityContentAmount" autoComplete="off" required inputMode={spec.content.unit === "unit" ? "numeric" : "decimal"} maxLength={13} value={spec.content.amount} onChange={event => onChange(quantity, { ...spec, content: { ...spec.content!, amount: event.target.value } })} /></label>}
        </>}
      </>}
    </>}
  </fieldset>;
}
