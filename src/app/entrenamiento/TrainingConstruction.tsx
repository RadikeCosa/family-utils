"use client";
import { useEffect, useRef } from "react";
import styles from "./activity-month.module.css";
export default function TrainingConstruction({ title, onBack }: { title: string; onBack: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [title]);
  return <section className={styles.construction} aria-labelledby="construction-title"><p className={styles.kicker}>EN CONSTRUCCIÓN</p><h2 id="construction-title" tabIndex={-1} ref={heading}>{title}</h2><p>Estamos preparando esta parte de Entrenamiento.</p><p>Tus registros anteriores se conservan.</p><button type="button" onClick={onBack}>Volver al Diario</button></section>;
}
