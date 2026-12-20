"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { activityMonth, activityDayLabel, durationLevel, compactDuration, type ActivityDay, type MonthWeek } from "@/lib/training/activity-month";
import { LatestRead } from "@/lib/training/month-reader";
import { civilLabel } from "@/lib/calendar/civil";
import { diaryRequest } from "@/lib/training/diary-client";
import type { DiaryContext } from "@/lib/training/diary";
import styles from "./activity-month.module.css";

type WeekSummary = DiaryContext & { days: ActivityDay[] };
export default function ActivityMonth({ today, selected, refresh, onSelect, onToday, onDay }: { today: string; selected: string; refresh: number; onSelect: (date: string) => void; onToday: (date: string) => void; onDay: (day: ActivityDay) => void }) {
  const month = activityMonth(today);
  return <section className={styles.panel} aria-labelledby="activity-month-title">
    <div className={styles.monthHeading}><div><p className={styles.kicker}>DÍA POR DÍA</p><h2 id="activity-month-title">{month.label}</h2></div></div>

    <div className={styles.calendarScroll} role="region" aria-label="Calendario mensual de actividad" tabIndex={0}>
      <div className={styles.calendar}><div className={styles.weekdays} aria-hidden="true">{["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map(day => <span key={day}>{day}</span>)}</div>{month.weeks.map(week => <WeekRow key={week.start} week={week} today={today} selected={selected} refresh={refresh} onSelect={onSelect} onToday={onToday} onDay={onDay} />)}</div>
    </div>
    <div className={styles.legend} aria-label="Leyenda de duración"><span>Tiempo diario</span>{["Sin actividad", "Hasta 15 min", "Hasta 30 min", "Hasta 60 min", "Más de 60 min"].map((label, level) => <span className={styles.legendItem} key={label}><i data-level={level} aria-hidden="true" />{label}</span>)}<span>D: descanso</span><span>~: tiempo parcial</span></div>
  </section>;
}
function WeekRow({ week, today, selected, refresh, onSelect, onToday, onDay }: { week: MonthWeek; today: string; selected: string; refresh: number; onSelect: (date: string) => void; onToday: (date: string) => void; onDay: (day: ActivityDay) => void }) {
  const [reader] = useState(() => new LatestRead<WeekSummary>());
  const state = useSyncExternalStore(reader.subscribe, reader.getSnapshot, reader.getServerSnapshot);
  const dates = week.days.filter((date): date is string => date !== null).join(",");
  const load = useCallback(() => reader.load(week.start, async signal => {
    const result = await diaryRequest<WeekSummary>(`summary?weekStart=${week.start}`, { signal });
    if (!Array.isArray(result.days) || dates.split(",").some(date => !result.days.some(item => item.date === date))) throw new Error("No se pudo consultar la semana completa.");
    if (!signal.aborted) onToday(result.today);
    return result;
  }), [reader, week.start, dates, onToday]);
  useEffect(() => { void load(); return reader.cancel; }, [load, reader, refresh]);
  useEffect(() => {
    if (state.status === "ready") {
      const day = state.value?.days.find(item => item.date === selected);
      if (day) onDay(day);
    }
  }, [state, selected, onDay]);
  const loading = state.status === "idle" || state.status === "loading", failed = state.status === "error";
  return <div className={styles.weekRow}>
    <ol className={styles.cells} aria-label={`Semana del ${civilLabel(week.start)}`} aria-busy={loading}>{week.days.map((date, i) => {
      if (!date) return <li key={`empty-${i}`} aria-hidden="true" className={styles.spacer} />;
      const day = !loading && !failed ? state.value?.days.find(item => item.date === date) : null;
      const counts = day?.counts ?? null;
      const partial = !!day && day.durationSessions < day.counts.training_completed;
      const duration = day?.durationSeconds ?? null;
      const label = duration == null ? partial ? "Sin tiempo" : "" : compactDuration(duration) + (partial ? "~" : "");
      return <li key={date}><button type="button" className={styles.day} data-date={date} data-future={date > today || undefined} aria-label={activityDayLabel(date, today, counts, failed) + (duration == null ? "" : ` Tiempo acumulado conocido: ${duration} segundos.`) + (partial ? " Duración incompleta." : "")} aria-pressed={selected === date} aria-current={date === today ? "date" : undefined} onClick={() => onSelect(date)}><span className={styles.dayNumber}>{Number(date.slice(-2))}</span><span className={styles.square} data-level={day ? durationLevel(duration) : undefined} aria-hidden="true">{loading ? "…" : failed ? "?" : label || (counts?.rest_completed ? "D" : "")}</span></button></li>;
    })}</ol>
    {loading && <p className={styles.weekStatus} role="status">Cargando semana del {week.start}…</p>}
    {failed && <div role="alert" className={styles.weekError}><p>Datos no disponibles para la semana del {week.start}. {state.error}</p><button type="button" onClick={() => void load()}>Reintentar semana del {week.start}</button></div>}
  </div>;
}
