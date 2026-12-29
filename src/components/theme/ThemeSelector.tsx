"use client";
import { useEffect, useId, useRef, useState } from "react";
import styles from "./ThemeSelector.module.css";

declare global {
  interface Window {
    familyTheme?: {
      themes: { id: string; label: string; chrome: string }[];
      get: () => string;
      set: (value: string) => void;
    };
  }
}

function AppearanceIcon() {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M12 3a9 9 0 1 0 0 18h1a2.5 2.5 0 0 0 1.7-4.3 1.5 1.5 0 0 1 1-2.7H18a3 3 0 0 0 3-3c0-4.5-4-8-9-8Z" /><circle cx="8" cy="10" r="1" /><circle cx="12" cy="7" r="1" /><circle cx="16" cy="10" r="1" />
  </svg>;
}

export default function ThemeSelector() {
  const [value, setValue] = useState("system");
  const [themes, setThemes] = useState<{ id: string; label: string }[]>([]);
  const group = useId();
  const panel = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const sync = () => {
      setValue(window.familyTheme?.get() ?? "system");
      setThemes(window.familyTheme?.themes ?? []);
    };
    sync();
    window.addEventListener("fu-theme-change", sync);
    const outside = (event: PointerEvent) => {
      if (panel.current?.open && !panel.current.contains(event.target as Node)) panel.current.open = false;
    };
    document.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("fu-theme-change", sync);
      document.removeEventListener("pointerdown", outside);
    };
  }, []);
  const options = [{ id: "system", label: "Sistema" }, ...themes];
  const current = options.find(theme => theme.id === value)?.label ?? "Sistema";
  return (
    <details className={styles.selector} ref={panel} onClick={event => { if (event.target === event.currentTarget && panel.current) panel.current.open = false; }} data-theme-selector onToggle={() => { if (panel.current?.open) document.querySelectorAll<HTMLDetailsElement>("details[data-profile-menu]").forEach(menu => { menu.open = false; }); }} onKeyDown={event => {
      if (event.key === "Escape" && panel.current?.open) {
        event.preventDefault();
        panel.current.open = false;
        panel.current.querySelector("summary")?.focus();
      }
    }}>
      <summary className={styles.trigger} aria-label={`Apariencia, tema actual ${current}`}>
        <span className={styles.icon}><AppearanceIcon /></span>
        <span className={styles.title}>Apariencia <small>{current}</small></span>
        <svg className={styles.chevron} viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
      </summary>
      <fieldset className={styles.options}>
        <div className={styles.panelHeading}>
          Apariencia
          <button type="button" aria-label="Cerrar apariencia" onClick={() => {
            if (panel.current) {
              panel.current.open = false;
              panel.current.querySelector("summary")?.focus();
            }
          }}>×</button>
        </div>
        <legend className={styles.srOnly}>Tema de apariencia</legend>
        {options.map(({ id, label }) => (
          <label key={id} className={styles.option} data-selected={value === id}>
            <input type="radio" name={group} value={id} checked={value === id} onChange={() => {
              window.familyTheme?.set(id);
              setValue(window.familyTheme?.get() ?? "system");
              if (panel.current) {
                panel.current.open = false;
                panel.current.querySelector("summary")?.focus();
              }
            }} />
            <span className={styles.swatch} data-preview={id} aria-hidden="true" />
            <span>{label}</span>
            <span className={styles.check} aria-hidden="true">{value === id ? "✓" : ""}</span>
          </label>
        ))}
      </fieldset>
    </details>
  );
}
