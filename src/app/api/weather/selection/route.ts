import { weatherActor, weatherBody, weatherError, weatherResponse } from "@/lib/weather/http";
import { selectFamilyPlace } from "@/lib/weather/places-server";
export const runtime = "nodejs";
export async function PUT(request: Request) { try { const actor = await weatherActor(request), body = await weatherBody(request); return weatherResponse(await selectFamilyPlace(actor, body.placeId)); } catch (error) { return weatherError(error); } }
