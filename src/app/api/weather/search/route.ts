import { weatherActor, weatherError, weatherResponse } from "@/lib/weather/http";
import { searchPlaces, WeatherError } from "@/lib/weather/places-server";
export const runtime = "nodejs";
export async function GET(request: Request) { try { const actor = await weatherActor(request), query = new URL(request.url).searchParams; const text = query.get("q"); if (!text || text.trim().length < 3 || text.length > 80) throw new WeatherError("Ingresá una ciudad de 3 a 80 caracteres."); return weatherResponse(await searchPlaces(actor, text)); } catch (error) { return weatherError(error); } }
