"use client";
import { useSyncExternalStore } from "react";
import type { TimerClient } from "@/lib/training/timer-client";
import { summarizeBlockTimerConfig } from "@/lib/training/timer-config";
import styles from "./training.module.css";

export default function TimerFeedback({ client, onResolved }: { client: TimerClient; onResolved: () => void }) {
  const state = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getSnapshot);
  return <div className={styles.timerFeedback}>
    <p role="status" aria-atomic="true" data-testid="timer-save-status">{state.notice || state.status}</p>
    {!state.writable && <p>Modo de consulta: los cambios son temporales y se pierden al recargar.</p>}
    {state.error && <p role="alert" className={styles.error}>{state.error}</p>}
    {state.error && state.writable && !state.conflict && <button type="button" onClick={() => client.retryDraft()}>Reintentar borrador</button>}
    {state.pendingUses > 0 && state.error && <button type="button" onClick={() => client.retryUses()}>Reintentar recientes</button>}
    {state.conflict && <section className={styles.timerConflict} aria-label="Conflicto del temporizador">
      <h3>{state.conflict.kind === "draft" ? "El borrador cambió en otro dispositivo" : `«${state.conflict.remote.name}» cambió en otro dispositivo`}</h3>
      <p>Tu copia se conserva.</p>
      {state.conflict.kind === "saved" && <p>{summarizeBlockTimerConfig(state.conflict.remote.config)}</p>}
      <div className={styles.actions}>
        <button type="button" disabled={state.busy} onClick={async () => { if (await client.resolveConflict(false)) onResolved(); }}>Cargar versión remota</button>
        <button type="button" disabled={state.busy} onClick={async () => { if (await client.resolveConflict(true)) onResolved(); }}>{state.conflict.kind === "saved" && state.conflict.action.action === "delete" ? "Revisar y confirmar eliminación" : "Reemplazar con mi copia"}</button>
      </div>
    </section>}
  </div>;
}
