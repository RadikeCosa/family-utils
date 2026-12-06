export function weatherEnabled() { return process.env.WEATHER_ENABLED === "true"; }
export const NEUQUEN_ID = 3843123;
export const DEFAULT_PLACE_IDS = [NEUQUEN_ID, 3862883, 3860259] as const;

export function weatherGeolocationEnabled() { return weatherEnabled() && process.env.WEATHER_GEOLOCATION_ENABLED === "true"; }
