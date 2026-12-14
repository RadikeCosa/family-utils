"use client";
import { useState } from "react";
import { updateNavigation } from "@/components/platform/navigation";
import { type AnalyticsDetailResponse } from "@/lib/training/analytics";
import { duration, rangeLabel, shortDate } from "./activity-format";
import styles from "./activity-dashboard.module.css";
const number = new Intl.NumberFormat("es-AR"), percent = new Intl.NumberFormat("es-AR", { style:"percent",maximumFractionDigits:0 });
export default function ActivityDetails({ data }: { data: AnalyticsDetailResponse }) {
  const [measure,setMeasure] = useState<"days"|"time">("days"), {series,calendar,details} = data;
  const maximum = Math.max(1,...series.items.map(item=>measure === "days" ? item.metrics.activeDays : item.metrics.durationSeconds));
  const monthLabel = new Intl.DateTimeFormat("es-AR", {timeZone:"UTC",month:"long",year:"numeric"}).format(new Date(`${calendar.month}-01T12:00:00Z`));
  return <>
    <section className={styles.panel} aria-labelledby="activity-evolution-title"><div className={styles.panelHeader}><h3 id="activity-evolution-title">Tu ritmo {series.unit === "week" ? "semana a semana" : "mes a mes"}</h3><div className={styles.periods} role="group" aria-label="Medida del gráfico"><button aria-pressed={measure==="days"} onClick={()=>setMeasure("days")}>Días</button><button aria-pressed={measure==="time"} onClick={()=>setMeasure("time")}>Tiempo</button></div></div>
      <p>Los tramos parciales incluyen solo las fechas del período. No se proyectan días ni minutos.</p>
      <ol className={styles.bars} aria-label="Evolución de actividad">{series.items.map(item=>{
        const m=item.metrics, value=measure==="days" ? m.activeDays : m.durationSeconds;
        return <li key={item.key}><div className={styles.barLabel}><span>{rangeLabel(item)}</span>{item.partial && <small>Parcial</small>}</div><div className={styles.track} aria-hidden="true"><span style={{width:`${value/maximum*100}%`}} /></div><strong>{measure==="days" ? `${number.format(value)} ${value===1 ? "día" : "días"}` : m.durationSessions ? duration(value) : m.sessions ? "Sin duración" : "Sin actividad"}</strong>{measure==="time" && m.sessions>0 && <small>{m.durationSessions}/{m.sessions} sesiones con duración</small>}</li>;
      })}</ol>
      {series.pageCount>1 && <nav className={styles.panelHeader} aria-label="Páginas de evolución"><button disabled={series.page>=series.pageCount-1} onClick={()=>updateNavigation({paginaSerie:String(series.page+1)},"replace")}>Más antiguas</button><span>Página {series.page+1} de {series.pageCount}</span><button disabled={series.page===0} onClick={()=>updateNavigation({paginaSerie:series.page===1 ? null : String(series.page-1)},"replace")}>Más recientes</button></nav>}
    </section>
    <section className={styles.calendarPanel} aria-labelledby="activity-calendar-title"><div className={styles.panelHeader}><h3 id="activity-calendar-title">Tus días en movimiento</h3><span>Una fecha, todas sus sesiones</span></div>
      <div className={styles.panelHeader}><button aria-label="Mes anterior del calendario" disabled={!calendar.previous} onClick={()=>updateNavigation({mes:calendar.previous},"replace")}>←</button><p aria-live="polite">{monthLabel}</p><button aria-label="Mes siguiente del calendario" disabled={!calendar.next} onClick={()=>updateNavigation({mes:calendar.next},"replace")}>→</button></div>
      <div className={styles.calendarWeek} aria-hidden="true">{["L","M","X","J","V","S","D"].map((label,i)=><span key={i}>{label}</span>)}</div>
      <ol className={styles.calendar} aria-label={`Actividad de ${monthLabel}`}>{calendar.days.map(day=><li key={day.date}><button disabled={!day.inRange} aria-current={day.date===data.today ? "date" : undefined} data-active={day.sessions>0 || undefined} aria-label={`${shortDate(day.date)}: ${!day.inRange ? "fuera del período" : day.sessions ? `${day.sessions} ${day.sessions===1 ? "sesión realizada" : "sesiones realizadas"}. Abrir Diario` : "sin actividad registrada. Abrir Diario"}`} onClick={()=>updateNavigation({seccion:null,fecha:day.date,detalle:null,periodo:data.period,mes:calendar.month},"push")}><span>{Number(day.date.slice(-2))}</span><small>{day.sessions ? day.sessions : "·"}</small></button></li>)}</ol>
      <p className={styles.legend}>Verde: actividad registrada · Sin marca: sin actividad registrada. No implica descanso.</p>
    </section>
    <div className={styles.detailGrid}><section className={styles.panel} aria-labelledby="activity-duration-title"><h3 id="activity-duration-title">Un poco más de perspectiva</h3><dl className={styles.facts}><div><dt>Sesión más larga</dt><dd>{duration(details.longestSeconds)}</dd></div><div><dt>Última actividad del período</dt><dd>{details.lastActivity ? shortDate(details.lastActivity) : "Sin datos"}</dd></div></dl><p>Duración registrada en {data.metrics.durationSessions} de {data.metrics.sessions} sesiones.</p></section>
      <section className={styles.panel} aria-labelledby="activity-effort-title"><h3 id="activity-effort-title">Cómo se sintió</h3><p>{details.effort.recorded} de {data.metrics.sessions} sesiones con intensidad registrada.</p>{details.effort.recorded ? <ul className={styles.effort}>{([["soft","Suave · 1–3"],["moderate","Moderada · 4–7"],["hard","Muy intensa · 8–10"]] as const).map(([key,label])=><li key={key}><span>{label}</span><strong>{number.format(details.effort[key])} · {percent.format(details.effort[key]/details.effort.recorded)}</strong><div className={styles.track} aria-hidden="true"><span style={{width:`${details.effort[key]/details.effort.recorded*100}%`}} /></div></li>)}</ul> : <p>Sin intensidad informada en este período.</p>}</section></div>
  </>;
}
