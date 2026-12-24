"use client";
import { useEffect, useRef } from "react";
export default function ReadingApp({ scope }: { scope: string }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    el.dataset.scope = scope;
    const script = document.createElement("script");
    script.src = "/reading.js";
    document.body.appendChild(script);
    return () => { script.remove(); };
  }, [scope]);
  return <div ref={root} id="reading-root" />;
}
