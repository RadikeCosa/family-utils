"use client";
import { useEffect, useRef, useState } from "react";
import { updateNavigation, useNavigationQuery } from "@/components/platform/navigation";
import { diaryRequest } from "@/lib/training/diary-client";
import { PERIODS, requestedMonth, requestedSeriesPage, type AnalyticsPeriod, type AnalyticsDetailResponse } from "@/lib/training/analytics";
import { duration, rangeLabel } from "./activity-format";
import ActivityEvolution from "./ActivityEvolution";
import styles from "./activity-dashboard.module.css";
export const periodLabels: Record<AnalyticsPeriod, string> = { "4-semanas": "4 semanas", semana: "Esta semana", mes: "Este mes", todo: "Todo" };
export default function ActivityDashboard() {
  const params = useNavigationQuery(), raw = params.get("periodo"), period = PERIODS.includes(raw as AnalyticsPeriod) ? raw as AnalyticsPeriod : "4-semanas";
  const rawMonth = params.get("mes"), rawPage = params.get("paginaSerie"), rawMeasure = params.get("medidaSerie");
  const normalizedMeasure = null;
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
  const m = data?.metrics;
  const coverage = m ? `${m.durationSessions} de ${m.sessions} sesiones con duración` : "";
  return <section className={styles.dashboard} aria-labelledby="activity-dashboard-title">
    <header className={styles.heading}><h2 id="activity-dashboard-title">Tu actividad</h2></header>
    <div className={styles.periods} role="group" aria-label="Período del resumen">{PERIODS.map(item => <button key={item} aria-pressed={period === item} onClick={() => { focusOnLoad.current=null; updateNavigation({ periodo: item, mes: null, paginaSerie: null }, "replace"); }}>{periodLabels[item]}</button>)}</div>
    {loading && <p role="status">Cargando tu resumen…</p>}
    {error && <div role="alert"><p>{error}</p><button onClick={() => setRefresh(value => value + 1)}>Reintentar</button></div>}
    {data && m && <><p className={styles.range}>{rangeLabel(data.range)}</p>
      {!m.sessions && <p role="status">No hay actividad registrada en este período. Podés registrar lo que hiciste en el Diario.</p>}
      <div className={styles.metrics}>
        <Metric title="Días activos" value={String(m.activeDays)} />
        <Metric title="Tiempo registrado" value={duration(m.durationSessions ? m.durationSeconds : null)} note={m.durationSessions < m.sessions ? coverage : undefined} />
        <Metric title="Constancia" value={`${data.streaks.currentWeeks} ${data.streaks.currentWeeks === 1 ? "semana" : "semanas"}`} note="Racha actual · historial" />
      </div>
      <ActivityEvolution data={data} onNavigate={navigateDetail} />
    </>}
  </section>;
}
function Metric({ title, value, note }: { title: string; value: string; note?: string }) {
  return <article className={styles.metric}><h3>{title}</h3><strong>{value}</strong>{note && <p>{note}</p>}</article>;
}
