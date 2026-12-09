"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { TimerClient } from "@/lib/training/timer-client";
import type { TimerMode } from "@/lib/training/timer-config";
import { useRouter } from "next/navigation";
import type { EntryResponse } from "@/lib/training/diary-client";
import HiitTimer from "./HiitTimer";
import StrengthTimer from "./StrengthTimer";
import BlockTimer from "./BlockTimer";
import styles from "./training.module.css";

type Props = { scope: string; active: boolean; timeZone: string; today: string; writable: boolean; activityFormEnabled: boolean; onSaved: (entry: EntryResponse["item"]) => void; onUncertainChange: (uncertain: boolean) => void };
export default function TimerModes(props: Props) {
  const [client] = useState(() => new TimerClient(props.scope, props.writable));
  const state = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getSnapshot);
  const mode = state.preferences.mode;
  const setMode = (mode: TimerMode) => client.setPreference({ mode });
  useEffect(() => {
    if (!props.active) { client.clearUses(); void client.flush(); return; }
    if (!client.getSnapshot().ready) void client.start();
  }, [client, props.active]);
  useEffect(() => {
    let channel: BroadcastChannel | undefined;
    const leave = () => { void client.flush(true); };
    const refresh = () => { void client.refresh(); };
    const visibility = () => { if (document.visibilityState !== "visible") leave(); else refresh(); };
    try { channel = new BroadcastChannel("family-training-identity:v1"); channel.onmessage = event => { if (event.data?.scope !== props.scope) client.dispose(); }; } catch { /* Optional cross-tab notification. */ }
    window.addEventListener("focus", refresh); window.addEventListener("pagehide", leave); document.addEventListener("visibilitychange", visibility);
    return () => { channel?.close(); window.removeEventListener("focus", refresh); window.removeEventListener("pagehide", leave); document.removeEventListener("visibilitychange", visibility); client.dispose(); };
  }, [client, props.scope]);
  const router = useRouter();
  return <section className={styles.hiit} hidden={!props.active} aria-label="Temporizador">
    {!state.ready && <p aria-live="polite">{state.error || "Recuperando preferencias del temporizador…"}{state.error && <button type="button" onClick={() => void client.start()}>Reintentar recuperación</button>}</p>}
    <div hidden={mode !== "hiit"}><fieldset className={styles.timerEditor} disabled={!state.ready}><HiitTimer {...props} active={state.ready && props.active && mode === "hiit"} onSelectBlocks={() => setMode("blocks")} onSelectStrength={() => setMode("strength")} /></fieldset></div>
    <div hidden={mode !== "blocks"}><h2>Temporizador por bloques</h2><BlockTimer {...props} client={client} active={state.ready && props.active && mode === "blocks"} onExit={() => router.push("/entrenamiento")} onSwitchToHiit={() => setMode("hiit")} /></div>
    <div hidden={mode !== "strength"}><StrengthTimer {...props} active={state.ready && props.active && mode === "strength"} onExit={() => router.push("/entrenamiento")} onSwitchToHiit={() => setMode("hiit")} /></div>
  </section>;
}
