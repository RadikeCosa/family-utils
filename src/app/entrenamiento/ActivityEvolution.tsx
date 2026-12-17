"use client";
import { updateNavigation } from "@/components/platform/navigation";
import type { AnalyticsDetailResponse } from "@/lib/training/analytics";
import { rangeLabel } from "./activity-format";
import styles from "./activity-dashboard.module.css";
export default function ActivityEvolution({ data, onNavigate }: { data: AnalyticsDetailResponse; onNavigate: (values: Record<string,string|null>, target: "series") => void }) {
  const { series } = data;
  return <section className={styles.panel} aria-labelledby="activity-evolution-title">
    <div className={styles.panelHeader}><h3 id="activity-evolution-title" tabIndex={-1}>{series.unit === "week" ? "Días activos por semana" : "Días activos por mes"}</h3></div>
    <ol className={styles.simpleChart}>{series.items.map(item => <li key={item.key}>
      <button aria-label={`${rangeLabel(item)}: ${item.metrics.activeDays} días activos${item.partial ? ", período parcial" : ""}. Ver actividades`} onClick={() => updateNavigation({ seccion: null, fecha: null, detalle: null, desde: item.start, hasta: item.end }, "push")}>
        <strong>{item.metrics.activeDays}</strong><span className={styles.simpleTrack} aria-hidden="true"><span style={{ height: `${series.scale.maxActiveDays ? item.metrics.activeDays / series.scale.maxActiveDays * 100 : 0}%` }} /></span>
        <span>{new Intl.DateTimeFormat("es-AR", { timeZone: "UTC", month: "short", ...(series.unit === "week" ? { day: "numeric" } : { year: "2-digit" }) }).format(new Date(`${item.start}T12:00:00Z`))}{item.partial ? "*" : ""}</span>
      </button>
    </li>)}</ol>
    {series.items.some(item => item.partial) && <p className={styles.chartLegend}>* Período parcial</p>}
    {series.pageCount > 1 && <nav className={styles.seriesPagination} aria-label="Evolución"><button disabled={series.page >= series.pageCount - 1} onClick={() => onNavigate({ paginaSerie: String(series.page + 1) }, "series")}>Anteriores</button><button disabled={series.page === 0} onClick={() => onNavigate({ paginaSerie: series.page === 1 ? null : String(series.page - 1) }, "series")}>Recientes</button></nav>}
  </section>;
}
