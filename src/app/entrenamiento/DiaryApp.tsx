"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { updateNavigation, updateNavigationHash, useNavigationQuery, useNavigationHash } from "@/components/platform/navigation";
import { dayInZone, nextCivilDayAt } from "@/lib/calendar/civil";
import { selectedMonthDay } from "@/lib/training/activity-month";
import type { DiaryContext } from "@/lib/training/diary";
import ActivityMonth from "./ActivityMonth";
import ActivityDayDetails from "./ActivityDayDetails";
import TrainingConstruction from "./TrainingConstruction";
import Stopwatch from "./Stopwatch";
import styles from "./training.module.css";

export default function DiaryApp({ initialContext, memberName, scope }: { initialContext: DiaryContext; memberName: string; scope: string }) {
  const params = useNavigationQuery(), hash = useNavigationHash();
  const [today, setToday] = useState(initialContext.today), [refresh, setRefresh] = useState(0), [notice, setNotice] = useState("");
  const [construction, setConstruction] = useState<string | null>(null);
  const [clockOffset] = useState(() => Date.parse(initialContext.serverNow) - Date.now());
  const heading = useRef<HTMLHeadingElement>(null);
  const section = params.get("seccion"), stopwatch = section === "cronometro", timer = section === "temporizador", summary = section === "resumen";
  const selected = selectedMonthDay(params.get("fecha"), today), month = today.slice(0, 7);
  const detailId = !timer && !summary && !stopwatch ? params.get("detalle") : null;
  useEffect(() => { const reset = () => setConstruction(null); window.addEventListener("popstate", reset); return () => window.removeEventListener("popstate", reset); }, []);
  const onToday = useCallback((date: string) => setToday(current => current === date ? current : date), []);
  useEffect(() => {
    const patch: Record<string, string | null> = {};
    for (const key of params.keys()) if (!["fecha", "seccion", "detalle"].includes(key)) patch[key] = null;
    if (section && !timer && !summary && !stopwatch) patch.seccion = null;
    if ((timer || summary || stopwatch) && params.has("detalle")) patch.detalle = null;
    if (selected.invalid) patch.fecha = null;
    if (Object.keys(patch).length) updateNavigation(patch, "replace");
    if (hash) updateNavigationHash("");
    if (selected.invalid) queueMicrotask(() => setNotice("Mostramos hoy: esta vista solo incluye el mes actual."));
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
  const unavailable = useCallback(() => { updateNavigation({ detalle: null }, "replace"); setNotice("Este enlace no está disponible en el mes actual. Tus registros se conservan."); }, []);
  function navigate(next: string | null) { setConstruction(null); updateNavigation({ seccion: next, detalle: null }, "push"); }
  function returnToDiary() { navigate(null); requestAnimationFrame(() => heading.current?.focus()); }
  return <main data-app-frame className={styles.page}>
    <header data-legacy-chrome className={styles.header}><Link href="/" className={styles.back}>← Aplicaciones</Link><span className={styles.private}>Espacio personal</span></header>
    <div data-page-heading className={styles.hero}><p className={styles.eyebrow}>UN DÍA A LA VEZ</p><h1 tabIndex={-1} ref={heading}>Entrenamiento</h1><p>{memberName}, tu actividad día por día.</p></div>
    <nav className={styles.tabs} aria-label="Entrenamiento"><button type="button" aria-current={!timer && !summary && !stopwatch ? "page" : undefined} onClick={() => navigate(null)}>Diario</button><button type="button" aria-current={stopwatch ? "page" : undefined} onClick={() => navigate("cronometro")}>Cronómetro</button><button type="button" aria-current={summary ? "page" : undefined} onClick={() => navigate("resumen")}>Resumen</button>{initialContext.hiitEnabled && <button type="button" aria-current={timer ? "page" : undefined} onClick={() => navigate("temporizador")}>Temporizador</button>}</nav>
    <p className={styles.muted}>Modo de consulta. Tus registros se conservan.</p>
    {notice && <p role="status" className={styles.notice}>{notice}</p>}
    {stopwatch ? <Stopwatch scope={scope} /> : construction || timer || summary ? <TrainingConstruction title={construction ?? (timer ? "Temporizador" : "Resumen")} onBack={returnToDiary} /> : <>
      <ActivityMonth today={today} selected={selected.date} refresh={refresh} onSelect={selectDate} onToday={onToday} />
      <div className={styles.diaryActions}><button type="button" className={styles.primary} onClick={() => setConstruction("Registrar actividad")}>Registrar actividad</button><button type="button" onClick={() => setConstruction("Anotar descanso")}>Anotar descanso</button><button type="button" onClick={() => setConstruction("Planificar entrenamiento")}>Planificar entrenamiento</button></div>
      <ActivityDayDetails date={selected.date} month={month} detailId={detailId} refresh={refresh} onOpen={openDetail} onClose={closeDetail} onDetailDate={detailDate} onUnavailable={unavailable} />
    </>}
  </main>;
}
