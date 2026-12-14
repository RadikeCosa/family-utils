"use client";
import { updateNavigation } from "@/components/platform/navigation";
import { type AnalyticsDetailResponse } from "@/lib/training/analytics";
import { duration, rangeLabel, shortDate } from "./activity-format";
import styles from "./activity-dashboard.module.css";
const number = new Intl.NumberFormat("es-AR"), percent = new Intl.NumberFormat("es-AR", { style:"percent",maximumFractionDigits:0 });
type Measure = "days" | "sessions" | "time";
function shortBucketLabel(start: string, unit: "week" | "month") {
  return new Intl.DateTimeFormat("es-AR", { timeZone:"UTC", ...(unit === "month" ? { month:"short" as const } : { day:"numeric" as const, month:"short" as const }) }).format(new Date(`${start}T12:00:00Z`)).replaceAll(".","");
}
function compactDuration(seconds: number) {
  if (seconds === 0) return "0m";
  if (seconds >= 3600) return `${Math.floor(seconds/3600)}h`;
  if (seconds >= 60) return `${Math.round(seconds/60)}m`;
  return `${seconds}s`;
}
function exactValue(item: AnalyticsDetailResponse["series"]["items"][number], measure: Measure) {
  const m=item.metrics;
  if(measure==="days") return `${number.format(m.activeDays)} ${m.activeDays===1 ? "día activo" : "días activos"}`;
  if(measure==="sessions") return `${number.format(m.sessions)} ${m.sessions===1 ? "sesión" : "sesiones"}`;
  if(!m.durationSessions) return m.sessions ? `Sin duración registrada en ${m.sessions} ${m.sessions===1 ? "sesión" : "sesiones"}` : "Sin actividad";
  return `${duration(m.durationSeconds)}; duración en ${m.durationSessions} de ${m.sessions} sesiones`;
}
export default function ActivityDetails({ data, measure, onMeasureChange, onNavigate }: { data: AnalyticsDetailResponse; measure:Measure; onMeasureChange:(measure:Measure)=>void; onNavigate:(values:Record<string,string|null>, target:"calendar"|"series")=>void }) {
  const {series,calendar,details} = data;
  const maximum = measure === "days" ? series.scale.maxActiveDays : measure === "sessions" ? series.scale.maxSessions : series.scale.maxDurationSeconds ?? 0;
  const monthLabel = new Intl.DateTimeFormat("es-AR", {timeZone:"UTC",month:"long",year:"numeric"}).format(new Date(`${calendar.month}-01T12:00:00Z`));
  return <>
    <section className={styles.panel} aria-labelledby="activity-evolution-title"><div className={styles.panelHeader}><div><h3 id="activity-evolution-title" tabIndex={-1}>Tu ritmo {series.unit === "week" ? "semana a semana" : "mes a mes"}</h3><p className={styles.chartSubhead}>{series.unit === "week" ? "Cada barra representa una semana." : "Cada barra representa un mes."} Escala común a todo el período.</p></div><div className={styles.periods} role="group" aria-label="Medida del gráfico"><button aria-pressed={measure==="days"} onClick={()=>onMeasureChange("days")}>Días</button><button aria-pressed={measure==="sessions"} onClick={()=>onMeasureChange("sessions")}>Sesiones</button><button aria-pressed={measure==="time"} onClick={()=>onMeasureChange("time")}>Tiempo</button></div></div>
      <figure className={styles.chart} aria-describedby="activity-chart-description">
        <ol className={styles.barChart} data-testid="activity-series-bars" aria-hidden="true">{series.items.map(item=>{
          const m=item.metrics,value=measure==="days"?m.activeDays:measure==="sessions"?m.sessions:m.durationSessions?m.durationSeconds:null;
          const height=value===null||maximum===0?0:Math.max(value>0?3:0,value/maximum*100);
          const valueLabel=measure==="days"?`${m.activeDays}d`:measure==="sessions"?String(m.sessions):value===null?(m.sessions?"s/d":"—"):compactDuration(value);
          return <li key={item.key} title={`${rangeLabel(item)}: ${exactValue(item,measure)}${item.partial?"; tramo parcial":""}`}>
            <strong className={styles.chartValue}>{valueLabel}</strong>
            <div className={styles.barTrack}><span style={{height:`${height}%`}} /></div>
            <span className={styles.chartLabel}>{shortBucketLabel(item.start,series.unit)}{item.partial&&<sup>*</sup>}</span>
            {measure==="time"&&m.sessions>0&&<small className={styles.chartCoverage}>{m.durationSessions}/{m.sessions}</small>}
          </li>;
        })}</ol>
        <figcaption id="activity-chart-description" className={styles.srOnly}>Evolución de actividad. {series.items.map(item=>`${rangeLabel(item)}: ${exactValue(item,measure)}${item.partial?", tramo parcial":""}.`).join(" ")}</figcaption>
      </figure>
      {measure==="time"&&<p className={styles.chartLegend}>s/d = sin duración registrada · x/y = sesiones con duración · 0m indica cero registrado.</p>}
      {series.items.some(item=>item.partial)&&<p className={styles.chartLegend}>* Tramo parcial: solo incluye fechas dentro del período, sin proyección.</p>}
      <details className={styles.textData}><summary>Ver valores con sus rangos</summary><ol>{series.items.map(item=><li key={item.key}><strong>{rangeLabel(item)}</strong>: {exactValue(item,measure)}{item.partial?" · tramo parcial":""}</li>)}</ol></details>
      {series.pageCount>1 && <nav className={styles.seriesPagination} aria-label="Páginas de evolución"><button disabled={series.page>=series.pageCount-1} onClick={()=>onNavigate({paginaSerie:String(series.page+1)},"series")}>Más antiguas</button><span>Página {series.page+1} de {series.pageCount}</span><button disabled={series.page===0} onClick={()=>onNavigate({paginaSerie:series.page===1 ? null : String(series.page-1)},"series")}>Más recientes</button></nav>}
    </section>
    <section className={styles.calendarPanel} aria-labelledby="activity-calendar-title"><div className={styles.panelHeader}><h3 id="activity-calendar-title">Tus días en movimiento</h3><span>Una fecha, todas sus sesiones</span></div>
      <div className={styles.panelHeader}><button aria-label="Mes anterior del calendario" disabled={!calendar.previous} onClick={()=>onNavigate({mes:calendar.previous},"calendar")}>←</button><p id="activity-calendar-month" tabIndex={-1} aria-live="polite">{monthLabel}</p><button aria-label="Mes siguiente del calendario" disabled={!calendar.next} onClick={()=>onNavigate({mes:calendar.next},"calendar")}>→</button></div>
      <div className={styles.calendarWeek} aria-hidden="true">{["L","M","X","J","V","S","D"].map((label,i)=><span key={i}>{label}</span>)}</div>
      <ol className={styles.calendar} aria-label={`Actividad de ${monthLabel}`}>{calendar.days.map(day=><li key={day.date}><button disabled={!day.inRange} aria-current={day.date===data.today ? "date" : undefined} data-active={day.sessions>0 || undefined} aria-label={`${shortDate(day.date)}: ${!day.inRange ? "fuera del período" : day.sessions ? `${day.sessions} ${day.sessions===1 ? "sesión realizada" : "sesiones realizadas"}. Abrir Diario` : "sin actividad registrada. Abrir Diario"}`} onClick={()=>updateNavigation({seccion:null,fecha:day.date,detalle:null,periodo:data.period,mes:calendar.month},"push")}><span>{Number(day.date.slice(-2))}</span><small>{day.sessions ? day.sessions : "·"}</small></button></li>)}</ol>
      <p className={styles.legend}>Verde: actividad registrada · Sin marca: sin actividad registrada. No implica descanso.</p>
    </section>
    <div className={styles.detailGrid}><section className={styles.panel} aria-labelledby="activity-duration-title"><h3 id="activity-duration-title">Un poco más de perspectiva</h3><dl className={styles.facts}><div><dt>Sesión más larga</dt><dd>{duration(details.longestSeconds)}</dd></div><div><dt>Última actividad del período</dt><dd>{details.lastActivity ? shortDate(details.lastActivity) : "Sin datos"}</dd></div></dl><p>Duración registrada en {data.metrics.durationSessions} de {data.metrics.sessions} sesiones.</p></section>
      <section className={styles.panel} aria-labelledby="activity-effort-title"><h3 id="activity-effort-title">Cómo se sintió</h3><p>{details.effort.recorded} de {data.metrics.sessions} sesiones con intensidad registrada.</p>{details.effort.recorded ? <ul className={styles.effort}>{([["soft","Suave · 1–3"],["moderate","Moderada · 4–7"],["hard","Muy intensa · 8–10"]] as const).map(([key,label])=><li key={key}><span>{label}</span><strong>{number.format(details.effort[key])} · {percent.format(details.effort[key]/details.effort.recorded)}</strong><div className={styles.track} aria-hidden="true"><span style={{width:`${details.effort[key]/details.effort.recorded*100}%`}} /></div></li>)}</ul> : <p>Sin intensidad informada en este período.</p>}</section></div>
  </>;
}
