import { clothingLabels, localTime, type summarize } from "@/lib/weather/rules";
import type { WeatherHour } from "@/lib/weather/types";
import styles from "./weather.module.css";

const formatter = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
export const weatherNumber = (value: number | null, unit = "") =>
  value === null || !Number.isFinite(value) ? "Sin datos" : `${formatter.format(value)}${unit}`;

export function WeatherSummary({ summary, isToday }: { summary: ReturnType<typeof summarize>; isToday: boolean }) {
  const firstBand = summary.clothing.bands[0];
  const windLabels = ["Sin aviso", "Molesto", "Fuerte"];
  const bandLabel = (label: string) => !isToday && label === "Esta madrugada" ? "Madrugada" : label;
  const bandHours: Record<string,string> = { "Esta madrugada":"00–06 h", "Mañana":"06–12 h", "Tarde":"12–20 h", "Noche":"20–24 h" };
  return <><nav className={styles.atAGlance} aria-label="Resumen rápido del día">
    <a href="#rain-title"><span>Lluvia</span><strong>{weatherNumber(summary.rain.probability, "%")}</strong><small>máxima horaria</small></a>
    <a href="#wind-title"><span>Viento</span><strong>{summary.wind.level === null ? "Sin datos" : windLabels[summary.wind.level]}</strong><small>ver horarios</small></a>
    <a href="#clothes-title"><span>Ropa</span><strong>{firstBand ? clothingLabels[firstBand.level] : "Sin datos"}</strong><small>{firstBand ? bandLabel(firstBand.label).toLowerCase() : "ver detalle"}</small></a>
  </nav><div className={styles.summary}>
    <section className={styles.card} aria-labelledby="rain-title">
      <h3 id="rain-title">Lluvia</h3>
      {summary.rain.messages.map((message, i) => <p className={styles.verdict} key={i}>{message}</p>)}
      <dl className={styles.metrics}>
        <div><dt>Probabilidad máxima</dt><dd>{weatherNumber(summary.rain.probability, "%")}</dd></div>
        <div><dt>{summary.rain.incomplete ? "Cantidad parcial" : "Cantidad prevista"}</dt><dd>{weatherNumber(summary.rain.amount, " mm")}</dd></div>
      </dl>
      <p className={styles.hint}>El porcentaje es el mayor de una hora, no la probabilidad del día completo.</p>
      {summary.rain.incomplete ? <p className={styles.hint}>Cobertura incompleta de precipitación.</p> : null}
    </section>
    <section className={`${styles.card} ${summary.wind.level === 2 ? styles.strongWind : summary.wind.level === 1 ? styles.noticeWind : ""}`} aria-labelledby="wind-title">
      <h3 id="wind-title">Viento</h3>
      <p className={styles.verdict}>{summary.wind.message}</p>
      <dl className={styles.metrics}>
        <div><dt>Viento sostenido máximo</dt><dd>{weatherNumber(summary.wind.wind, " km/h")}</dd></div>
        <div><dt>Ráfagas máximas</dt><dd>{weatherNumber(summary.wind.gusts, " km/h")}</dd></div>
      </dl>
      <p className={styles.hint}>Las ráfagas son picos breves: pueden molestar aunque el viento sostenido sea menor.</p>
      {summary.wind.incomplete ? <p className={styles.hint}>Cobertura incompleta de viento.</p> : null}
    </section>
    <section className={`${styles.card} ${styles.clothing}`} aria-labelledby="clothes-title">
      <h3 id="clothes-title">Qué ponerse</h3>
      {summary.clothing.changes.length ? <p className={styles.verdict}>{isToday ? summary.clothing.changes.at(-1) : summary.clothing.changes.at(-1)!.replace("esta madrugada","de madrugada")}</p> : null}
      {summary.clothing.changes.length > 1 ? <details className={styles.moreAdvice}><summary>Otros cambios de abrigo</summary>{summary.clothing.changes.slice(0,-1).map(change => <p key={change}>{isToday ? change : change.replace("esta madrugada","de madrugada")}</p>)}</details> : null}
      {summary.clothing.bands.length ? <div className={styles.bands}>{summary.clothing.bands.map(b => <div className={styles.band} key={b.label}>
        <h4>{bandLabel(b.label)} <span className={styles.bandHours}>{bandHours[b.label]}</span></h4><p className={styles.garment}>{clothingLabels[b.level]}</p>
        <p className={styles.hint}>Sensación entre {weatherNumber(b.min, "°")} y {weatherNumber(b.max, "°")}.</p>
        {b.additions.map(a => <p className={styles.advice} key={a}>{a}</p>)}
        {b.incomplete ? <p className={styles.hint}>Datos parciales de sensación térmica.</p> : null}
      </div>)}</div> : <p>Sin datos suficientes de sensación térmica.</p>}
    </section>
  </div></>;
}

export function HourlyForecast({ hours, timezone }: { hours: WeatherHour[]; timezone: string }) {
  return <section className={styles.card} aria-labelledby="hourly-title">
    <h2 id="hourly-title">Hora por hora</h2>
    <p className={styles.hint}>Temperatura y sensación en °C; precipitación en % y mm; viento y ráfagas en km/h.</p>
    <div className={styles.tableWrap} role="region" aria-label="Detalle horario desplazable" tabIndex={0}>
      <table><caption>Horarios locales · estimaciones por hora</caption>
        <thead><tr><th scope="col">Hora</th><th scope="col">Temp.<span>Sensación</span></th><th scope="col">Precip.<span>Prob. / mm</span></th><th scope="col">Viento<span>Ráfagas</span></th></tr></thead>
        <tbody>{hours.map(h => <tr key={h.time}>
          <th scope="row">{localTime(h.time, timezone).clock}</th>
          <td><strong>{weatherNumber(h.temperature, "°")}</strong><span><span className={styles.srOnly}>Sensación: </span>{weatherNumber(h.apparent, "°")}</span></td>
          <td><strong>{weatherNumber(h.probability, "%")}</strong><span>{weatherNumber(h.precipitation, " mm")}</span></td>
          <td><strong>{weatherNumber(h.wind)}</strong><span><span className={styles.srOnly}>Ráfagas: </span>{weatherNumber(h.gusts)}</span></td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
