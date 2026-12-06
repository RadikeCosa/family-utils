"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigationQuery, updateNavigation } from "@/components/platform/navigation";
import { forecastDates, localTime, maximum, remainingHours, summarize } from "@/lib/weather/rules";
import { FALLBACK_MS, FRESH_MS } from "@/lib/weather/cache";
import type { WeatherResult } from "@/lib/weather/types";
import { placeLabel } from "@/lib/weather/places";
import Places from "./Places";
import { HourlyForecast, WeatherSummary, weatherNumber as number } from "./WeatherDetails";
import styles from "./weather.module.css";
export default function WeatherApp({ geolocation = false }: { geolocation?: boolean }) {
  const [data, setData] = useState<WeatherResult | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), [now, setNow] = useState(0);
  const query = useNavigationQuery();
  const sequence = useRef(0);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (signal?.aborted) return;
    const requestId = ++sequence.current;
    setBusy(true);
    try {
      const response = await fetch("/api/weather", { cache: "no-store", signal });
      if (!response.ok) {
        if ([401, 403, 404].includes(response.status) && !signal?.aborted) setData(null);
        throw new Error("No pudimos consultar el pronóstico. Reintentá en unos minutos.");
      }
      const result: WeatherResult = await response.json();
      if (!signal?.aborted && requestId === sequence.current) { setData(result); setError(""); setNow(Date.now() / 1000); }
    } catch (e) { if (!signal?.aborted && requestId === sequence.current) setError(e instanceof Error ? e.message : "No pudimos consultar el pronóstico."); }
    finally { if (!signal?.aborted && requestId === sequence.current) setBusy(false); }
  }, []);
  const placeChanged = useCallback(() => { updateNavigation({ fecha: null }); void refresh(); }, [refresh]);
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => void refresh(controller.signal));
    const tick = () => { if (document.visibilityState === "visible") { setNow(Date.now() / 1000); void refresh(controller.signal); } };
    const timer = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [refresh]);
  const age = data?.fetchedAt ? now * 1000 - Date.parse(data.fetchedAt) : Infinity;
  const forecast = age >= 0 && age <= FALLBACK_MS ? data?.forecast : null;
  const stale = data?.stale || age >= FRESH_MS;
  const timezone = forecast?.timezone ?? data?.place.timezone ?? "America/Argentina/Salta";
  const today = localTime(now, timezone).date;
  const hours = forecast ? remainingHours(forecast.hours, now) : [];
  const dates = forecastDates(forecast?.hours ?? [], now, timezone);
  const requested = query.get("fecha"), day = requested && dates.includes(requested) ? requested : dates[0];
  useEffect(() => { if (requested && forecast && !dates.includes(requested)) updateNavigation({ fecha: null }); }, [requested, forecast, dates]);
  const selectedHours = hours.filter(h => localTime(h.time, timezone).date === day), summary = summarize(selectedHours, timezone, hours);
  const dayOptions = useMemo(() => forecastDates(forecast?.hours ?? [], now, timezone).map(date => {
    const values = remainingHours(forecast?.hours ?? [], now).filter(h => localTime(h.time, timezone).date === date);
    const temperatures = values.flatMap(h => h.temperature === null ? [] : [h.temperature]);
    return { date, min: temperatures.length ? Math.min(...temperatures) : null, max: maximum(temperatures), probability: maximum(values.map(h => h.probability)), gusts: maximum(values.map(h => h.gusts)) };
  }), [forecast, now, timezone]);
  const dateLabel = (date: string) => new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
  return <main data-app-frame className={styles.page} aria-busy={busy}>
    <header className={styles.header}>
      <Link data-legacy-chrome href="/">← Aplicaciones</Link>
      <p className={styles.eyebrow}>PARA ORGANIZAR EL DÍA</p><h1>Clima</h1>
      <h2>{data ? placeLabel(data.place) : "Neuquén"}</h2>
      <p className={styles.locationContext}>{data ? `${data.place.province}, ${data.place.country}` : "Argentina"}</p>
      <div className={styles.updated}><p>{data?.fetchedAt ? `Consultado ${new Intl.DateTimeFormat("es-AR", { timeZone: timezone, dateStyle: "short", timeStyle: "short", hourCycle: "h23" }).format(new Date(data.fetchedAt))} · hora local` : "Pronóstico por hora"}</p>
        <button type="button" disabled={busy} onClick={() => void refresh()}>{busy ? "Consultando…" : "Volver a consultar"}</button></div>
    </header>
    <Places onChange={placeChanged} geolocation={geolocation} />
    {busy && forecast && data ? <p role="status" className={styles.hint}>Actualizando. Mientras tanto ves la última consulta de {placeLabel(data.place)}.</p> : null}
    {error ? <p role="alert" className={styles.notice}>{error}</p> : null}
    {stale && forecast ? <p role="status" className={styles.notice}>Datos desactualizados. No pudimos renovar el pronóstico; las recomendaciones pueden haber cambiado.</p> : null}
    {!forecast ? <p role="status">{busy ? "Cargando pronóstico…" : "Pronóstico no disponible. Podés reintentar en unos minutos."}</p> : <>
      <div className={styles.sectionHeading}><h2 className={styles.sectionTitle}>Próximos 7 días</h2><a href="#hourly-title">Ver hora por hora ↓</a></div>
      <p className={styles.hint}>Elegí un día para ver sus horarios y recomendaciones. Hoy incluye solo las horas que quedan.</p>
      <nav className={styles.days} aria-label="Elegir día del pronóstico">{dayOptions.map(({date, min, max, probability, gusts}) => {
        return <button type="button" key={date} aria-pressed={day === date} onClick={() => updateNavigation({ fecha: date === today ? null : date }, "push")}>
          <strong>{date === today ? "Hoy" : dateLabel(date)}</strong><span>Mín {number(min, "°")} · Máx {number(max, "°")}</span><span>Precip.: {number(probability, "%")} · Ráf. {number(gusts)} km/h</span>
        </button>;
      })}</nav>
      <h2>{day === today ? "Lo que queda de hoy" : day ? dateLabel(day) : "Sin horas disponibles"}</h2>
      <p className={styles.hint}>{day === today ? "Desde la hora actual hasta medianoche." : "Resumen del día completo."} Temperatura: mínima {number(summary.min, "°")}, máxima {number(summary.max, "°")}.</p>
      <WeatherSummary summary={summary} isToday={day === today} />
      <HourlyForecast hours={selectedHours} timezone={timezone} />
    </>}
    <footer className={styles.footer}>Pronóstico: <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Lugares: <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>. Horarios aproximados. Recomendaciones generales calculadas por Family Utils.</footer>
  </main>;
}
