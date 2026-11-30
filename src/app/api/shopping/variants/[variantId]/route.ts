import { mutateShopping } from "@/lib/shopping/server";
export const runtime = "nodejs";
export async function PATCH(request: Request, context: { params: Promise<{ variantId: string }> }) {
  const { variantId } = await context.params;
  return mutateShopping(request, "variant", undefined, variantId);
}
