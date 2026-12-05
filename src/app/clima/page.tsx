import Experience from "@/components/platform/Experience";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getMemberContext } from "@/lib/auth/context";
import { weatherEnabled, weatherGeolocationEnabled } from "@/lib/weather/config";
import WeatherApp from "./WeatherApp";
export const dynamic = "force-dynamic";
export default async function Page() {
  if (!weatherEnabled()) notFound();
  const actor = await getMemberContext(await headers());
  if (!actor) redirect("/acceso");
  return <Experience><WeatherApp key={actor.memberId} geolocation={weatherGeolocationEnabled()} /></Experience>;
}
