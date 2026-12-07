import { weatherActor, weatherError, weatherResponse } from "@/lib/weather/http";
import { selectedPlace } from "@/lib/weather/places-server";
import { getWeather } from "@/lib/weather/server";
export const runtime = "nodejs";
export async function GET(request: Request) {
  try { const actor = await weatherActor(request); return weatherResponse(await getWeather(await selectedPlace(actor))); }
  catch (error) { return weatherError(error); }
}
