"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { civilLabel } from "@/lib/calendar/civil";
import { useDetailTitle } from "@/components/platform/navigation";
import { LatestRead } from "@/lib/training/month-reader";
import { diaryRequest, type EntryPage, type EntryResponse } from "@/lib/training/diary-client";
import { entryTitle, statusLabel, type DiaryContent } from "@/lib/training/diary";
import { formatActivityDuration } from "@/lib/training/timing";
import styles from "./activity-month.module.css";
import TimerDiaryObservations from "./TimerDiaryObservations";

export default function ActivityDayDetails({ date, lastYear, detailId, refresh, onOpen, onClose, onDetailDate, onUnavailable, timerDiaryScope }: { date: string; lastYear: string; detailId: string | null; refresh: number; onOpen: (id: string) => void; onClose: () => void; onDetailDate: (date: string) => void; onUnavailable: () => void; timerDiaryScope?: string }) {
  const [listReader] = useState(() => new LatestRead<EntryPage>()), [detailReader] = useState(() => new LatestRead<EntryResponse>());
  const list = useSyncExternalStore(listReader.subscribe, listReader.getSnapshot, listReader.getServerSnapshot);
  const detail = useSyncExternalStore(detailReader.subscribe, detailReader.getSnapshot, detailReader.getServerSnapshot);
  const loadList = useCallback((cursor?: string) => listReader.load(date, signal => diaryRequest<EntryPage>(`entries?date=${date}&archived=false${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { signal }), cursor ? (previous, next) => ({ ...next, items: [...previous.items, ...next.items] }) : undefined), [date, listReader]);
  useEffect(() => { void loadList(); return listReader.cancel; }, [loadList, listReader, refresh]);
  const loadDetail = useCallback(() => {
    if (!detailId) return;
    return detailReader.load(detailId, async signal => {
      const response = await diaryRequest<EntryResponse>(`entries/${encodeURIComponent(detailId)}`, { signal }).catch(error => {
        if (!signal.aborted && error.status === 404) onUnavailable();
        throw error;
      });
      if (signal.aborted) return response;
      if (response.item.archivedAt || response.item.date.slice(0, 4) > lastYear) { onUnavailable(); throw new Error("Este enlace no está disponible."); }
      onDetailDate(response.item.date); return response;
    });
  }, [detailId, detailReader, lastYear, onDetailDate, onUnavailable]);
  useEffect(() => { if (detailId) void loadDetail(); else detailReader.cancel(); return detailReader.cancel; }, [detailId, detailReader, loadDetail, refresh]);
  const item = detailId && detail.key === detailId && detail.status === "ready" ? detail.value?.item : null;
  useDetailTitle(item ? entryTitle(item) : null);
  const heading = useRef<HTMLHeadingElement>(null), itemId = item?.id;
  useEffect(() => { if (itemId) heading.current?.focus(); }, [itemId]);
  const page = list.key === date ? list.value : null, loading = list.key !== date || list.status === "loading" || list.status === "idle";
  return <section className={styles.dayDetails} aria-labelledby="activity-day-title">
    <div className={styles.detailHeading}><h2 id="activity-day-title">{civilLabel(date)}</h2></div>
    {detailId && <section className={styles.entryDetail} aria-labelledby={item ? "entry-detail-title" : undefined} aria-label={item ? undefined : "Detalle de la anotación"}>
      <button type="button" onClick={onClose}>Cerrar detalle</button>
      {detail.status === "loading" || detail.status === "idle" || detail.key !== detailId ? <p role="status">Cargando detalle…</p> : detail.status === "error" ? <div role="alert"><p>No se pudo consultar el detalle. {detail.error}</p><button type="button" onClick={() => void loadDetail()}>Reintentar detalle</button></div> : item ? <><h2 id="entry-detail-title" tabIndex={-1} ref={heading}>{entryTitle(item)}</h2><p>{civilLabel(item.date)} · {statusLabel(item)}</p><Content content={item.result ?? item.plan} />{timerDiaryScope && item.result && <TimerDiaryObservations key={item.id} entryId={item.id} scope={timerDiaryScope} />}{item.result !== null && item.plan !== null && <details><summary>Lo planificado</summary><Content content={item.plan} /></details>}</> : null}
    </section>}
    {loading && <p role="status">Cargando registros del día…</p>}
    {list.key === date && list.status === "error" && <div role="alert" className={styles.weekError}><p>{list.code === "LIST_CHANGED" ? "Los registros cambiaron. Recargá desde el principio para continuar." : `No se pudieron consultar los registros. ${list.error}`}</p><button type="button" onClick={() => void loadList()}>Recargar registros del día</button></div>}
    {!loading && list.status === "ready" && page?.items.length === 0 && <div className={styles.empty}><h3>Sin registros para este día</h3><p>La actividad y los planes guardados aparecerán acá.</p></div>}
    <div className={styles.entries}>{page?.items.filter(entry => !entry.archivedAt).map(entry => <article key={entry.id} className={styles.entry} data-ui-surface><p className={styles.kicker}>{statusLabel(entry)}</p><h3>{entryTitle(entry)}</h3>{(entry.result ?? entry.plan)?.text && <p className={styles.note}>{(entry.result ?? entry.plan)?.text}</p>}<button type="button" onClick={() => onOpen(entry.id)}>Ver anotación</button></article>)}</div>
    {page?.nextCursor && list.status !== "error" && <button type="button" disabled={loading} onClick={() => void loadList(page.nextCursor!)}>Cargar más registros</button>}
  </section>;
}
function Content({ content }: { content: DiaryContent | null }) {
  if (!content) return null;
  return <div className={styles.content}>{content.text && <p className={styles.note}>{content.text}</p>}{content.durationSeconds != null && <p>Duración: {formatActivityDuration(content.durationSeconds)}</p>}{content.effort != null && <p>Intensidad percibida: {content.effort}/10</p>}{content.timing && <p>Horario registrado: {new Intl.DateTimeFormat("es-AR", { timeZone: content.timing.timeZone, dateStyle: "short", timeStyle: "short" }).format(new Date(content.timing.startAt))} – {new Intl.DateTimeFormat("es-AR", { timeZone: content.timing.timeZone, dateStyle: "short", timeStyle: "short" }).format(new Date(content.timing.endAt))} · zona {content.timing.timeZone}</p>}{content.blocks?.map((block, i) => <section key={i}><h3>{block.name || `Bloque ${i + 1}`} · {block.rounds} vueltas</h3><ol>{block.exercises.map((exercise, j) => <li key={j}>{exercise.name}: {exercise.mode === "time" ? `${exercise.seconds} segundos` : `${exercise.repetitions} repeticiones`}</li>)}</ol></section>)}</div>;
}
