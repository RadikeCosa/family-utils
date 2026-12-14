import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import Experience from "@/components/platform/Experience";
import { getMemberContext } from "@/lib/auth/context";
import { geographyEnabled } from "@/lib/geography/config";
import { GeographyFrame } from "../../Study";
import { GeographyPlay } from "../../Game";
export const dynamic="force-dynamic";
export const metadata={title:'Partida — Geografía'};
export default async function Page({params}:{params:Promise<{attempt:string}>}) {
  if(!geographyEnabled())notFound();
  if(!await getMemberContext(await headers()))redirect('/acceso');
  return <Experience><GeographyFrame><GeographyPlay id={(await params).attempt} /></GeographyFrame></Experience>;
}
