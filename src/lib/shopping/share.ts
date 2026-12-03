import type { ShareMessage } from "../sharing/text.ts";
import { formatQuantity } from "./quantity.ts";
import type { ShoppingItem } from "./types.ts";

export function shoppingPendingMessage(list: {
  name: string; items: readonly Pick<ShoppingItem, "name" | "purchased" | "quantity" | "quantitySpec" | "brand">[];
}): ShareMessage | null {
  const lines = list.items.filter(item => !item.purchased && item.name.trim()).map(item => {
    const quantity = item.quantitySpec ? formatQuantity(item.quantitySpec) : item.quantity?.trim();
    return `• ${[item.name.trim(), quantity, item.brand?.trim()].filter(Boolean).join(" — ")}`;
  });
  if (!lines.length) return null;
  const title = list.name.trim();
  return { title, text: [title, ...lines].join("\n") };
}
