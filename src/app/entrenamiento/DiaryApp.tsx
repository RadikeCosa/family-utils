"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { updateNavigation, updateNavigationHash, useNavigationQuery, useNavigationHash } from "@/components/platform/navigation";
import { dayInZone, nextCivilDayAt } from "@/lib/calendar/civil";
import { selectedDiaryDay, type ActivityDay } from "@/lib/training/activity-month";
import type { DiaryContext } from "@/lib/training/diary";
import ActivityHeatmap from "./ActivityHeatmap";
import Stopwatch from "./Stopwatch";
import SimpleTimer from "./SimpleTimer";
import DayActions from "./DayActions";
import ActivityDayDetails from "./ActivityDayDetails";
import TrainingConstruction from "./TrainingConstruction";
import styles from "./training.module.css";

export default function DiaryApp({ initialContext, memberName, scope, timerStorageEnabled, timerDiaryEnabled }: { initialContext: DiaryContext; memberName: string; scope: string; timerStorageEnabled: boolean; timerDiaryEnabled: boolean }) {
  const params = useNavigationQuery(), hash = useNavigationHash();
  const [today, setToday] = useState(initialContext.today), [refresh, setRefresh] = useState(0), [notice, setNotice] = useState("");
  const [day, setDay] = useState<ActivityDay | null>(null);
  const [timerActive, setTimerActive] = useState(false);

  const [clockOffset] = useState(() => Date.parse(initialContext.serverNow) - Date.now());
  const heading = useRef<HTMLHeadingElement>(null);
  const section = params.get("seccion"), stopwatch = section === "cronometro", timer = section === "temporizador", summary = section === "resumen";
  const selected = selectedDiaryDay(params.get("fecha"), today);
  const detailId = !timer && !summary && !stopwatch ? params.get("detalle") : null;
  const onToday = useCallback((date: string) => setToday(current => current === date ? current : date), []);
  useEffect(() => {
    const patch: Record<string, string | null> = {};
    for (const key of params.keys()) if (!["fecha", "seccion", "detalle"].includes(key)) patch[key] = null;
    if (section && !timer && !summary && !stopwatch) patch.seccion = null;
    if ((timer || summary || stopwatch) && params.has("detalle")) patch.detalle = null;
    if (selected.invalid) patch.fecha = null;
    if (Object.keys(patch).length) updateNavigation(patch, "replace");
    if (hash) updateNavigationHash("");
    if (selected.invalid) queueMicrotask(() => setNotice("Mostramos hoy: la fecha solicitada no está disponible."));
  }, [params, hash, section, timer, summary, stopwatch, selected.invalid]);
  useEffect(() => {
    const refreshReads = () => {
      if (document.visibilityState !== "visible") return;
      setToday(dayInZone(new Date(Date.now() + clockOffset), initialContext.timeZone));
      setRefresh(current => current + 1);
    };
    const now = new Date(Date.now() + clockOffset);
    const timeout = setTimeout(refreshReads, Math.max(1, nextCivilDayAt(now, initialContext.timeZone).getTime() - now.getTime() + 50));
    window.addEventListener("focus", refreshReads); document.addEventListener("visibilitychange", refreshReads);
    return () => { clearTimeout(timeout); window.removeEventListener("focus", refreshReads); document.removeEventListener("visibilitychange", refreshReads); };
  }, [today, initialContext.timeZone, clockOffset]);
  const selectDate = useCallback((date: string) => { updateNavigation({ fecha: date, detalle: null, seccion: null }, "push"); setNotice(""); }, []);
  const openDetail = useCallback((id: string) => updateNavigation({ detalle: id }, "push"), []);
  const closeDetail = useCallback(() => updateNavigation({ detalle: null }, "push"), []);
  const detailDate = useCallback((date: string) => updateNavigation({ fecha: date }, "replace"), []);
  const unavailable = useCallback(() => { updateNavigation({ detalle: null }, "replace"); setNotice("Este enlace no está disponible. Tus registros se conservan."); }, []);
  function navigate(next: string | null) { updateNavigation({ seccion: next, detalle: null }, "push"); }
  function returnToDiary() { navigate(null); requestAnimationFrame(() => heading.current?.focus()); }
  return <main data-app-frame className={styles.page}>
    <header data-legacy-chrome className={styles.header}><Link href="/" className={styles.back}>← Aplicaciones</Link><span className={styles.private}>Espacio personal</span></header>
    <div data-page-heading className={styles.hero}><p className={styles.eyebrow}>UN DÍA A LA VEZ</p><h1 tabIndex={-1} ref={heading}>Entrenamiento</h1><p>{memberName}, tu actividad día por día.</p></div>
    <nav className={styles.tabs} aria-label="Entrenamiento"><button type="button" aria-current={!timer && !summary && !stopwatch ? "page" : undefined} onClick={() => navigate(null)}>Diario</button><button type="button" aria-current={stopwatch ? "page" : undefined} onClick={() => navigate("cronometro")}>Cronómetro</button><button type="button" aria-current={summary ? "page" : undefined} onClick={() => navigate("resumen")}>Resumen</button>{initialContext.hiitEnabled && <button type="button" aria-current={timer ? "page" : undefined} onClick={() => navigate("temporizador")}>{timerActive ? "Temporizador · activo" : "Temporizador"}</button>}</nav>
    {!initialContext.writable && <p className={styles.muted}>Modo de consulta. Tus registros se conservan.</p>}
    {notice && <p role="status" className={styles.notice}>{notice}</p>}
    {initialContext.hiitEnabled && <SimpleTimer visible={timer} onActiveChange={setTimerActive} storageScope={scope} storageEnabled={timerStorageEnabled} diaryEnabled={timerDiaryEnabled} storageWritable={initialContext.writable} />}
    {stopwatch ? <Stopwatch scope={scope} /> : summary ? <TrainingConstruction title="Resumen" onBack={returnToDiary} /> : timer ? null : <>
      <ActivityHeatmap today={today} selected={selected.date} refresh={refresh} onSelect={selectDate} onToday={onToday} onDay={setDay} />
      {day?.date === selected.date && <DayActions key={day.date} day={day} today={today} enabled={!!initialContext.activityFormEnabled && initialContext.writable} onSaved={() => { setNotice("Registro guardado."); setRefresh(n => n + 1); }} onRefresh={() => setRefresh(n => n + 1)} />}
      <ActivityDayDetails timerDiaryScope={timerDiaryEnabled ? scope : undefined} date={selected.date} lastYear={today.slice(0, 4)} detailId={detailId} refresh={refresh} onOpen={openDetail} onClose={closeDetail} onDetailDate={detailDate} onUnavailable={unavailable} />
    </>}
  </main>;
}
