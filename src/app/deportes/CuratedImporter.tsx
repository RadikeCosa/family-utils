"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { UfcCardChanges } from "@/lib/sports/import-rules";
import ImportFileInput from "./ImportFileInput";
import UfcImportPreview from "./UfcImportPreview";
import styles from "./agenda.module.css";
const MAX_BYTES = 900_000;
function resultLabel(value: unknown): string {
  if (value === null) return "Pendiente";
  if (
    value &&
    typeof value === "object" &&
    "homeGoals" in value &&
    "awayGoals" in value
  )
    return `${value.homeGoals}–${value.awayGoals}`;
  return "Sin resultado";
}
export default function CuratedImporter({
  kind = "agenda", sport = "river", selectedId,
}: {
  kind?: "agenda" | "results"; sport?: "river" | "ufc"; selectedId?: string;
}) {
  const router = useRouter();
  const [example, setExample] = useState("");
  const [updateSelected, setUpdateSelected] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [savedPreview, setPreview] = useState<Record<string, unknown> | null>(null);
  const [previewContext, setPreviewContext] = useState<string | undefined>();
  const preview = previewContext === selectedId ? savedPreview : null;
  async function submit(mode: "preview" | "import", content = text) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (new TextEncoder().encode(content).length > MAX_BYTES)
        throw new Error("El archivo supera 900 KB.");
      const bundle: unknown = JSON.parse(content);
      if (kind === "agenda" && (!bundle || typeof bundle !== "object" || !("importMode" in bundle) || bundle.importMode !== (sport === "river" ? "single_river_match" : "single_ufc_card"))) throw new Error("El archivo corresponde a otro deporte o formato.");
      const response = await fetch(
        kind === "agenda" ? "/api/sports/import" : "/api/sports/results/import",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode,
            bundle, reviewed: true, selectedId: kind === "results" || updateSelected ? selectedId : undefined, sport,
            ...(preview?.token ? { token: preview.token } : {}),
          }),
        },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Revisá el archivo.");
      if (mode === "preview") {
        if (data.errors?.length) throw new Error(data.errors.map((item: { error: string }) => item.error).join(" · "));
        setPreviewContext(selectedId);
        setPreview(data);
      }
      else {
        setPreview(null);
        setMessage(
          data.errors?.length
            ? `Importación parcial: ${data.errors.map((item: { error: string }) => item.error).join(" · ")}`
            : "Importación completada.",
        );
        router.refresh();
      }
    } catch (reason) {
      setPreview(null);
      setError(
        reason instanceof Error ? reason.message : "No se pudo importar.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={styles.importer}>
      <h3>{kind === "agenda" ? "Actualizar agenda" : "Cargar resultados"}</h3>
      <p>Elegí el archivo de {sport === "river" ? "River" : "UFC"} y revisá los cambios antes de confirmar.</p>
      {kind === "agenda" && selectedId && <label><input type="checkbox" checked={updateSelected} onChange={e => { setUpdateSelected(e.target.checked); setPreview(null); }} /> Actualizar el evento seleccionado</label>}
      <div className={styles.actions}>
        <a href={kind === "results" ? `/api/sports/templates?kind=results&event=${selectedId ?? ""}` : `/api/sports/templates?kind=${sport === "river" ? "river-match" : "ufc-card"}${updateSelected && selectedId ? "&event=" + selectedId : ""}`} download>Descargar plantilla</a>
      </div>
      <details><summary>Ayuda de formato</summary>
        <button type="button" onClick={async () => {
          try {
            const r = await fetch(`/api/sports/templates?kind=${kind === "results" ? "results" : sport === "river" ? "river-match" : "ufc-card"}&example=true`);
            if (!r.ok) throw new Error("No se pudo cargar el ejemplo.");
            setExample(JSON.stringify(await r.json(), null, 2));
          } catch { setError("No se pudo cargar el ejemplo."); }
        }}>Ver ejemplo</button>
        {example && <pre tabIndex={0} className={styles.example}>{example}</pre>}
      </details>
      <ImportFileInput text={text} disabled={busy} onChange={value => { setText(value); setPreview(null); setError(""); }} onReview={value => void submit("preview", value)} />
      <div className={styles.actions}>
        <button
          type="button"
          disabled={busy || !text.trim()}
          onClick={() => void submit("preview")}
        >
          {busy ? "Procesando…" : "Validar y revisar"}
        </button>
        {preview && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void submit("import")}
          >
            Confirmar importación
          </button>
        )}
      </div>
      {preview && (
        <div role="status">
          <strong>Vista previa · todavía no se guardó</strong>
          {kind === "agenda" ? (
            <>
            {preview.event ? <p>{String((preview.event as Record<string, unknown>).action ?? "Evento")} · {String((preview.event as Record<string, unknown>).title)} · {String((preview.event as Record<string, unknown>).after)}</p> : null}
            {preview.card ? <UfcImportPreview card={preview.card as UfcCardChanges} /> : null}
            {Array.isArray(preview.warnings) && preview.warnings.map((warning: string) => <p key={warning}>{warning}</p>)}
            <p>
              {String(
                (preview.summary as Record<string, unknown>)?.riverMatches ?? 0,
              )}{" "}
              partidos ·{" "}
              {String(
                (preview.summary as Record<string, unknown>)?.ufcCards ?? 0,
              )}{" "}
              carteleras ·{" "}
              {String(
                (preview.summary as Record<string, unknown>)?.ufcFights ?? 0,
              )}{" "}
              peleas
            </p>
            </>
          ) : (
            Array.isArray(preview.events) &&
            preview.events.map(
              (item: {
                eventId: string;
                title: string;
                homeTeam?: string;
                awayTeam?: string;
                before: unknown;
                after: unknown;
                changed: boolean;
                fights?: Array<{
                  fightId: string;
                  title: string;
                homeTeam?: string;
                awayTeam?: string;
                  before: string;
                  after: string;
                }>;
                points?: Array<{ name: string; before: number; after: number }>;
              }) => (
                <article key={item.eventId}>
                  <h4>{item.title}</h4>
                  {item.homeTeam && <p>Local: {item.homeTeam} · Visitante: {item.awayTeam}. Marcador en orden local–visitante.</p>}
                  {item.fights ? (
                    <>
                      {item.fights.map((fight) => (
                        <p key={fight.fightId}>
                          {fight.title}: {fight.before} → {fight.after}
                        </p>
                      ))}
                      {item.points?.map((row) => (
                        <p key={row.name}>
                          {row.name}: {row.before} → {row.after} puntos
                        </p>
                      ))}
                    </>
                  ) : (
                    <p>
                      {resultLabel(item.before)} → {resultLabel(item.after)} ·{" "}
                      {item.changed ? "Se actualizará" : "Sin cambios"}
                    </p>
                  )}
                </article>
              ),
            )
          )}
          {Array.isArray(preview.warnings) &&
            preview.warnings.map((warning, index) => (
              <p key={index}>{String(warning)}</p>
            ))}
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
