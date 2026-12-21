"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TimerNodeClient, TimerStorageError, type RoutineSource } from "@/lib/training/timer-node-client";
import type { CheckpointRecord, StoredRoutine } from "@/lib/training/timer-storage-contract";
import type { TimerRun, TimerStatus } from "@/lib/training/simple-timer";

type Remote = CheckpointRecord & { busy: boolean };
const errorText = (error: unknown) => error instanceof TimerStorageError ? error.message :
  "No se pudo conectar. Conservamos el estado en memoria.";
export function useTimerStorage(scope: string, enabled: boolean, writable: boolean, status: TimerStatus,
  getRun: () => TimerRun, restore: (run: TimerRun) => void, pause: () => void, changeVersion: number) {
  const client = useMemo(() => enabled ? new TimerNodeClient(scope) : null, [scope, enabled]);
  const [routines, setRoutines] = useState<StoredRoutine[]>([]);
  const [pending, setPending] = useState<Remote | null>(null);
  const [ready, setReady] = useState(!enabled);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [finishedId, setFinishedId] = useState<string | null>(null);
  const owned = useRef(false), lastAck = useRef(0), saving = useRef(false), lost = useRef(false);
  const refresh = useCallback(async () => {
    if (!client) return;
    try {
      const [library, state] = await Promise.all([client.list(), client.readCheckpoint()]);
      setRoutines(library.routines); setPending(state.checkpoint); setReady(true);
    } catch (error) { setReady(true); setNotice(errorText(error)); }
  }, [client]);
  useEffect(() => { if (client) queueMicrotask(() => void refresh()); }, [client, refresh]);
  const saveRoutine = useCallback(async (action: "create" | "revise" | "rename" | "duplicate", fields: Record<string, unknown>) => {
    if (!client || !writable) { setNotice("La biblioteca está en modo de consulta."); return null; }
    setBusy(true);
    try {
      const result = await client.mutate(action, fields);
      setNotice("Rutina guardada.");
      try { setRoutines((await client.list()).routines); }
      catch { setNotice("Rutina guardada. No se pudo actualizar el listado."); }
      return result;
    } catch (error) { setNotice(errorText(error)); return null; }
    finally { setBusy(false); }
  }, [client, writable]);
  const begin = useCallback(async (source: RoutineSource) => {
    if (!client || !writable) return;
    owned.current = false; lost.current = false; setFinishedId(null);
    try {
      await client.begin(getRun(), source); owned.current = true; lastAck.current = Date.now(); setSavedAt(lastAck.current);
      setNotice("Sesión protegida con checkpoints.");
    } catch (error) {
      if (error instanceof TimerStorageError && ["SESSION_EXISTS","SESSION_BUSY","VERSION_CONFLICT"].includes(error.code)) {
        lost.current = true; pause(); void refresh();
        setNotice(errorText(error) + " La sesión actual quedó en pausa.");
      } else setNotice(errorText(error) + " La sesión actual sigue en memoria sin protección.");
    }
  }, [client, writable, getRun, pause, refresh]);
  const save = useCallback(async () => {
    if (!client || !owned.current || saving.current || lost.current) return false;
    if (Date.now() - lastAck.current > 25000) {
      lost.current = true; owned.current = false; pause();
      setNotice("Se perdió el control de la sesión. Revisá el último checkpoint antes de continuar.");
      void refresh(); return false;
    }
    saving.current = true;
    try {
      await client.save(getRun()); lastAck.current = Date.now();
      setSavedAt(lastAck.current);
      return true;
    } catch (error) {
      setNotice(errorText(error) + " El progreso reciente puede no estar protegido.");
      if (error instanceof TimerStorageError && ["SESSION_BUSY","VERSION_CONFLICT","SESSION_CONFLICT"].includes(error.code)) {
        lost.current = true; owned.current = false; pause(); void refresh();
      }
      return false;
    } finally { saving.current = false; }
  }, [client, getRun, pause, refresh]);
  useEffect(() => {
    if (!client || !["running","paused","finished"].includes(status)) return;
    let stopped = false;
    const checkpoint = async () => {
      const ok = await save();
      if (ok && status === "finished" && !stopped && owned.current) {
        setFinishedId(client.sessionId());
        try { await client.release(); owned.current = false; }
        catch { setNotice("La sesión terminó. No se pudo liberar el control todavía."); }
      }
    };
    void checkpoint();
    const interval = window.setInterval(() => void checkpoint(), status === "finished" ? 1000 : 5000);
    const onVisible = () => { if (document.visibilityState === "visible") void save(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { stopped = true; clearInterval(interval); document.removeEventListener("visibilitychange", onVisible); };
  }, [client, status, save, changeVersion]);
  const recover = useCallback(async () => {
    if (!client || !pending || !writable) return;
    setBusy(true);
    try {
      const result = await client.claim(pending.version);
      restore(result.run); owned.current = true; lost.current = false; lastAck.current = Date.now();
      setPending(null); setNotice("Sesión recuperada en pausa. Revisá el progreso antes de continuar.");
      return result.source;
    } catch (error) { setNotice(errorText(error)); void refresh(); }
    finally { setBusy(false); }
  }, [client, pending, writable, restore, refresh]);
  const discard = useCallback(async (remote?: Remote, finalRun?: TimerRun) => {
    if (!client || !writable) return true;
    setBusy(true);
    try {
      if (finalRun?.status === "finished" && owned.current) await client.save(finalRun);
      await client.discard(remote?.version); owned.current = false; lost.current = false;
      setPending(null); setFinishedId(null); setNotice("Checkpoint descartado."); return true;
    } catch (error) { setNotice(errorText(error)); void refresh(); return false; }
    finally { setBusy(false); }
  }, [client, writable, refresh]);
  return { client, routines, pending, ready, notice, busy, writable, savedAt, finishedId, refresh, saveRoutine, begin, recover, discard,
    blocked: !!pending, canResume: () => !lost.current };
}
