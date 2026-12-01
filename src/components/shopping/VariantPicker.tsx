"use client";
import { useEffect, useState } from "react";
import type { ShoppingVariant } from "@/lib/shopping/types";
import { variantLabel } from "@/lib/shopping/variants";
export default function VariantPicker({ name, revision, onSelect }: {
  name: string; revision: number; onSelect: (variant: ShoppingVariant) => void;
}) {
  const [result, setResult] = useState<{ name: string; revision: number; variants: ShoppingVariant[]; error: string } | null>(null);
  useEffect(() => {
    if (!name.trim()) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/shopping/variants?name=${encodeURIComponent(name)}`, { signal: controller.signal });
        if (!response.ok) throw new Error("No se pudieron consultar las presentaciones. Podés cargar la compra manualmente.");
        const body = await response.json();
        if (!controller.signal.aborted) setResult({ name, revision, variants: body.variants, error: "" });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ name, revision, variants: [], error: error instanceof Error ? error.message : "No se pudieron consultar las presentaciones." });
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [name, revision]);
  if (!result || result.name !== name || result.revision !== revision) return null;
  if (result.error) return <p role="status">{result.error}</p>;
  if (!result.variants.length) return null;
  return <div><label>Usar una presentación comprada<select name="shoppingVariant" autoComplete="off" value="" onChange={event => {
    const variant = result.variants.find(item => item.id === event.target.value);
    if (variant) onSelect(variant);
  }}><option value="">Elegir marca y envase</option>{result.variants.map(variant => <option key={variant.id} value={variant.id}>{variantLabel(variant)}</option>)}</select></label><p>Se recuperan marca y envase. La cantidad queda sin indicar para esta compra.</p></div>;
}
