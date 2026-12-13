// Server entry points only. Remains disabled in production until delivery C.
export function geographyEnabled() {
  return process.env.GEOGRAPHY_ENABLED === "true";
}
