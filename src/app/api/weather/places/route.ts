import { weatherActor, weatherBody, weatherError, weatherResponse } from "@/lib/weather/http";
import { addFamilyPlace, familyPlaces, removeFamilyPlace } from "@/lib/weather/places-server";
export const runtime = "nodejs";
export async function GET(request: Request) { try { return weatherResponse(await familyPlaces(await weatherActor(request))); } catch (error) { return weatherError(error); } }
export async function POST(request: Request) { try { const actor = await weatherActor(request), body = await weatherBody(request); return weatherResponse(await addFamilyPlace(actor, body.placeId)); } catch (error) { return weatherError(error); } }
export async function DELETE(request: Request) { try { const actor = await weatherActor(request), body = await weatherBody(request); return weatherResponse(await removeFamilyPlace(actor, body.placeId)); } catch (error) { return weatherError(error); } }
