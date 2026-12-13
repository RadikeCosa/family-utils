import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import Experience from "@/components/platform/Experience";
import { getMemberContext } from "@/lib/auth/context";
import { geographyEnabled } from "@/lib/geography/config";
import { findCountry } from "@/lib/geography/content";
import { CountryStudy } from "../Study";

export const dynamic = "force-dynamic";
export const metadata = { title: "Ficha de país — Geografía" };
export default async function Page({ params }: { params: Promise<{ country: string }> }) {
  if (!geographyEnabled()) notFound();
  if (!await getMemberContext(await headers())) redirect("/acceso");
  const country = findCountry((await params).country);
  if (!country) notFound();
  return <Experience><CountryStudy country={country} /></Experience>;
}
