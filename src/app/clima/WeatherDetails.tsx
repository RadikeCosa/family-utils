import { clothingLabels, localTime, type summarize } from "@/lib/weather/rules";
import { pressureReading, type pressureSummary } from "@/lib/weather/pressure";
import type { WeatherHour } from "@/lib/weather/types";
import styles from "./weather.module.css";

const formatter = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
export const weatherNumber = (value: number | null, unit = "") =>
  value === null || !Number.isFinite(value) ? "Sin datos" : `${formatter.format(value)}${unit}`;

export function WeatherSummary({ summary, isToday, pressure, timezone }: { summary: ReturnType<typeof summarize>; isToday: boolean; pressure: ReturnType<typeof pressureSummary>; timezone: string }) {
  const firstBand = summary.clothing.bands[0];
  const windLabels = ["Sin aviso", "Molesto", "Fuerte"];
  const bandLabel = (label: string) => !isToday && label === "Esta madrugada" ? "Madrugada" : label;
  const bandHours: Record<string,string> = { "Esta madrugada":"00–06 h", "Mañana":"06–12 h", "Tarde":"12–20 h", "Noche":"20–24 h" };
  return <><nav className={styles.atAGlance} aria-label="Resumen rápido del día">
    <a href="#rain-title"><span>Lluvia</span><strong>{weatherNumber(summary.rain.probability, "%")}</strong><small>máxima horaria</small></a>
    <a href="#wind-title"><span>Viento</span><strong>{summary.wind.level === null ? "Sin datos" : windLabels[summary.wind.level]}</strong><small>ver horarios</small></a>
    <a href="#clothes-title"><span>Ropa</span><strong>{firstBand ? clothingLabels[firstBand.level] : "Sin datos"}</strong><small>{firstBand ? bandLabel(firstBand.label).toLowerCase() : "ver detalle"}</small></a>
    <a href="#pressure-title"><span>Presión</span><strong>{pressure.reading?.text ?? "Sin datos"}</strong>{pressure.reading ? <PressureBadge reading={pressure.reading} /> : <small>ver detalle</small>}</a>
  </nav><div className={styles.summary}>
    <section className={styles.card} aria-labelledby="rain-title">
      <h3 id="rain-title">Lluvia</h3>
      {summary.rain.messages.map((message, i) => <p className={styles.verdict} key={i}>{message}</p>)}
      <dl className={styles.metrics}>
        <div><dt>Probabilidad máxima</dt><dd>{weatherNumber(summary.rain.probability, "%")}</dd></div>
        <div><dt>{summary.rain.incomplete ? "Cantidad parcial" : "Cantidad prevista"}</dt><dd>{weatherNumber(summary.rain.amount, " mm")}</dd></div>
      </dl>
      <details className={styles.moreAdvice}><summary>Cómo se interpreta la precipitación</summary><p className={styles.hint}>El porcentaje es el mayor de una hora, no la probabilidad del día completo.</p></details>
      {summary.rain.incomplete ? <p className={styles.hint}>Cobertura incompleta de precipitación.</p> : null}
    </section>
    <section className={`${styles.card} ${summary.wind.level === 2 ? styles.strongWind : summary.wind.level === 1 ? styles.noticeWind : ""}`} aria-labelledby="wind-title">
      <h3 id="wind-title">Viento</h3>
      <p className={styles.verdict}>{summary.wind.message}</p>
      <dl className={styles.metrics}>
        <div><dt>Viento sostenido máximo</dt><dd>{weatherNumber(summary.wind.wind, " km/h")}</dd></div>
        <div><dt>Ráfagas máximas</dt><dd>{weatherNumber(summary.wind.gusts, " km/h")}</dd></div>
      </dl>
      <details className={styles.moreAdvice}><summary>Cómo se interpreta el viento</summary><p className={styles.hint}>Las ráfagas son picos breves: pueden molestar aunque el viento sostenido sea menor.</p></details>
      {summary.wind.incomplete ? <p className={styles.hint}>Cobertura incompleta de viento.</p> : null}
    </section>
    <section className={`${styles.card} ${styles.pressureCard}`} aria-labelledby="pressure-title">
      <h3 id="pressure-title" tabIndex={-1}>Presión atmosférica</h3>
      <p className={styles.hint}>{isToday ? `Estimación de la hora en curso${pressure.currentTime === null ? "" : ` · ${localTime(pressure.currentTime, timezone).clock} h`}` : "Mediana del día"}</p>
      <p className={styles.pressureValue}>{pressure.reading?.text ?? "Sin datos"}</p>
      {pressure.reading ? <><PressureBadge reading={pressure.reading} />{isToday ? <p className={styles.pressureLegend}>{pressure.reading.legend}</p> : null}</> : null}
      <dl className={styles.metrics}>
        <div><dt>Mínima{isToday ? " restante" : " del día"}</dt><dd>{pressure.min?.text ?? "Sin datos"}</dd></div>
        <div><dt>Máxima{isToday ? " restante" : " del día"}</dt><dd>{pressure.max?.text ?? "Sin datos"}</dd></div>
      </dl>
      {pressure.available === 0 ? <p className={styles.hint}>Sin datos de presión.</p> : pressure.partial ? <p className={styles.hint}>Cobertura parcial de presión: {pressure.available}/{pressure.expected} horas. Rango{isToday ? "" : " y mediana"} con datos disponibles.</p> : null}
      <details className={styles.moreAdvice}><summary>Cómo se interpreta la presión</summary>
        <p className={styles.hint}>Presión ajustada al nivel del mar. Rangos orientativos: baja por debajo de 1010 hPa; normal entre 1010 y 1020 hPa inclusive; alta por encima de 1020 hPa. El número y el badge usan el mismo valor redondeado a un decimal. Los sistemas de alta y baja presión también dependen del entorno meteorológico; este valor no determina por sí solo lluvia o buen tiempo.</p>
        <p className={styles.hint}>La meteorosensibilidad se refiere a la sensibilidad percibida ante cambios del tiempo. Podés observar tu descanso, concentración o sensación de pesadez sin atribuirlos automáticamente a la presión. Estas observaciones no predicen energía ni ánimo; son información general de bienestar, no médica.</p>
      </details>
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

export function PressureBadge({ reading }: { reading: NonNullable<ReturnType<typeof pressureReading>> }) {
  return <span className={`${styles.pressureBadge} ${styles[reading.state]}`}>{reading.label}</span>;
}

function HourPressure({ value }: { value: number | null }) {
  const reading = pressureReading(value);
  return reading ? <><strong>{reading.text}</strong><PressureBadge reading={reading} /></> : <span>Sin datos</span>;
}

export function HourlyForecast({ hours, timezone }: { hours: WeatherHour[]; timezone: string }) {
  return <section className={styles.card} aria-labelledby="hourly-title">
    <h2 id="hourly-title">Hora por hora</h2>
    <p className={styles.hint}>Horarios locales · estimaciones por hora.</p>
    <div className={styles.hourlyMobile}>
      {hours.map(h => <details className={styles.hourRow} key={h.time}>
        <summary><strong>{localTime(h.time, timezone).clock}</strong><span>{weatherNumber(h.temperature, " °C")}</span><span><span className={styles.srOnly}>Probabilidad de precipitación: </span>{weatherNumber(h.probability, "%")}</span></summary>
        <dl className={styles.hourMetrics}>
          <div><dt>Sensación</dt><dd>{weatherNumber(h.apparent, " °C")}</dd></div>
          <div><dt>Precipitación</dt><dd>{weatherNumber(h.precipitation, " mm")}</dd></div>
          <div><dt>Viento</dt><dd>{weatherNumber(h.wind, " km/h")}</dd></div>
          <div><dt>Ráfagas</dt><dd>{weatherNumber(h.gusts, " km/h")}</dd></div>
          <div className={styles.hourPressure}><dt>Presión</dt><dd><HourPressure value={h.pressureMsl} /></dd></div>
        </dl>
      </details>)}
    </div>
    <div className={styles.tableWrap} role="region" aria-label="Detalle horario desplazable" tabIndex={0}>
      <table><caption>Temperatura y sensación en °C; precipitación en % y mm; viento y ráfagas en km/h; presión en hPa.</caption>
        <thead><tr><th scope="col">Hora</th><th scope="col">Temp.<span>Sensación</span></th><th scope="col">Precip.<span>Prob. / mm</span></th><th scope="col">Viento<span>Ráfagas</span></th><th scope="col">Presión</th></tr></thead>
        <tbody>{hours.map(h => <tr key={h.time}>
          <th scope="row">{localTime(h.time, timezone).clock}</th>
          <td><strong>{weatherNumber(h.temperature, "°")}</strong><span><span className={styles.srOnly}>Sensación: </span>{weatherNumber(h.apparent, "°")}</span></td>
          <td><strong>{weatherNumber(h.probability, "%")}</strong><span>{weatherNumber(h.precipitation, " mm")}</span></td>
          <td><strong>{weatherNumber(h.wind)}</strong><span><span className={styles.srOnly}>Ráfagas: </span>{weatherNumber(h.gusts)}</span></td>
          <td><HourPressure value={h.pressureMsl} /></td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
