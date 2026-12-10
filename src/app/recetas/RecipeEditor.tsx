"use client";
import { useState } from "react";
import type { RecipeDraft } from "@/lib/recipes/types";
import { draftText, validateParts } from "@/lib/recipes/rules";
import TagSelector from "./TagSelector";
import { parseTags } from "@/lib/recipes/tags";
import RecipePartsEditor from "./RecipePartsEditor";
import styles from "./recipes.module.css";
export default function RecipeEditor({ initial, busy, onSave, onCancel, onServer }: { initial: RecipeDraft; busy: boolean; onSave: (draft: RecipeDraft) => Promise<void>; onCancel: () => void; onServer: () => Promise<void> }) {
  const [draft, setDraft] = useState<RecipeDraft>(() => ({ ...structuredClone(initial), sections: structuredClone(initial.sections ?? []), sectionsVersion: 1 })), [notice, setNotice] = useState("");
  async function copy() { try { await navigator.clipboard.writeText(draftText(draft)); setNotice("Borrador copiado."); } catch { setNotice("No se pudo copiar. Seleccioná el texto del borrador que aparece abajo."); } }
  return <form className={styles.form} onSubmit={e => { e.preventDefault(); try { validateParts(draft.preparation, draft.ingredients, draft.sections ?? []); setNotice(""); void onSave(draft); } catch (error) { setNotice(error instanceof Error ? error.message : "Revisá las secciones."); } }}>
    <fieldset disabled={busy} className={styles.form}><legend>Editar receta</legend>
      <label>Nombre<input required maxLength={160} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
      <TagSelector label="Etiquetas de la receta" selected={parseTags(draft.tags ?? [])} onChange={tags => setDraft({ ...draft, tags: tags.map(t => t.name) })} disabled={busy} />
      <label>Nota opcional<textarea maxLength={1000} rows={2} value={draft.note ?? ""} onChange={e => setDraft({ ...draft, note: e.target.value })} /></label>
      <label>Porciones o rendimiento<input maxLength={100} value={draft.yieldText ?? ""} onChange={e => setDraft({ ...draft, yieldText: e.target.value })} placeholder="Por ejemplo, 4 personas" /></label>
      <RecipePartsEditor draft={draft} onChange={setDraft} onNotice={setNotice} />
    </fieldset>
    <p role="status" aria-live="polite">{notice}</p>
    <div className={styles.actions}><button className={styles.primary} disabled={busy}>{busy ? "Guardando…" : "Guardar receta"}</button><button type="button" disabled={busy} onClick={onCancel}>Descartar borrador</button><button type="button" onClick={() => void copy()}>Copiar borrador</button><button type="button" disabled={busy} onClick={() => void onServer()}>Consultar versión actual</button></div>
    <details><summary>Texto del borrador para copiar</summary><pre className={styles.preparation}>{draftText(draft)}</pre></details>
  </form>;
}
