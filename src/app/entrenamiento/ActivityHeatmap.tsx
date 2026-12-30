"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { activityYear, activityDayLabel, durationLevel, type ActivityDay } from "@/lib/training/activity-month";
import { diaryRequest } from "@/lib/training/diary-client";
import { LatestRead } from "@/lib/training/month-reader";
import type { DiaryContext } from "@/lib/training/diary";
import { formatActivityDuration } from "@/lib/training/timing";
import { addCivilDays } from "@/lib/calendar/civil";
import styles from "./activity-heatmap.module.css";

type YearSummary = DiaryContext & { year: string; firstYear: string; days: ActivityDay[] };
const subscribeHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;
export default function ActivityHeatmap({ today, selected, refresh, onSelect, onToday, onDay }: {
  today: string; selected: string; refresh: number; onSelect: (date: string) => void;
  onToday: (date: string) => void; onDay: (day: ActivityDay) => void;
}) {
  const year = selected.slice(0, 4);
  const hydrated = useSyncExternalStore(subscribeHydration, clientSnapshot, serverSnapshot);
  const [reader] = useState(() => new LatestRead<YearSummary>());
  const state = useSyncExternalStore(reader.subscribe, reader.getSnapshot, reader.getServerSnapshot);
  const [firstYear, setFirstYear] = useState(today.slice(0, 4));
  const [focused, setFocused] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const weeks = activityYear(Number(year));
  const data = state.key === year && state.status === "ready" ? state.value : null;
  const days = new Map(data?.days.map(day => [day.date, day]));
  const load = useCallback(() => reader.load(year, async signal => {
      const result = await diaryRequest<YearSummary>(`summary?year=${year}`, { signal });
      if (result.year !== year || !Array.isArray(result.days)) throw new Error("No se pudo consultar el año.");
      if (!signal.aborted) { onToday(result.today); setFirstYear(result.firstYear); }
      return result;
    }), [reader, year, onToday]);
  useEffect(() => {
    void load();
    return reader.cancel;
  }, [load, reader, refresh]);
  useEffect(() => {
    const day = data?.days.find(item => item.date === selected);
    if (day) onDay(day);
  }, [data, selected, onDay]);
  const loaded = !!data;
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = year === today.slice(0, 4) ? scroller.current.scrollWidth : 0;
  }, [year, today, loaded]);
  const total = data?.days.reduce((sum, day) => sum + (day.durationSeconds ?? 0), 0) ?? 0;
  const sessions = data?.days.reduce((sum, day) => sum + day.counts.training_completed, 0) ?? 0;
  const known = data?.days.reduce((sum, day) => sum + day.durationSessions, 0) ?? 0;
  const years = Array.from({ length: Number(today.slice(0, 4)) - Math.min(Number(firstYear), Number(today.slice(0, 4)) - 4) + 1 }, (_, i) => String(Number(today.slice(0, 4)) - i));
  if (!years.includes(year)) years.push(year);

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, date: string) {
    const offsets: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };
    if (!(event.key in offsets)) return;
    event.preventDefault();
    const next = addCivilDays(date, offsets[event.key]);
    if (next.startsWith(year)) scroller.current?.querySelector<HTMLButtonElement>(`button[data-date="${next}"]`)?.focus();
  }
  return <section className={styles.panel} aria-labelledby="heatmap-title">
    <div className={styles.heading}>
      <div><h2 id="heatmap-title">Día por día</h2>
        {data && <p>{known ? `${formatActivityDuration(total)} en ${year}${known < sessions ? " · tiempo parcial" : ""}` : `${sessions} sesiones en ${year}`}</p>}
      </div>
      <div className={styles.year}><label htmlFor="heatmap-year">Año</label><select id="heatmap-year" disabled={!hydrated} value={year} onChange={event => onSelect(event.target.value === today.slice(0, 4) ? today : `${event.target.value}-12-31`)}>{years.map(value => <option key={value}>{value}</option>)}</select></div>
    </div>
    {!data && state.status !== "error" && <p role="status">Cargando actividad anual…</p>}
    {state.status === "error" && <div role="alert"><p>{state.error}</p><button type="button" onClick={() => void load()}>Reintentar</button></div>}
    <div className={styles.scroll} ref={scroller} role="region" aria-label="Mapa anual de actividad" tabIndex={0}>
      <div className={styles.chart} style={{ gridTemplateColumns: `28px repeat(${weeks.length}, 13px)` }}>
        <div className={styles.months}>{weeks.map((week, index) => <span key={week.start} style={{ gridColumn: index + 2 }}>{week.monthLabel}</span>)}</div>
        <div className={styles.weekdays} aria-hidden="true"><span>Lun</span><span>Mié</span><span>Vie</span></div>
        {weeks.flatMap((week, column) => week.days.map((date, row) => {
          if (!date) return null;
          const day = days.get(date);
          const future = date > today;
          const rest = !!day?.counts.rest_completed;
          const duration = day?.durationSeconds ?? null;
          const label = activityDayLabel(date, today, day?.counts ?? null, state.status === "error") +
            (duration !== null ? ` Tiempo acumulado ${formatActivityDuration(duration)}.` : "") +
            (day && day.durationSessions < day.counts.training_completed ? " Tiempo incompleto." : "");
          return <button type="button" key={date} data-date={date} data-level={durationLevel(duration)}
            data-rest={rest || undefined} data-unknown={!!day && day.counts.training_completed > 0 && duration === null || undefined} data-future={future || undefined} aria-current={date === today ? "date" : undefined}
            tabIndex={(focused?.startsWith(year) ? focused : selected) === date ? 0 : -1} onFocus={() => setFocused(date)}
            aria-pressed={date === selected} aria-label={label} title={label}
            style={{ gridColumn: column + 2, gridRow: row + 2 }}
            className={styles.cell} onKeyDown={event => moveFocus(event, date)} onClick={() => onSelect(date)} />;
        }))}
      </div>
    </div>
    <div className={styles.legend}>
      <span className={styles.legendItem}><i className={styles.emptyKey} aria-hidden="true" /> Sin registro</span>
      <span className={styles.legendItem}><i className={styles.restKey} aria-hidden="true" /> Descanso</span>
      <span className={styles.legendItem}><i className={styles.unknownKey} aria-hidden="true" /> Actividad sin duración</span>
      <span className={styles.legendItem}><i className={styles.futureKey} aria-hidden="true" /> Futuro</span>
      <span className={styles.scale}>Minutos diarios
        <span className={styles.swatches}>{["Hasta 15", "16 a 30", "31 a 60", "Más de 60"].map((label, index) => <span className={styles.legendItem} key={label}><i data-level={index + 1} aria-hidden="true" />{label}</span>)}</span>
      </span>
    </div>
  </section>;
}
