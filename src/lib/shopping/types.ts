import type { QuantitySpec } from "./quantity";
export interface ShoppingItem {
  id: string;
  listId: string;
  name: string;
  brand: string | null;
  quantity: string | null;
  quantitySpec?: QuantitySpec | null;
  version: number;
  purchased: boolean;
  purchasedByName: string | null;
  updatedByName: string;
  updatedAt: string;
  createdAt: string;
}
export interface ShoppingList {
  id: string;
  name: string;
  version: number;
  ownerMemberId: string;
  ownerName: string;
  creatorName: string;
  archivedAt: string | null;
  editorIds: string[];
  canEdit: boolean;
  canManage: boolean;
  items: ShoppingItem[];
}
export interface ShoppingVariant {
  id: string; name: string; brand: string | null; presentation: Extract<QuantitySpec, { kind: "container" }>;
  hidden: boolean; productHidden: boolean; version: number;
}
export interface ShoppingData {
  revision: number;
  accessRevision: number;
  currentMemberId: string;
  currentRole: "administrator" | "member";
  members: { id: string; name: string; archivedAt: string | null }[];
  lists: ShoppingList[];
  variants?: ShoppingVariant[];
  variantsEnabled?: boolean;
  suggestions: { id: string; name: string; hidden: boolean; version: number }[];
}
