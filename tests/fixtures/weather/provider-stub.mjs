// Imported only by the weather route-test child servers. Never loaded by the app.
import { readFileSync } from "node:fs";
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? String(input) : input.url);
  if (url.origin !== "https://api.open-meteo.com" || url.pathname !== "/v1/forecast") return originalFetch(input, init);
  const forecast = JSON.parse(readFileSync(new URL("./neuquen-live-unix.json", import.meta.url), "utf8"));
  const first = Math.floor(Date.now() / 3600000) * 3600;
  forecast.hourly.time = forecast.hourly.time.map((_, i) => first + i * 3600);
  forecast.hourly_units.pressure_msl = "hPa";
  forecast.hourly.pressure_msl = forecast.hourly.time.map(() => 1015.4);
  return new Response(JSON.stringify(forecast), { headers: { "Content-Type": "application/json" } });
};
