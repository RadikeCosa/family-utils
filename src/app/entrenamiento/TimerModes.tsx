"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { TimerClient } from "@/lib/training/timer-client";
import { useRouter } from "next/navigation";
import type { EntryResponse } from "@/lib/training/diary-client";
import BlockTimer from "./BlockTimer";
import styles from "./training.module.css";

type Props = { scope: string; active: boolean; timeZone: string; today: string; writable: boolean; activityFormEnabled: boolean; onSaved: (entry: EntryResponse["item"]) => void; onUncertainChange: (uncertain: boolean) => void };
export default function TimerModes(props: Props) {
  const [client] = useState(() => new TimerClient(props.scope, props.writable));
  const state = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getSnapshot);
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
  return <section className={styles.unifiedTimer} hidden={!props.active} aria-label="Temporizador">
    {!state.ready ? <div className={styles.timerLoading}><h2>Temporizador</h2><p role="status">{state.error || "Recuperando tu temporizador…"}</p>{state.error && <button type="button" onClick={() => void client.start()}>Reintentar recuperación</button>}</div> :
      <BlockTimer {...props} client={client} active={props.active} onExit={() => router.push("/entrenamiento")} />}
  </section>;
}
