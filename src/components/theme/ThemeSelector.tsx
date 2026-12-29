"use client";
import { useEffect, useState } from "react";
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
export default function ThemeSelector() {
  const [value, setValue] = useState("system");
  const [themes, setThemes] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => {
    const sync = () => {
      setValue(window.familyTheme?.get() ?? "system");
      setThemes(window.familyTheme?.themes ?? []);
    };
    sync();
    window.addEventListener("fu-theme-change", sync);
    return () => window.removeEventListener("fu-theme-change", sync);
  }, []);
  return (
    <label className={styles.selector}>
      <span>Apariencia</span>
      <select value={value} onChange={event => {
        window.familyTheme?.set(event.target.value);
        setValue(window.familyTheme?.get() ?? "system");
      }}>
        <option value="system">Sistema</option>
        {themes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select>
    </label>
  );
}
