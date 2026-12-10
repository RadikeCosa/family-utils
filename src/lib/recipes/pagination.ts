export const RECIPE_PAGE_SIZE = 20;

export function parseRecipePage(value: string | null): number | null {
  if (!value || !/^[0-9]{1,16}$/.test(value)) return null;
  const page = Number(value);
  return Number.isSafeInteger(page) && page >= 1 ? page : null;
}

export function recipePageHref(params: URLSearchParams, page: number): string {
  const next = new URLSearchParams(params);
  next.delete("page");
  if (page > 1) next.set("page", String(page));
  return `/recetas${next.size ? `?${next}` : ""}`;
}

export function recipePageNumbers(page: number, total: number): (number | "ellipsis")[] {
  if (total <= 6) return Array.from({ length: total }, (_, index) => index + 1);
  const numbers = [...new Set([1, page - 1, page, page + 1, total])].filter(n => n >= 1 && n <= total).sort((a, b) => a - b);
  const output: (number | "ellipsis")[] = [];
  for (const number of numbers) {
    const previous = output.at(-1);
    if (typeof previous === "number" && number > previous + 1) output.push("ellipsis");
    output.push(number);
  }
  return output;
}
