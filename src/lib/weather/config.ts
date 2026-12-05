export function weatherEnabled() { return process.env.WEATHER_ENABLED === "true"; }
export const NEUQUEN_ID = 3843123;
export function weatherGeolocationEnabled() { return weatherEnabled() && process.env.WEATHER_GEOLOCATION_ENABLED === "true"; }
