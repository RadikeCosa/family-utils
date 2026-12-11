export type WeatherPlace = { id: number; name: string; province: string; country: string; countryCode: string; latitude: number; longitude: number; timezone: string };
export type WeatherHour = { time: number; temperature: number | null; apparent: number | null; probability: number | null; precipitation: number | null; wind: number | null; gusts: number | null; pressureMsl: number | null };
export type Forecast = { timezone: string; hours: WeatherHour[] };
export type WeatherResult = { place: WeatherPlace; forecast: Forecast | null; fetchedAt: string | null; stale: boolean };
