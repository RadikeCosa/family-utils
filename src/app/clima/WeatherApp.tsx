"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigationQuery, updateNavigation } from "@/components/platform/navigation";
import { clothingLabels, forecastDates, localTime, maximum, remainingHours, summarize } from "@/lib/weather/rules";
import { FALLBACK_MS, FRESH_MS } from "@/lib/weather/cache";
import type { WeatherResult } from "@/lib/weather/types";
import Places from "./Places";
import styles from "./weather.module.css";
const number = (value: number | null, unit = "") => value === null || !Number.isFinite(value) ? "Sin datos" : `${Math.round(value * 10) / 10}${unit}`;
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
  const dateLabel = (date: string) => new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
  return <main data-app-frame className={styles.page}>
    <header className={styles.header}>
      <Link data-legacy-chrome href="/">← Aplicaciones</Link>
      <p className={styles.eyebrow}>PARA ORGANIZAR EL DÍA</p><h1>Clima</h1>
      <h2>{data?.place.name ?? "Neuquén capital"}</h2>
      <p>{data ? `${data.place.province}, ${data.place.country}` : "Argentina"}</p>
      <p>{data?.fetchedAt ? `Consultado ${new Intl.DateTimeFormat("es-AR", { timeZone: timezone, dateStyle: "short", timeStyle: "short", hourCycle: "h23" }).format(new Date(data.fetchedAt))} · hora local` : "Pronóstico por hora"}</p>
      <button type="button" disabled={busy} onClick={() => void refresh()}>{busy ? "Consultando…" : "Volver a consultar"}</button>
    </header>
    <Places onChange={placeChanged} geolocation={geolocation} />
    {error ? <p role="alert" className={styles.notice}>{error}</p> : null}
    {stale && forecast ? <p role="status" className={styles.notice}>Datos desactualizados. No pudimos renovar el pronóstico; las recomendaciones pueden haber cambiado.</p> : null}
    {!forecast ? <p role="status">{busy ? "Cargando pronóstico…" : "Pronóstico no disponible. Podés reintentar en unos minutos."}</p> : <>
      <nav className={styles.days} aria-label="Elegir día del pronóstico">{dates.map(date => {
        const values = hours.filter(h => localTime(h.time, timezone).date === date), s = summarize(values, timezone);
        return <button type="button" key={date} aria-pressed={day === date} onClick={() => updateNavigation({ fecha: date === today ? null : date }, "push")}>
          <strong>{date === today ? "Hoy" : dateLabel(date)}</strong><span>{number(s.min, "°")} / {number(s.max, "°")}</span><span>Precip.: {number(s.rain.probability, "%")}</span><span>Ráfagas: {number(maximum(values.map(h => h.gusts)), " km/h")}</span>
        </button>;
      })}</nav>
      <h2>{day === today ? "Lo que queda de hoy" : day ? dateLabel(day) : "Sin horas disponibles"}</h2>
      <div className={styles.summary}>
        <section className={styles.card} aria-labelledby="rain-title"><h3 id="rain-title">Lluvia</h3>
          {summary.rain.messages.map((message, i) => <p key={i}>{message}</p>)}
          <p>Máxima probabilidad horaria: {number(summary.rain.probability, "%")}.</p><p>{summary.rain.incomplete ? "Cantidad en horas disponibles" : "Cantidad prevista"}: {number(summary.rain.amount, " mm")}.</p>
          {summary.rain.incomplete ? <p>Cobertura incompleta de precipitación.</p> : null}
        </section>
        <section className={styles.card} aria-labelledby="wind-title"><h3 id="wind-title">Viento</h3><p>{summary.wind.message}</p><p>Máximo sostenido: {number(summary.wind.wind, " km/h")}. Ráfagas: {number(summary.wind.gusts, " km/h")}.</p>{summary.wind.incomplete ? <p>Cobertura incompleta de viento.</p> : null}</section>
        <section className={styles.card} aria-labelledby="clothes-title"><h3 id="clothes-title">Qué ponerse</h3>
          {summary.clothing.bands.length ? summary.clothing.bands.map(b => <div key={b.label}><h4>{b.label}: {clothingLabels[b.level]}</h4><p>Sensación entre {number(b.min, "°")} y {number(b.max, "°")}.</p>{b.additions.map(a => <p key={a}>{a}</p>)}{b.incomplete ? <p>Datos parciales de sensación térmica.</p> : null}</div>) : <p>Sin datos suficientes de sensación térmica.</p>}
          {summary.clothing.changes.map(change => <p key={change}><strong>{change}</strong></p>)}
        </section>
      </div>
      <section className={styles.card} aria-labelledby="hourly-title"><h2 id="hourly-title">Hora por hora</h2><div className={styles.tableWrap} role="region" aria-label="Detalle horario desplazable" tabIndex={0}><table><caption>Horarios locales · estimaciones por hora</caption><thead><tr><th scope="col">Hora</th><th scope="col">Temperatura</th><th scope="col">Sensación</th><th scope="col">Probabilidad</th><th scope="col">Precipitación</th><th scope="col">Viento</th><th scope="col">Ráfagas</th></tr></thead><tbody>{selectedHours.map(h => <tr key={h.time}><th scope="row">{localTime(h.time, timezone).clock}</th><td>{number(h.temperature, " °C")}</td><td>{number(h.apparent, " °C")}</td><td>{number(h.probability, " %")}</td><td>{number(h.precipitation, " mm")}</td><td>{number(h.wind, " km/h")}</td><td>{number(h.gusts, " km/h")}</td></tr>)}</tbody></table></div></section>
    </>}
    <footer className={styles.footer}>Pronóstico: <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Lugares: <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>. Horarios aproximados. Recomendaciones generales calculadas por Family Utils.</footer>
  </main>;
}
