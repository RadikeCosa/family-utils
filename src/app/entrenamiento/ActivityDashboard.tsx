"use client";
import { useEffect, useRef, useState } from "react";
import { updateNavigation, useNavigationQuery } from "@/components/platform/navigation";
import { diaryRequest } from "@/lib/training/diary-client";
import { PERIODS, requestedMonth, requestedSeriesPage, type AnalyticsPeriod, type AnalyticsDetailResponse } from "@/lib/training/analytics";
import { duration, rangeLabel } from "./activity-format";
import ActivityDetails from "./ActivityDetails";
import styles from "./activity-dashboard.module.css";
export const periodLabels: Record<AnalyticsPeriod, string> = { "4-semanas": "4 semanas", semana: "Esta semana", mes: "Este mes", todo: "Todo" };
type ActivityMeasure = "days" | "sessions" | "time";
function measureParam(measure: ActivityMeasure) { return measure === "days" ? null : measure === "sessions" ? "sesiones" : "tiempo"; }
function delta(value: number) { return `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value)}`; }
export default function ActivityDashboard() {
  const params = useNavigationQuery(), raw = params.get("periodo"), period = PERIODS.includes(raw as AnalyticsPeriod) ? raw as AnalyticsPeriod : "4-semanas";
  const rawMonth = params.get("mes"), rawPage = params.get("paginaSerie"), rawMeasure = params.get("medidaSerie");
  const measure: ActivityMeasure = rawMeasure === "dias" ? "days" : rawMeasure === "sesiones" ? "sessions" : rawMeasure === "tiempo" ? "time" : "days";
  const normalizedMeasure = measureParam(measure);
  let month: string | null = null, seriesPage: string | null = null;
  try { month = requestedMonth(rawMonth); } catch { /* Normalize invalid navigation below. */ }
  try { const page = requestedSeriesPage(rawPage); seriesPage = page ? String(page) : null; } catch { /* Normalize invalid navigation below. */ }
  const requestKey = new URLSearchParams({ period, ...(month ? {month} : {}), ...(seriesPage ? {seriesPage} : {}) }).toString();
  const [loaded, setLoaded] = useState<{ key: string; value: AnalyticsDetailResponse } | null>(null), [error, setError] = useState(""), [refresh, setRefresh] = useState(0), [loading, setLoading] = useState(true);
  const focusOnLoad = useRef<"calendar"|"series"|null>(null);
  const data = loaded?.key === requestKey ? loaded.value : null;
  useEffect(() => { const patch: Record<string,string|null> = {}; if (raw && raw !== period) patch.periodo = null; if(rawMonth !== month) patch.mes = month; if(rawPage !== seriesPage) patch.paginaSerie = seriesPage; if(rawMeasure !== normalizedMeasure) patch.medidaSerie = normalizedMeasure; if(Object.keys(patch).length) updateNavigation(patch,"replace"); }, [raw,period,rawMonth,month,rawPage,seriesPage,rawMeasure,normalizedMeasure]);
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => { if (!controller.signal.aborted) { setLoading(true); setError(""); setLoaded(null); } });
    void diaryRequest<AnalyticsDetailResponse>(`analytics?${requestKey}`, { signal: controller.signal }).then(result => { if (!controller.signal.aborted) setLoaded({key:requestKey,value:result}); }).catch(error => { if (!controller.signal.aborted) setError(error.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [requestKey, refresh]);
  useEffect(() => { if (data) { const patch: Record<string,string|null> = {}; if (month && data.calendar.month !== month) patch.mes = data.calendar.month; const page = data.series.page ? String(data.series.page) : null; if (page !== seriesPage) patch.paginaSerie = page; if (Object.keys(patch).length) updateNavigation(patch,"replace"); } }, [data,month,seriesPage]);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") setRefresh(value => value + 1); };
    window.addEventListener("focus", refresh); document.addEventListener("visibilitychange", refresh);
    const midnight = data ? setTimeout(refresh, Math.max(1, new Date(data.nextDayAt).getTime() - Date.now() + 50)) : undefined;
    return () => { window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); clearTimeout(midnight); };
  }, [data]);
  useEffect(() => { if(data && focusOnLoad.current) { document.getElementById(focusOnLoad.current === "calendar" ? "activity-calendar-month" : "activity-evolution-title")?.focus(); focusOnLoad.current=null; } },[data]);
  function navigateDetail(values: Record<string,string|null>, target: "calendar"|"series") { focusOnLoad.current=target; updateNavigation(values,"replace"); }
  function changeMeasure(value: ActivityMeasure) { updateNavigation({ medidaSerie: measureParam(value) },"replace"); }
  const m = data?.metrics, prev = data?.comparison?.metrics;
  const coverage = m ? `${m.durationSessions} de ${m.sessions} sesiones con duración` : "";
  return <section className={styles.dashboard} aria-labelledby="activity-dashboard-title">
    <header className={styles.heading}><div><p className={styles.kicker}>TU ACTIVIDAD, EN PERSPECTIVA</p><h2 id="activity-dashboard-title">Cada día suma</h2><p>Una mirada a lo que venís haciendo.</p></div><span className={styles.badge}>Solo tu actividad</span></header>
    <div className={styles.periods} role="group" aria-label="Período del resumen">{PERIODS.map(item => <button key={item} aria-pressed={period === item} onClick={() => { focusOnLoad.current=null; updateNavigation({ periodo: item, mes: null, paginaSerie: null }, "replace"); }}>{periodLabels[item]}</button>)}</div>
    {loading && <p role="status">Cargando tu resumen…</p>}
    {error && <div role="alert"><p>{error}</p><button onClick={() => setRefresh(value => value + 1)}>Reintentar</button></div>}
    {data && m && <><p className={styles.range}>{rangeLabel(data.range)}</p>
      {!m.sessions && <p role="status">No hay actividad registrada en este período. Podés registrar lo que hiciste en el Diario.</p>}
      <div className={styles.metrics}>
        <Metric title="Días activos" value={String(m.activeDays)} note="Días con al menos una sesión" comparison={prev ? `${delta(m.activeDays - prev.activeDays)} días` : undefined} />
        <Metric title="Sesiones realizadas" value={String(m.sessions)} note="Cada actividad registrada cuenta una sesión" comparison={prev ? `${delta(m.sessions - prev.sessions)} sesiones` : undefined} />
        <Metric title="Tiempo acumulado de sesiones" value={duration(m.durationSessions ? m.durationSeconds : null)} note={coverage} comparison={prev?.durationSessions && m.durationSessions ? `${m.durationSeconds >= prev.durationSeconds ? "+" : "−"}${duration(Math.abs(m.durationSeconds - prev.durationSeconds))}` : undefined} />
        <Metric title="Duración promedio por sesión" value={duration(m.averageSeconds)} note={coverage} />
      </div>
      <div className={styles.highlights} aria-label="Constancia en todo tu historial">
        <article className={styles.highlight}><span>Racha actual</span><strong>{data.streaks.currentWeeks} {data.streaks.currentWeeks===1 ? "semana" : "semanas"}</strong><small>{data.streaks.currentWeeks ? "Semanas consecutivas con actividad" : "Sin actividad esta semana o la anterior"}</small></article>
        <article className={styles.highlight}><span>Racha máxima</span><strong>{data.streaks.longestWeeks} {data.streaks.longestWeeks===1 ? "semana" : "semanas"}</strong><small>Mejor secuencia histórica</small></article>
        <article className={`${styles.highlight} ${styles.bestWeek}`}><span>Semana más activa</span>{data.bestWeek ? <><strong>{data.bestWeek.activeDays} {data.bestWeek.activeDays===1 ? "día" : "días"}</strong><small>{rangeLabel(data.bestWeek)} · todo el historial</small></> : <><strong>Sin datos</strong><small>Todavía no hay actividad completada</small></>}</article>
      </div>
      {data.comparison && <div className={styles.comparison}><p>Comparado con {rangeLabel(data.comparison.range)}.</p>{data.comparison.differentLength && <p>Los períodos tienen distinta cantidad de días: el mes anterior es más corto.</p>}<p>Duración registrada: actual {m.durationSessions}/{m.sessions}; anterior {prev!.durationSessions}/{prev!.sessions} sesiones.</p>{m.durationSessions * prev!.sessions !== prev!.durationSessions * m.sessions && <p>La cobertura de duración es diferente; el cambio de tiempo puede reflejar registros incompletos.</p>}</div>}
      {data.comparisonOmitted === "insufficient-history" && <p className={styles.comparison}>Sin comparación: el período anterior comienza antes de tu primera actividad registrada.</p>}
      <ActivityDetails data={data} measure={measure} onMeasureChange={changeMeasure} onNavigate={navigateDetail} />
    </>}
  </section>;
}
function Metric({ title, value, note, comparison }: { title: string; value: string; note: string; comparison?: string }) {
  return <article className={styles.metric}><h3>{title}</h3><strong>{value}</strong><p>{note}</p>{comparison && <span>{comparison} respecto del período anterior</span>}</article>;
}
