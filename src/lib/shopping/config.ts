export function shoppingVariantsEnabled(): boolean {
  return process.env.SHOPPING_VARIANTS_ENABLED !== "false";
}
