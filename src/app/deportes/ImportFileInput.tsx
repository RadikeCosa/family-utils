"use client";
import { useId, useRef, useState } from "react";

export default function ImportFileInput({ text, onChange, disabled, onReview, label = "Contenido JSON" }: {
  label?: string; text: string; onChange: (text: string) => void; disabled: boolean; onReview: (text: string) => void;
}) {
  const inputId = useId();
  const [error, setError] = useState("");
  const generation = useRef(0);
  return <>
    <label>Archivo JSON<input type="file" accept=".json,application/json" disabled={disabled}
      onChange={async event => {
        const file = event.target.files?.[0];
        if (!file) return;
        const version = ++generation.current;
        setError("");
        onChange("");
        if (!/\.json$/i.test(file.name) || (file.type && !["application/json", "text/json"].includes(file.type.toLowerCase()))) {
          setError("Elegí un archivo JSON válido."); return;
        }
        if (file.size > 900000) { setError("El archivo supera 900 KB."); return; }
        try {
          const content = await file.text();
          if (version !== generation.current) return;
          JSON.parse(content);
          onChange(content);
          onReview(content);
        } catch { if (version === generation.current) setError("El JSON no es válido."); }
      }} /></label>
    <details><summary>Pegar JSON</summary>
      <label htmlFor={inputId}>{label}</label><textarea id={inputId} rows={6} value={text} disabled={disabled}
        onChange={event => { generation.current++; setError(""); onChange(event.target.value); }} />
    </details>
    {error && <p role="alert">{error}</p>}
  </>;
}
