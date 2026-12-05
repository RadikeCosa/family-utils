"use client";
import { useEffect, useRef, useState } from "react";
import { localityPayload } from "@/lib/weather/geolocation";
import type { WeatherPlace } from "@/lib/weather/types";
export default function UseLocation({ onChoose, disabled }: { onChoose: (id: number) => Promise<boolean>; disabled: boolean }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState(""), [candidates, setCandidates] = useState<WeatherPlace[]>([]);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function choose(id: number) {
    if (await onChoose(id)) { setCandidates([]); setNotice("Localidad agregada a la familia y seleccionada para vos."); }
  }
  async function locate() {
    if (controller.current && !controller.current.signal.aborted && busy) return;
    controller.current?.abort();
    const request = new AbortController(); controller.current = request;
    setBusy(true); setError(""); setNotice(""); setCandidates([]);
    try {
      if (!navigator.geolocation) throw Error("Este navegador no ofrece ubicación. Podés buscar una ciudad manualmente.");
      const position = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: false, maximumAge: 0, timeout: 8000 }));
      if (request.signal.aborted) return;
      const url = new URL("https://api.bigdatacloud.net/data/reverse-geocode-client");
      url.search = new URLSearchParams({ latitude: String(position.coords.latitude), longitude: String(position.coords.longitude), localityLanguage: "es" }).toString();
      const requestedAt = Date.now();
      const response = await fetch(url, { signal: AbortSignal.any([request.signal, AbortSignal.timeout(5000)]), credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });
      if (!response.ok) throw Error("No pudimos identificar tu localidad. Podés buscarla manualmente.");
      const raw = await response.json();
      if (Date.now() - requestedAt >= 5000) throw Error("La consulta de localidad venció.");
      const locality = localityPayload(raw);
      const resolved = await fetch("/api/weather/resolve", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(locality), signal: request.signal });
      const result = await resolved.json(); if (!resolved.ok) throw Error(result.error ?? "No pudimos buscar tu localidad.");
      if (request.signal.aborted) return;
      if (result.matchId !== null) await choose(result.matchId);
      else { setCandidates(result.places); setNotice(result.places.length ? "Elegí tu localidad para confirmar. No encontramos una coincidencia inequívoca." : "No encontramos una localidad. Usá el buscador manual."); }
    } catch {
      if (!request.signal.aborted) setError("No pudimos obtener tu ubicación o no diste permiso. Conservamos el lugar anterior; podés buscar manualmente.");
    } finally { if (!request.signal.aborted) setBusy(false); }
  }
  return <details><summary>Usar mi ubicación</summary>
    <p>Para identificar tu localidad, compartiremos tu posición e IP con BigDataCloud.</p>
    <button type="button" disabled={disabled || busy} onClick={() => void locate()}>{busy ? "Buscando tu localidad…" : "Continuar"}</button>
    {busy ? <button type="button" onClick={() => { controller.current?.abort(); setBusy(false); }}>Cancelar ubicación</button> : null}
    <p>Solo se guarda la localidad elegida. No se guarda tu posición precisa ni se sigue tu movimiento.</p>
    {error ? <p role="alert">{error}</p> : null}
    {notice ? <p role="status">{notice}</p> : null}
    {candidates.length ? <ul aria-label="Localidades para confirmar">{candidates.map(p => <li key={p.id}><span>{p.name}, {p.province}, {p.country}</span><button type="button" disabled={disabled || busy} aria-label={`Elegir ${p.name}, ${p.province}, ${p.country}`} onClick={() => void choose(p.id)}>Elegir</button></li>)}</ul> : null}
    <p>Localidad identificada por <a href="https://www.bigdatacloud.com/" target="_blank" rel="noreferrer">BigDataCloud</a>. <a href="https://www.bigdatacloud.com/privacy-and-cookie-policy" target="_blank" rel="noreferrer">Privacidad</a>.</p>
  </details>;
}
