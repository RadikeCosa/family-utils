import type { TimerNode, TimerRun } from "./simple-timer.ts";
import { recoverCheckpoint, type CheckpointInput, type CheckpointRecord, type RoutineVersion, type StoredRoutine } from "./timer-storage-contract.ts";

type RemoteCheckpoint = CheckpointRecord & { busy: boolean };
export type RoutineSource = { id: string; version: number } | null;
type Action = Record<string, unknown>;
function randomId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join("-");
}
export class TimerStorageError extends Error {
  constructor(public code: string, message: string) { super(message); }
}
export class TimerNodeClient {
  private holder: string;
  private pending = new Map<string, { id: string; operationId: string }>();
  private checkpoint: RemoteCheckpoint | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private generation = 0;
  constructor(readonly scope: string, private transport: typeof fetch = (...args) => fetch(...args), private uuid: () => string = randomId) {
    this.holder = uuid();
  }
  private async request<T>(kind: "routines" | "checkpoint", action?: Action, query = ""): Promise<T> {
    const response = await this.transport("/api/training/timer/node/" + kind + query, {
      method: action ? "POST" : "GET", credentials: "same-origin", cache: "no-store",
      headers: { "Content-Type": "application/json", "X-Timer-Scope": this.scope },
      ...(action ? { body: JSON.stringify(action) } : {}),
    });
    const data = await response.json();
    if (!response.ok) throw new TimerStorageError(data.code ?? "UNAVAILABLE", data.error ?? "No se pudo guardar.");
    return data as T;
  }
  list() { return this.request<{ routines: StoredRoutine[] }>("routines"); }
  history(id: string) {
    return this.request<{ id: string; version: number; history: { version: number; name: string; createdAt: string }[] }>("routines", undefined, "?id=" + encodeURIComponent(id));
  }
  version(id: string, version: number) {
    return this.request<RoutineVersion>("routines", undefined, "?id=" + encodeURIComponent(id) + "&version=" + version);
  }
  async mutate(action: "create" | "revise" | "rename" | "duplicate", fields: Action) {
    const key = JSON.stringify([action, fields]);
    const attempt = this.pending.get(key) ?? { id: typeof fields.id === "string" ? fields.id : this.uuid(), operationId: this.uuid() };
    this.pending.set(key, attempt);
    const result = await this.request<{ id: string; version: number; name: string }>("routines", { ...fields, ...attempt, action });
    this.pending.delete(key);
    return result;
  }
  sessionId() { return this.checkpoint?.checkpoint.sessionId ?? null; }
  readCheckpoint() { return this.request<{ checkpoint: RemoteCheckpoint | null }>("checkpoint"); }
  private serial<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task, task);
    this.queue = result.catch(() => {});
    return result;
  }
  private async checkpointAction(action: Action) {
    const result = await this.request<{ checkpoint: RemoteCheckpoint | null }>("checkpoint", { holderId: this.holder, ...action });
    this.checkpoint = result.checkpoint;
    return result.checkpoint;
  }
  begin(run: TimerRun, source: RoutineSource) {
    const value: CheckpointInput = { schemaVersion: 1, sessionId: this.uuid(), source, run: structuredClone(run), uncertain: run.status === "running" };
    return this.serial(async () => {
      const action = { action: "create", version: 0, checkpoint: value };
      let result;
      try { result = await this.checkpointAction(action); }
      catch (error) {
        if (error instanceof TimerStorageError) throw error;
        result = await this.checkpointAction(action);
      }
      this.generation++;
      return result;
    });
  }
  claim(version: number) {
    return this.serial(async () => {
      const result = await this.checkpointAction({ action: "claim", version });
      if (!result) throw new Error("No hay sesión recuperable.");
      this.generation++;
      return { source: result.checkpoint.source, run: recoverCheckpoint(stripSaved(result.checkpoint)) };
    });
  }
  save(run: TimerRun) {
    const copy = structuredClone(run), generation = this.generation;
    return this.serial(async () => {
      if (generation !== this.generation || !this.checkpoint) return;
      const value = { ...stripSaved(this.checkpoint.checkpoint), run: copy, uncertain: copy.status === "running" };
      try {
        await this.checkpointAction({ action: "save", version: this.checkpoint.version, checkpoint: value });
      } catch (error) {
        if (error instanceof TimerStorageError && ["VERSION_CONFLICT","SESSION_BUSY"].includes(error.code)) throw error;
        // A response may have been lost. Claim the latest version with the same holder before retrying.
        const remote = (await this.readCheckpoint()).checkpoint;
        if (!remote || remote.checkpoint.sessionId !== value.sessionId) throw error;
        await this.checkpointAction({ action: "claim", version: remote.version });
        await this.checkpointAction({ action: "save", version: this.checkpoint!.version, checkpoint: value });
      }
    });
  }
  discard(version?: number) {
    return this.serial(async () => {
      const remote = version === undefined ? this.checkpoint : (await this.readCheckpoint()).checkpoint;
      if (!remote) return;
      if (version !== undefined && remote.version !== version)
        throw new TimerStorageError("VERSION_CONFLICT", "La sesión cambió.");
      await this.checkpointAction({ action: "claim", version: remote.version });
      await this.checkpointAction({ action: "discard", version: this.checkpoint!.version });
      this.generation++;
    });
  }
  release() {
    return this.serial(async () => {
      if (this.checkpoint) await this.checkpointAction({ action: "release", version: this.checkpoint.version });
      this.generation++;
    });
  }
}
function stripSaved(value: CheckpointRecord["checkpoint"]): CheckpointInput {
  const { savedAt: _savedAt, ...rest } = value;
  void _savedAt;
  return rest;
}
export function routineSource(value: RoutineVersion): RoutineSource {
  return { id: value.id, version: value.version };
}
export type { TimerNode };
