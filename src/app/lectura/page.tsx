import Experience from "@/components/platform/Experience";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getMemberContext } from "@/lib/auth/context";
import { navigationKey } from "@/lib/navigation/storage";
import ReadingApp from "./ReadingApp";
export const dynamic = "force-dynamic";
export default async function Page() {
  const actor = await getMemberContext(await headers());
  if (!actor) redirect("/acceso");
  return <Experience><ReadingApp scope={navigationKey(actor.familyId, actor.memberId)} /></Experience>;
}
