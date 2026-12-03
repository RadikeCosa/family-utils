"use client";

import { useCallback, useId, useRef, useState } from "react";
import { shareText, type ShareMessage } from "@/lib/sharing/text";
import styles from "./sharing.module.css";

type Props = {
  label: string; disabled?: boolean; className?: string;
  buildMessage: () => ShareMessage | null; emptyMessage: string;
};

export default function ShareTextButton({ label, disabled, className, buildMessage, emptyMessage }: Props) {
  const [sharing, setSharing] = useState(false);
  const [notice, setNotice] = useState("");
  const [manual, setManual] = useState<ShareMessage | null>(null);
  const locked = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const focusPanel = useCallback((node: HTMLElement | null) => { node?.focus(); }, []);
  const id = useId();

  function share() {
    if (disabled || locked.current) return;
    const message = buildMessage();
    setManual(null);
    setNotice("");
    if (!message) { setNotice(emptyMessage); return; }
    locked.current = true;
    setSharing(true);
    // shareText invokes navigator.share synchronously, preserving the click gesture.
    void shareText(message).then(result => {
      if (result === "copied") setNotice("Mensaje copiado");
      if (result === "manual") setManual(message);
    }).finally(() => { locked.current = false; setSharing(false); });
  }

  return <div className={styles.container}>
    <button ref={button} type="button" className={className} disabled={disabled || sharing} aria-busy={sharing} onClick={share}>{label}</button>
    {notice && <p role="status">{notice}</p>}
    {manual && <section ref={focusPanel} tabIndex={-1} className={styles.panel} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>Copiar mensaje</h2>
      <p>No se pudo copiar automáticamente. Seleccioná el texto y copialo para compartirlo.</p>
      <label htmlFor={`${id}-text`}>Mensaje para compartir</label>
      <textarea id={`${id}-text`} readOnly value={manual.text} rows={8} />
      <button type="button" onClick={() => { setManual(null); button.current?.focus(); }}>Cerrar mensaje</button>
    </section>}
  </div>;
}
