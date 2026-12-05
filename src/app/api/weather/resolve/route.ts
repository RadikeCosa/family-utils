import { weatherActor, weatherBody, weatherError, weatherResponse } from "@/lib/weather/http";
import { weatherGeolocationEnabled } from "@/lib/weather/config";
import { localityPayload, strictLocalityMatch } from "@/lib/weather/geolocation";
import { searchPlaces, WeatherError } from "@/lib/weather/places-server";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    if (!weatherGeolocationEnabled()) throw new WeatherError("No disponible.", 404);
    const actor = await weatherActor(request), body = await weatherBody(request);
    if (Object.keys(body).some(key => !["name", "province", "countryCode"].includes(key))) throw new WeatherError("Solo se aceptan datos de localidad.");
    const locality = localityPayload({ city: body.name, principalSubdivision: body.province, countryCode: body.countryCode });
    const result = await searchPlaces(actor, locality.name, locality.countryCode);
    return weatherResponse({ ...result, matchId: strictLocalityMatch(locality, result.places, result.truncated) });
  } catch (error) { return weatherError(error); }
}
