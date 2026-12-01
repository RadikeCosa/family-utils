import type { QuantitySpec } from "../shopping/quantity.ts";
export type RecipeTag = { id: string; name: string; slug: string };
export type Ingredient = { id: string; name: string; quantity: string | null };
export type RecipeDraft = { title: string; note: string | null; yieldText: string | null; preparation: string | null; ingredients: Ingredient[]; tags?: string[] };
export type Recipe = Omit<RecipeDraft, "tags"> & { tags?: RecipeTag[]; id: string; version: number; archivedAt: string | null; authorMemberId: string; updatedAt: string; updatedByName: string | null; canManage: boolean };
export type ObservedItem = { id: string; version: number; name: string; brand: string | null; quantity: string | null; quantitySpec?: QuantitySpec | null; purchased: boolean };
export type TransferRow = { ingredientId: string; name: string; brand: string | null; quantity: string | null; quantitySpec?: QuantitySpec | null; action: "add" | "keep" | "edit"; itemId: string | null; observed: ObservedItem[] };
export type TransferDestination = { listId: string } | { newListName: string };
export type TransferCommand = { recipeId: string; destination: TransferDestination; rows: TransferRow[] };
