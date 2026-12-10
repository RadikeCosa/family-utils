import { normalizeTagNameV1, tagCompare } from "./tags.ts";
import type { Ingredient, RecipeDraft, RecipeSection } from "./types.ts";
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const LIMITS = { title: 160, name: 160, note: 1000, yieldText: 100, preparation: 20000, quantity: 100, brand: 160, ingredients: 100, sections: 20 } as const;
export function cleanText(value: unknown, limit: number, required = false): string | null {
  if (value === null || value === undefined) { if (required) throw new Error("Falta un nombre obligatorio."); return null; }
  if (typeof value !== "string") throw new Error("Revisá los campos de texto.");
  const result = value.replace(/\r\n?/g, "\n").trim();
  if (result.includes("\0") || !result.isWellFormed()) throw new Error("El texto contiene caracteres no válidos.");
  if (result.length > limit || (required && !result)) throw new Error(`Revisá el texto: máximo ${limit} caracteres.`);
  return result || null;
}
export function parseIngredients(value: unknown): Ingredient[] {
  if (!Array.isArray(value) || value.length > LIMITS.ingredients) throw new Error("La receta admite hasta 100 ingredientes.");
  const ids = new Set<string>();
  return value.map(row => {
    if (!row || typeof row !== "object" || !UUID.test(row.id) || ids.has(row.id.toLowerCase())) throw new Error("Identificador de ingrediente inválido o repetido.");
    const id = row.id.toLowerCase(); ids.add(id);
    if (row.sectionId != null && (typeof row.sectionId !== "string" || !UUID.test(row.sectionId))) throw new Error("Sección de ingrediente inválida.");
    return { id, name: cleanText(row.name, LIMITS.name, true)!, quantity: cleanText(row.quantity, LIMITS.quantity), ...(row.sectionId ? { sectionId: row.sectionId.toLowerCase() } : {}) };
  });
}
export function parseSections(value: unknown): RecipeSection[] {
  if (!Array.isArray(value) || value.length > LIMITS.sections) throw new Error("La receta admite hasta 20 secciones adicionales.");
  const ids = new Set<string>();
  return value.map(row => {
    if (!row || typeof row !== "object" || typeof row.id !== "string" || !UUID.test(row.id) || ids.has(row.id.toLowerCase())) throw new Error("Identificador de sección inválido o repetido.");
    const id = row.id.toLowerCase(); ids.add(id);
    return { id, name: cleanText(row.name, LIMITS.name, true)!, preparation: cleanText(row.preparation, LIMITS.preparation) };
  });
}
export function validateParts(preparation: string | null, ingredients: Ingredient[], sections: RecipeSection[]) {
  const ids = new Set(sections.map(s => s.id));
  if (ingredients.some(i => i.sectionId && !ids.has(i.sectionId))) throw new Error("Un ingrediente apunta a una sección que no existe. Movelo o quitalo antes de guardar.");
  if ((preparation?.length ?? 0) + sections.reduce((sum, s) => sum + (s.preparation?.length ?? 0), 0) > LIMITS.preparation) throw new Error("La preparación completa admite hasta 20.000 caracteres entre todas las secciones.");
}
export function recipeParts(recipe: Pick<RecipeDraft, "ingredients" | "preparation" | "sections">) {
  return [{ id: null, name: "Principal", preparation: recipe.preparation }, ...(recipe.sections ?? [])].map(s => ({ ...s, ingredients: recipe.ingredients.filter(i => (i.sectionId ?? null) === s.id) }));
}
export function draftText(recipe: RecipeDraft): string {
  const parts = recipeParts(recipe).flatMap(part => [recipe.sections?.length ? part.name : null, "Ingredientes", ...part.ingredients.map(i => `${i.name}${i.quantity ? ` · ${i.quantity}` : ""}`), "Preparación", part.preparation]);
  return [recipe.title, recipe.tags?.length && [...recipe.tags].sort((a, b) => tagCompare(normalizeTagNameV1(a), normalizeTagNameV1(b))).map(t => `#${t}`).join(" "), recipe.note, recipe.yieldText && `Rendimiento: ${recipe.yieldText}`, ...parts].filter(Boolean).join("\n");
}
