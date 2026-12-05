import type { WeatherHour } from "./types.ts";
export function localTime(epoch: number, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(epoch * 1000));
  const get = (type: string) => parts.find(p => p.type === type)!.value;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")), clock: `${get("hour")}:${get("minute")}` };
}
export const remainingHours = (hours: WeatherHour[], now: number) => hours.filter(h => h.time + 3600 > now);
export function forecastDates(hours: WeatherHour[], now: number, timezone: string) { return [...new Set(remainingHours(hours, now).map(h => localTime(h.time, timezone).date))].slice(0, 7); }
export const finiteValues = (values: (number | null)[]) => values.filter((v): v is number => v !== null);
export const maximum = (values: (number | null)[]) => { const valid = finiteValues(values); return valid.length ? Math.max(...valid) : null; };
export function precipitationEpisodes(hours: WeatherHour[]) {
  const groups: WeatherHour[][] = [];
  for (const hour of hours) {
    if ((hour.probability ?? 0) < 30 && (hour.precipitation ?? 0) < 0.1) continue;
    const last = groups.at(-1);
    if (!last || hour.time - last.at(-1)!.time > 7200) groups.push([hour]); else last.push(hour);
  }
  return groups.map(candidates => {
    const start = candidates[0].time, end = candidates.at(-1)!.time + 3600;
    const all = hours.filter(h => h.time >= start && h.time < end);
    return { start, end, probability: maximum(all.map(h => h.probability)), intermittent: candidates.some((h, i) => i > 0 && h.time - candidates[i - 1].time > 3600), probabilityMissing: all.some(h => h.probability === null) };
  });
}
function period(start: number, end: number, timezone: string) {
  const a = localTime(start, timezone), b = localTime(end, timezone);
  const day = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
  const difference = (Date.parse(b.date) - Date.parse(a.date)) / 86400000;
  return a.date === b.date ? `entre aproximadamente las ${a.clock} y las ${b.clock}` : `entre aproximadamente las ${a.clock} del ${day(a.date)} y las ${b.clock}${difference === 1 ? " del día siguiente" : ` del ${day(b.date)}`}`;
}
export function rainSummary(hours: WeatherHour[], timezone: string, context = hours) {
  const probability = maximum(hours.map(h => h.probability)), amounts = finiteValues(hours.map(h => h.precipitation));
  const amount = amounts.length ? Math.round(amounts.reduce((a, b) => a + b, 0) * 10) / 10 : null;
  const incomplete = hours.length === 0 || hours.some(h => h.precipitation === null || h.probability === null);
  const episodes = precipitationEpisodes(context).filter(e => hours.length && e.start < hours.at(-1)!.time + 3600 && e.end > hours[0].time);
  const messages = episodes.map(e => {
    const when = period(e.start, e.end, timezone);
    const base = e.intermittent ? "Posibles precipitaciones intermitentes" : "Posibilidad de precipitación";
    if (e.probability === null) return `Precipitación prevista ${when}; probabilidad no disponible.`;
    if (e.probability < 30) return `El modelo prevé precipitación ${when}, aunque la probabilidad informada es baja.`;
    return `${e.probability >= 60 && !e.intermittent ? "Precipitación probable" : base} ${when}.${e.probabilityMissing ? " Probabilidad parcialmente disponible." : ""}`;
  });
  if (!messages.length) {
    if (probability !== null) messages.push("Baja probabilidad de precipitación.");
    else if (amount === null) messages.push("Sin datos suficientes.");
    else if (amounts.some(value => value > 0)) messages.push("El modelo prevé cantidades pequeñas de precipitación, inferiores a 0,1 mm por hora; probabilidad no disponible.");
    else messages.push("Sin precipitación prevista por el modelo en las horas disponibles; probabilidad no disponible.");
  }
  return { probability, amount, incomplete, messages };
}
export function windLevel(hour: Pick<WeatherHour, "wind" | "gusts">) {
  if ((hour.wind ?? 0) >= 40 || (hour.gusts ?? 0) >= 60) return 2;
  if ((hour.wind ?? 0) >= 25 || (hour.gusts ?? 0) >= 40) return 1;
  return hour.wind === null || hour.gusts === null ? null : 0;
}
export function windSummary(hours: WeatherHour[], timezone: string) {
  const levels = hours.map(windLevel), known = finiteValues(levels), level = known.length ? Math.max(...known) : null;
  const groups: { start: number; end: number }[] = [];
  if (level !== null && level > 0) hours.forEach((h, i) => {
    if (levels[i] !== level) return;
    const last = groups.at(-1);
    if (last?.end === h.time) last.end += 3600; else groups.push({ start: h.time, end: h.time + 3600 });
  });
  return { level, wind: maximum(hours.map(h => h.wind)), gusts: maximum(hours.map(h => h.gusts)), incomplete: hours.some(h => h.wind === null || h.gusts === null), message: level === null ? "Sin datos suficientes de viento." : level === 0 ? "No se prevé viento molesto para estar afuera." : `${level === 2 ? "Viento fuerte: puede interferir con actividades al aire libre" : "Viento molesto para estar afuera"}: ${groups.map(g => period(g.start, g.end, timezone)).join("; ")}.` };
}
export function clothingLevel(value: number) { return value >= 23 ? 0 : value >= 18 ? 1 : value >= 10 ? 2 : 3; }
export const clothingLabels = ["Manga corta", "Capa liviana", "Abrigo", "Abrigo más pesado"];
export function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
export function clothingSummary(hours: WeatherHour[], timezone: string) {
  const definitions = [{ label: "Esta madrugada", start: 0, end: 6 }, { label: "Mañana", start: 6, end: 12 }, { label: "Tarde", start: 12, end: 20 }, { label: "Noche", start: 20, end: 24 }];
  const bands = definitions.flatMap(b => {
    const band = hours.filter(h => { const hour = localTime(h.time, timezone).hour; return hour >= b.start && hour < b.end; });
    const values = finiteValues(band.map(h => h.apparent));
    if (!values.length) return [];
    const min = Math.min(...values), max = Math.max(...values), value = median(values), level = clothingLevel(value);
    const additions: string[] = [];
    if (clothingLevel(min) > level) additions.push("Sumá una capa en las horas más frescas.");
    if (max >= 32) additions.push(`Calor fuerte: hidratate y buscá sombra${b.start < 20 ? "; de día, usá protección solar" : ""}.`);
    if (band.some(h => (windLevel(h) ?? 0) >= 1)) additions.push("Llevá protección contra el viento.");
    if (precipitationEpisodes(band).length) additions.push("Llevá protección contra la precipitación.");
    return [{ label: b.label, min, max, value, level, additions, incomplete: values.length !== band.length }];
  });
  const changes = bands.slice(1).flatMap((b, i) => {
    const previous = bands[i];
    if (b.level === previous.level) return [];
    return [`${clothingLabels[previous.level]} ${previous.label === "Tarde" ? "por la tarde" : previous.label === "Mañana" ? "por la mañana" : "esta madrugada"}; ${b.level > previous.level ? `llevá ${clothingLabels[b.level].toLowerCase()} para ${b.label === "Noche" ? "volver de noche" : b.label === "Tarde" ? "la tarde" : "la mañana"}` : `podés usar ${clothingLabels[b.level].toLowerCase()} ${b.label === "Noche" ? "por la noche" : b.label === "Tarde" ? "por la tarde" : "por la mañana"}`}.`];
  });
  return { bands, changes };
}
export function summarize(hours: WeatherHour[], timezone: string, context = hours) {
  const temperatures = finiteValues(hours.map(h => h.temperature));
  return { rain: rainSummary(hours, timezone, context), wind: windSummary(hours, timezone), clothing: clothingSummary(hours, timezone), min: temperatures.length ? Math.min(...temperatures) : null, max: maximum(hours.map(h => h.temperature)) };
}
