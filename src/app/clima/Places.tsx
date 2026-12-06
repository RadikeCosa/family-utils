"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { WeatherPlace } from "@/lib/weather/types";
import { DEFAULT_PLACE_IDS, NEUQUEN_ID } from "@/lib/weather/config";
import { placeLabel } from "@/lib/weather/places";
import UseLocation from "./UseLocation";
import styles from "./weather.module.css";
export type PlacesState = { places: WeatherPlace[]; selectedId: number; canRemove: boolean; maximum: number };
export default function Places({ onChange, geolocation = false }: { onChange: () => void; geolocation?: boolean }) {
  const [state, setState] = useState<PlacesState | null>(null), [query, setQuery] = useState(""), [results, setResults] = useState<WeatherPlace[]>([]), [error, setError] = useState(""), [busy, setBusy] = useState(false), [searching, setSearching] = useState(false), [searched, setSearched] = useState(false);
  const selected = useRef<number | null>(null), searchSequence = useRef(0), mounted = useRef(true), changeVersion = useRef(0), mutating = useRef(false), reads = useRef(0);
  const accept = useCallback((value: PlacesState) => {
    setState(value);
    if (selected.current !== null && selected.current !== value.selectedId) onChange();
    selected.current = value.selectedId;
  }, [onChange]);
  const load = useCallback(async (signal: AbortSignal) => {
    if (mutating.current || signal.aborted) return;
    const version = changeVersion.current, readId = ++reads.current;
    const current = () => !signal.aborted && version === changeVersion.current && readId === reads.current;
    try {
      const r = await fetch("/api/weather/places", { cache: "no-store", signal });
      if (!r.ok) {
        if (current() && [401, 403, 404].includes(r.status)) { setState(null); selected.current = null; setResults([]); setQuery(""); }
        throw Error("No pudimos cargar los lugares familiares.");
      }
      const value = await r.json(); if (current()) accept(value);
    } catch (e) { if (current()) setError(e instanceof Error ? e.message : "No pudimos cargar los lugares."); }
  }, [accept]);
  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController(); queueMicrotask(() => void load(controller.signal));
    const check = () => { if (document.visibilityState === "visible") void load(controller.signal); };
    const timer = setInterval(check, 60_000); document.addEventListener("visibilitychange", check);
    return () => { mounted.current = false; controller.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, [load]);
  useEffect(() => {
    const sequence = ++searchSequence.current, controller = new AbortController();
    const timer = setTimeout(async () => {
      if (query.trim().length < 3) { setResults([]); setSearching(false); setSearched(false); return; }
      setSearching(true); setSearched(false); setError("");
      try {
        const response = await fetch(`/api/weather/search?q=${encodeURIComponent(query.trim())}`, { cache: "no-store", signal: controller.signal });
        const value = await response.json(); if (!response.ok) throw Error(value.error ?? "No pudimos buscar lugares.");
        if (!controller.signal.aborted && sequence === searchSequence.current) { setResults(value.places); setSearched(true); }
      } catch (e) { if (!controller.signal.aborted && sequence === searchSequence.current) { setError(e instanceof Error ? e.message : "No pudimos buscar lugares."); setResults([]); } }
      finally { if (!controller.signal.aborted && sequence === searchSequence.current) setSearching(false); }
    }, 400);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [query]);
  async function mutate(path: string, method: string, id: number): Promise<boolean> {
    if (mutating.current) return false;
    mutating.current = true; ++changeVersion.current;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/weather/${path}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ placeId: id }) });
      const value = await response.json(); if (!response.ok) throw Error(value.error ?? "No pudimos actualizar los lugares.");
      if (!mounted.current) return false;
      const previous = selected.current; accept(value);
      if (method === "POST" && previous === value.selectedId) onChange();
      if (method === "POST") { setQuery(""); setResults([]); }
      return true;
    } catch (e) { if (mounted.current) setError(e instanceof Error ? e.message : "No pudimos actualizar los lugares."); return false; }
    finally { mutating.current = false; if (mounted.current) setBusy(false); }
  }
  return <section className={styles.places} aria-labelledby="places-title">
    <h2 id="places-title" className={styles.sectionTitle}>¿Dónde querés mirar?</h2>
    {state ? <nav className={styles.quickPlaces} aria-label="Lugares frecuentes">{DEFAULT_PLACE_IDS.flatMap(id => {
      const place = state.places.find(p => p.id === id);
      return place ? <button key={id} type="button" disabled={busy} aria-pressed={state.selectedId === id} onClick={() => void mutate("selection", "PUT", id)}>{placeLabel(place)}</button> : [];
    })}</nav> : null}
    <details><summary>Cambiar o agregar lugar</summary>
    {state ? <>
      <label htmlFor="weather-place">Lugar que querés mirar</label><select id="weather-place" name="weather-place" disabled={busy} value={state.selectedId} onChange={e => void mutate("selection", "PUT", Number(e.target.value))}>{state.places.map(p => <option key={p.id} value={p.id}>{placeLabel(p)}, {p.province}, {p.country}</option>)}</select>
      {state.selectedId !== NEUQUEN_ID ? <button type="button" disabled={busy} onClick={() => void mutate("selection", "PUT", NEUQUEN_ID)}>Volver a Neuquén</button> : null}
      <p>Tu selección es personal. Los lugares agregados quedan disponibles para toda la familia. {state.places.length}/{state.maximum} lugares.</p>
      {geolocation && state.places.length < state.maximum ? <UseLocation disabled={busy} onChoose={id => mutate("places", "POST", id)} /> : null}
      {state.canRemove ? <details><summary>Administrar lugares</summary><p>Quitar un lugar lo retira de toda la familia. Las personas que lo estaban mirando vuelven a Neuquén.</p><ul>{state.places.filter(p => p.id !== NEUQUEN_ID).map(p => <li key={p.id}><span>{placeLabel(p)}, {p.province}, {p.country}</span><button type="button" disabled={busy} aria-label={`Quitar ${p.name} de la familia`} onClick={() => { if (window.confirm(`¿Quitar ${placeLabel(p)} de los lugares familiares? Quienes lo estén mirando volverán a Neuquén.`)) void mutate("places", "DELETE", p.id); }}>Quitar</button></li>)}</ul></details> : null}
      {state.places.length < state.maximum ? <div><label htmlFor="weather-search">Buscar una ciudad para agregar</label><input id="weather-search" name="weather-search" aria-describedby="weather-search-help" value={query} maxLength={80} onChange={e => { ++searchSequence.current; setQuery(e.target.value); setResults([]); setSearched(false); }} placeholder="Por ejemplo, Rosario…" autoComplete="off"/><p id="weather-search-help">Escribí al menos 3 caracteres. Podés precisar con «Ciudad, país».</p>
        {searching ? <p role="status">Buscando ciudades…</p> : null}
        {results.length ? <ul aria-label="Resultados de ciudades">{results.map(p => <li key={p.id}><span>{p.name}, {p.province}, {p.country}</span><button type="button" disabled={busy} aria-label={`Agregar ${p.name}, ${p.province}, ${p.country}`} onClick={() => void mutate("places", "POST", p.id)}>Agregar y mirar</button></li>)}</ul> : searched && !searching ? <p>No encontramos ciudades. Probá agregando provincia o país.</p> : null}
      </div> : <p>Se alcanzó el máximo de lugares. Un administrador puede quitar uno.</p>}
    </> : <p>Cargando lugares…</p>}
    {error ? <p role="alert">{error}</p> : null}
  </details></section>;
}
