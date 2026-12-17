import { libraryConfig, type RoutineLibraryState } from "./routine-library.ts";
import type { RoutineTimerConfig } from "./routine-timer.ts";

export type RoutineEditorOrigin = { config: RoutineTimerConfig; sourceId: string | null; sourceVersion: number | null; draftVersion: number; resumed: boolean };
type State = RoutineEditorOrigin & { dirty: boolean; saving: boolean; error: string; conflict: RoutineLibraryState | null };
type Call = (body?: Record<string, unknown>) => Promise<RoutineLibraryState>;
function payload(state: RoutineEditorOrigin, parse = libraryConfig) { return { config: parse(state.config, false), sourceId: state.sourceId, sourceVersion: state.sourceVersion }; }
export function canonicalEditorValue(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalEditorValue).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonicalEditorValue(item)}`).join(",")}}`;
  return JSON.stringify(value);
}
function equal(a: unknown, b: unknown) { return canonicalEditorValue(a) === canonicalEditorValue(b); }
export class RoutineEditorDraft {
  private state: State;
  private listeners = new Set<() => void>();
  private acknowledged: string | null;
  private pending: Promise<boolean> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private live = true;
  private call: Call;
  private delay: number;
  private parse: typeof libraryConfig;
  constructor(origin: RoutineEditorOrigin, call: Call, delay = 700, parse = libraryConfig) {
    this.call = call; this.delay = delay; this.parse = parse;
    this.state = { ...origin, dirty: !origin.resumed, saving: false, error: "", conflict: null };
    this.acknowledged = origin.resumed ? canonicalEditorValue(payload(origin, this.parse)) : null;
  }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  private emit(change: Partial<State>) { if (!this.live) return; this.state = { ...this.state, ...change }; for (const listener of this.listeners) listener(); }
  change(config: RoutineTimerConfig) {
    if (!this.live) return;
    this.emit({ config, dirty: true, error: "" }); this.schedule();
  }
  detach(config: RoutineTimerConfig) { this.emit({ config, sourceId: null, sourceVersion: null, dirty: true }); this.schedule(); }
  schedule() { if (this.timer) clearTimeout(this.timer); this.timer = setTimeout(() => { this.timer = null; void this.flush(); }, this.delay); }
  flush(): Promise<boolean> {
    if (!this.live || this.state.conflict) return Promise.resolve(false);
    if (this.pending) return this.pending;
    this.pending = this.persist().finally(() => { this.pending = null; }); return this.pending;
  }
  private async persist() {
    this.emit({ saving: true, error: "" });
    try {
      while (this.live) {
        const captured = payload(this.state, this.parse), key = canonicalEditorValue(captured);
        if (key === this.acknowledged) { this.emit({ dirty: false }); return true; }
        const version = this.state.draftVersion;
        let result: RoutineLibraryState;
        try { result = await this.call({ action: "draft", ...captured, version }); }
        catch (failure) {
          let remote: RoutineLibraryState;
          try { remote = await this.call(); } catch { throw failure; }
          if (!this.live) return false;
          if (remote.draft && (version === 0 ? remote.draft.version > 0 : remote.draft.version === version + 1) && equal({ config: remote.draft.config, sourceId: remote.draft.sourceId, sourceVersion: remote.draft.sourceVersion ?? null }, captured)) result = remote;
          else if ((remote.draft?.version ?? 0) !== version) { this.emit({ conflict: remote, error: "El borrador cambió en otro dispositivo. Tu copia sigue aquí." }); return false; }
          else throw failure;
        }
        if (!this.live) return false;
        if (!result.draft) throw new Error("No se pudo confirmar el borrador.");
        this.acknowledged = key; this.emit({ draftVersion: result.draft.version });
      }
      return false;
    } catch (failure) { this.emit({ error: (failure as Error).message }); return false; }
    finally { this.emit({ saving: false }); }
  }
  resolveConflict(keepMine: boolean) {
    const remote = this.state.conflict;
    if (!remote) return;
    if (!keepMine && remote.draft) {
      const draft = remote.draft;
      this.acknowledged = canonicalEditorValue({ config: draft.config, sourceId: draft.sourceId, sourceVersion: draft.sourceVersion ?? null });
      this.emit({ config: draft.config, sourceId: draft.sourceId, sourceVersion: draft.sourceVersion ?? null, draftVersion: draft.version, dirty: false, error: "", conflict: null });
    } else {
      this.acknowledged = null; this.emit({ draftVersion: remote.draft?.version ?? 0, dirty: true, error: "", conflict: null }); this.schedule();
    }
  }
  activate() { this.live = true; this.schedule(); }
  dispose() { this.live = false; if (this.timer) clearTimeout(this.timer); this.listeners.clear(); }
}
