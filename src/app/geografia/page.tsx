import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import Experience from "@/components/platform/Experience";
import { getMemberContext } from "@/lib/auth/context";
import { geographyEnabled } from "@/lib/geography/config";
import { RegionStudy } from "./Study";

export const dynamic = "force-dynamic";
export const metadata = { title: "Geografía — Family Utils" };
export default async function Page() {
  if (!geographyEnabled()) notFound();
  if (!await getMemberContext(await headers())) redirect("/acceso");
  return <Experience><RegionStudy /></Experience>;
}
