import type { DateRange } from "@/lib/training/analytics";
export function shortDate(day: string) { return new Intl.DateTimeFormat("es-AR", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(new Date(`${day}T12:00:00Z`)); }
export function rangeLabel(range: DateRange) { return `${shortDate(range.start)} al ${shortDate(range.end)}`; }
export function duration(seconds: number | null) {
  if (seconds === null) return "Sin datos";
  const n = Math.round(seconds), hours = Math.floor(n / 3600), minutes = Math.floor(n % 3600 / 60), rest = n % 60;
  return [hours ? `${hours} h` : "", minutes ? `${minutes} min` : "", rest ? `${rest} s` : ""].filter(Boolean).join(" ") || "0 min";
}
