import { NextResponse } from "next/server";
import { getMemberContext } from "@/lib/auth/context";
import { weatherEnabled } from "@/lib/weather/config";
import { getWeather } from "@/lib/weather/server";
export const runtime = "nodejs";
export async function GET(request: Request) {
  if (!weatherEnabled()) return NextResponse.json({ error: "No disponible." }, { status: 404 });
  if (!await getMemberContext(request.headers)) return NextResponse.json({ error: "Ingresá a tu familia." }, { status: 401 });
  try { return NextResponse.json(await getWeather(), { headers: { "Cache-Control": "private, no-store" } }); }
  catch { return NextResponse.json({ error: "No pudimos consultar el pronóstico. Reintentá en unos minutos." }, { status: 503 }); }
}
