"use client";

import { useRef } from "react";
import type { RecipeDraft } from "@/lib/recipes/types";
import { LIMITS, recipeParts } from "@/lib/recipes/rules";
import styles from "./recipes.module.css";

type Props = { draft: RecipeDraft; onChange: (draft: RecipeDraft) => void; onNotice: (text: string) => void };
export default function RecipePartsEditor({ draft, onChange, onNotice }: Props) {
  const ingredientButtons = useRef(new Map<string, HTMLButtonElement>());
  const sectionInputs = useRef(new Map<string, HTMLInputElement>());
  const addSectionButton = useRef<HTMLButtonElement>(null);
  const parts = recipeParts(draft), divided = !!draft.sections?.length;
  function moveIngredient(id: string, otherId: string, position: number, count: number) {
    const ingredients = [...draft.ingredients], from = ingredients.findIndex(i => i.id === id), to = ingredients.findIndex(i => i.id === otherId);
    [ingredients[from], ingredients[to]] = [ingredients[to], ingredients[from]];
    onChange({ ...draft, ingredients });
    onNotice(`${ingredients[to].name || "Ingrediente"}, posición ${position} de ${count}.`);
    requestAnimationFrame(() => ingredientButtons.current.get(id)?.focus());
  }
  function moveSection(id: string, step: number) {
    const sections = [...(draft.sections ?? [])], from = sections.findIndex(s => s.id === id), to = from + step;
    if (to < 0 || to >= sections.length) return;
    [sections[from], sections[to]] = [sections[to], sections[from]];
    onChange({ ...draft, sections }); onNotice(`${sections[to].name || "Sección"}, posición ${to + 1} de ${sections.length}.`);
    requestAnimationFrame(() => sectionInputs.current.get(id)?.focus());
  }
  function removeSection(id: string) {
    const part = parts.find(s => s.id === id)!;
    if ((part.ingredients.length || part.preparation) && !window.confirm(`¿Quitar “${part.name}”, sus ${part.ingredients.length} ingredientes y su preparación? Se eliminará al guardar la receta.`)) return;
    onChange({ ...draft, sections: draft.sections?.filter(s => s.id !== id), ingredients: draft.ingredients.filter(i => i.sectionId !== id) });
    onNotice(`Sección ${part.name || "sin nombre"} quitada del borrador.`);
    requestAnimationFrame(() => addSectionButton.current?.focus());
  }
  return <>
    {parts.map((part, partIndex) => <section key={part.id ?? "main"} className={divided ? styles.recipePart : undefined} aria-label={part.id ? `Sección ${part.name || partIndex}` : divided ? "Sección Principal" : "Ingredientes y preparación"}>
      {part.id ? <>
        <label>Nombre de sección {partIndex}<input ref={element => { if (element) sectionInputs.current.set(part.id!, element); else sectionInputs.current.delete(part.id!); }} required maxLength={160} placeholder="Por ejemplo, Salsa blanca" value={part.name} onChange={e => onChange({ ...draft, sections: draft.sections?.map(s => s.id === part.id ? { ...s, name: e.target.value } : s) })} /></label>
        <div className={styles.actions}>
          <button type="button" aria-label={`Subir sección ${part.name || partIndex}`} aria-disabled={partIndex === 1} onClick={() => moveSection(part.id!, -1)}>Subir sección</button>
          <button type="button" aria-label={`Bajar sección ${part.name || partIndex}`} aria-disabled={partIndex === parts.length - 1} onClick={() => moveSection(part.id!, 1)}>Bajar sección</button>
          <button type="button" aria-label={`Quitar sección ${part.name || partIndex}`} onClick={() => removeSection(part.id!)}>Quitar sección</button>
        </div>
      </> : divided ? <h2>Principal</h2> : null}
      {divided ? <h3>Ingredientes</h3> : <h2>Ingredientes</h2>}
      <ol className={styles.ingredients}>{part.ingredients.map((row, index) => {
        const suffix = part.id ? ` de ${part.name || `sección ${partIndex}`}` : "";
        return <li className={styles.ingredient} key={row.id}>
          <div className={styles.fields}>
            <label>Ingrediente {index + 1}{suffix}<input required maxLength={160} value={row.name} onChange={e => onChange({ ...draft, ingredients: draft.ingredients.map(i => i.id === row.id ? { ...i, name: e.target.value } : i) })} /></label>
            <label>Cantidad {index + 1}{suffix}<input maxLength={100} value={row.quantity ?? ""} onChange={e => onChange({ ...draft, ingredients: draft.ingredients.map(i => i.id === row.id ? { ...i, quantity: e.target.value } : i) })} /></label>
          </div>
          {divided && <label>Mover ingrediente {index + 1}{suffix} a<select value={row.sectionId ?? ""} onChange={e => { onChange({ ...draft, ingredients: draft.ingredients.map(i => i.id === row.id ? { ...i, sectionId: e.target.value || null } : i) }); onNotice(`${row.name || "Ingrediente"} movido a ${parts.find(s => (s.id ?? "") === e.target.value)?.name || "Principal"}.`); requestAnimationFrame(() => ingredientButtons.current.get(row.id)?.focus()); }}>
            {parts.map(s => <option key={s.id ?? "main"} value={s.id ?? ""}>{s.name || "Sección sin nombre"}</option>)}
          </select></label>}
          <div className={styles.actions}>
            <button type="button" ref={element => { if (element) ingredientButtons.current.set(row.id, element); else ingredientButtons.current.delete(row.id); }} aria-label={`Subir ingrediente ${index + 1}${suffix}`} aria-disabled={index === 0} onClick={() => { if (index > 0) moveIngredient(row.id, part.ingredients[index - 1].id, index, part.ingredients.length); }}>Subir</button>
            <button type="button" aria-label={`Bajar ingrediente ${index + 1}${suffix}`} aria-disabled={index === part.ingredients.length - 1} onClick={() => { if (index < part.ingredients.length - 1) moveIngredient(row.id, part.ingredients[index + 1].id, index + 2, part.ingredients.length); }}>Bajar</button>
            <button type="button" aria-label={`Quitar ingrediente ${index + 1}${suffix}`} onClick={() => { onChange({ ...draft, ingredients: draft.ingredients.filter(i => i.id !== row.id) }); requestAnimationFrame(() => document.getElementById(`add-ingredient-${part.id ?? "main"}`)?.focus()); }}>Quitar</button>
          </div>
        </li>;
      })}</ol>
      <button id={`add-ingredient-${part.id ?? "main"}`} type="button" aria-label={part.id ? `Agregar ingrediente a ${part.name || `sección ${partIndex}`}` : "Agregar ingrediente"} disabled={draft.ingredients.length >= LIMITS.ingredients} onClick={() => onChange({ ...draft, ingredients: [...draft.ingredients, { id: crypto.randomUUID(), name: "", quantity: null, ...(part.id ? { sectionId: part.id } : {}) }] })}>Agregar ingrediente</button>
      <label className={styles.partPreparation}>Preparación{part.id ? ` de ${part.name || `sección ${partIndex}`}` : ""}<textarea rows={part.id ? 5 : 10} maxLength={20000} value={part.preparation ?? ""} onChange={e => onChange(part.id ? { ...draft, sections: draft.sections?.map(s => s.id === part.id ? { ...s, preparation: e.target.value } : s) } : { ...draft, preparation: e.target.value })} /></label>
    </section>)}
    <button ref={addSectionButton} type="button" disabled={(draft.sections?.length ?? 0) >= LIMITS.sections} onClick={() => { const id = crypto.randomUUID(); onChange({ ...draft, sections: [...(draft.sections ?? []), { id, name: "", preparation: null }] }); requestAnimationFrame(() => sectionInputs.current.get(id)?.focus()); }}>Agregar sección</button>
    <p className={styles.muted}>Podés separar una salsa, un acompañamiento o el armado. Hasta 100 ingredientes y 20.000 caracteres de preparación entre todas las partes.</p>
  </>;
}
