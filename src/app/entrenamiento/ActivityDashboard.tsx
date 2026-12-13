"use client";
import { useEffect, useState } from "react";
import { updateNavigation, useNavigationQuery } from "@/components/platform/navigation";
import { diaryRequest } from "@/lib/training/diary-client";
import { PERIODS, type AnalyticsPeriod, type AnalyticsResponse, type DateRange } from "@/lib/training/analytics";
import styles from "./activity-dashboard.module.css";
export const periodLabels: Record<AnalyticsPeriod, string> = { "4-semanas": "4 semanas", semana: "Esta semana", mes: "Este mes", todo: "Todo" };
export function shortDate(day: string) { return new Intl.DateTimeFormat("es-AR", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }).format(new Date(`${day}T12:00:00Z`)); }
export function rangeLabel(range: DateRange) { return `${shortDate(range.start)} al ${shortDate(range.end)}`; }
export function duration(seconds: number | null) {
  if (seconds === null) return "Sin datos";
  const n = Math.round(seconds), hours = Math.floor(n / 3600), minutes = Math.floor(n % 3600 / 60), rest = n % 60;
  return [hours ? `${hours} h` : "", minutes ? `${minutes} min` : "", rest ? `${rest} s` : ""].filter(Boolean).join(" ") || "0 min";
}
function delta(value: number) { return `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value)}`; }
export default function ActivityDashboard() {
  const params = useNavigationQuery(), raw = params.get("periodo"), period = PERIODS.includes(raw as AnalyticsPeriod) ? raw as AnalyticsPeriod : "4-semanas";
  const [data, setData] = useState<AnalyticsResponse | null>(null), [error, setError] = useState(""), [refresh, setRefresh] = useState(0), [loading, setLoading] = useState(true);
  useEffect(() => { if (raw && raw !== period) updateNavigation({ periodo: null }, "replace"); }, [raw, period]);
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => { if (!controller.signal.aborted) { setLoading(true); setError(""); setData(null); } });
    void diaryRequest<AnalyticsResponse>(`analytics?period=${period}`, { signal: controller.signal }).then(result => { if (!controller.signal.aborted) setData(result); }).catch(error => { if (!controller.signal.aborted) setError(error.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [period, refresh]);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") setRefresh(value => value + 1); };
    window.addEventListener("focus", refresh); document.addEventListener("visibilitychange", refresh);
    const midnight = data ? setTimeout(refresh, Math.max(1, new Date(data.nextDayAt).getTime() - Date.now() + 50)) : undefined;
    return () => { window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); clearTimeout(midnight); };
  }, [data]);
  const m = data?.metrics, prev = data?.comparison?.metrics;
  const coverage = m ? `${m.durationSessions} de ${m.sessions} sesiones con duración` : "";
  return <section className={styles.dashboard} aria-labelledby="activity-dashboard-title">
    <header className={styles.heading}><div><p className={styles.eyebrow}>TU ACTIVIDAD, EN PERSPECTIVA</p><h2 id="activity-dashboard-title">Cada día suma</h2><p>Una mirada a lo que venís haciendo.</p></div><span className={styles.badge}>Solo tu actividad</span></header>
    <div className={styles.periods} role="group" aria-label="Período del resumen">{PERIODS.map(item => <button key={item} aria-pressed={period === item} onClick={() => updateNavigation({ periodo: item }, "replace")}>{periodLabels[item]}</button>)}</div>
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
      {data.comparison && <div className={styles.comparison}><p>Comparado con {rangeLabel(data.comparison.range)}.</p>{data.comparison.differentLength && <p>Los períodos tienen distinta cantidad de días: el mes anterior es más corto.</p>}<p>Duración registrada: actual {m.durationSessions}/{m.sessions}; anterior {prev!.durationSessions}/{prev!.sessions} sesiones.</p>{m.durationSessions * prev!.sessions !== prev!.durationSessions * m.sessions && <p>La cobertura de duración es diferente; el cambio de tiempo puede reflejar registros incompletos.</p>}</div>}
      {data.comparisonOmitted === "insufficient-history" && <p className={styles.comparison}>Sin comparación: el período anterior comienza antes de tu primera actividad registrada.</p>}
    </>}
  </section>;
}
function Metric({ title, value, note, comparison }: { title: string; value: string; note: string; comparison?: string }) {
  return <article className={styles.metric}><h3>{title}</h3><strong>{value}</strong><p>{note}</p>{comparison && <span>{comparison} respecto del período anterior</span>}</article>;
}
