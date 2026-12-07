import { NextResponse } from "next/server";
import { getMemberContext } from "@/lib/auth/context";
import { weatherEnabled } from "./config";
import { WeatherInputError } from "./places";
import { WeatherError } from "./places-server";
export async function weatherActor(request: Request) {
  if (!weatherEnabled()) throw new WeatherError("No disponible.", 404);
  const actor = await getMemberContext(request.headers);
  if (!actor) throw new WeatherError("Ingresá a tu familia.", 401);
  return actor;
}
export function weatherResponse(value: unknown) { return NextResponse.json(value, { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } }); }
export function weatherError(error: unknown) {
  const status = error instanceof WeatherError ? error.status : error instanceof WeatherInputError ? 400 : 503;
  return NextResponse.json({ error: error instanceof WeatherError || error instanceof WeatherInputError ? error.message : "No pudimos completar la consulta. Reintentá en unos minutos." }, { status, headers: { "Cache-Control": "private, no-store", ...(status === 429 ? { "Retry-After": "60" } : {}) } });
}
export async function weatherBody(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) throw new WeatherError("Origen no permitido.", 403);
  if (request.headers.get("sec-fetch-site") === "cross-site") throw new WeatherError("Origen no permitido.", 403);
  const text = await request.text();
  if (text.length > 2048) throw new WeatherError("Solicitud demasiado grande.", 413);
  let value;
  try { value = JSON.parse(text); } catch { throw new WeatherError("Revisá los datos enviados."); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new WeatherError("Revisá los datos enviados.");
  return value as Record<string, unknown>;
}
