import { type BlockTimerConfig } from "./block-timer.ts";
import { draftFromEditor, editorFromDraft, TIMER_OPERATION_TTL, type SavedTimer, type TimerDraft, type TimerSource, type TimerState } from "./timer-config.ts";

import { newTimerSequence, restoreTimerSequence, timerSequenceChanged } from "./timer-sequence.ts";

type Body = Record<string, unknown>;
type Result = TimerState & { item: SavedTimer | null };
export type TimerConflict = { kind: "draft"; remote: TimerDraft | null } | { kind: "saved"; remote: SavedTimer; action: Body };
type Snapshot = TimerState & { ready: boolean; config: BlockTimerConfig; sourceSaved: TimerSource; status: string; notice: string; error: string; conflict: TimerConflict | null; busy: boolean; pendingUses: number; loadRevision: number };
type PendingUse = { operationId: string; config: BlockTimerConfig; createdAt: number; attempts: number; timer?: ReturnType<typeof setTimeout> };
export class TimerRequestError extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}
const copy = <T,>(value: T): T => structuredClone(value);
const same = (a: BlockTimerConfig, b: BlockTimerConfig) => !timerSequenceChanged(draftFromEditor(a), draftFromEditor(b));
const message = (error: unknown) => error instanceof TimerRequestError ? error.message : "No se pudo conectar. Conservamos tu copia para reintentar.";
function initial(scope: string, writable: boolean): Snapshot {
  return { scope, writable, preferences: { mode: "hiit", sound: true }, draft: null, saved: [], recent: [], ready: false, config: newTimerSequence(), sourceSaved: null, status: "", notice: "", error: "", conflict: null, busy: false, pendingUses: 0, loadRevision: 0 };
}

// One instance per mounted profile. All asynchronous paths check its generation and server scope.
export class TimerClient {
  private snapshot: Snapshot;
  private listeners = new Set<() => void>();
  private generation = 0;
  private alive = false;
  private controllers = new Set<AbortController>();
  private debounce?: ReturnType<typeof setTimeout>;
  private saving = false;
  private blocked = false;
  private revision = 0;
  private confirmed = 0;
  private draftVersion = 0;
  private collectionEpoch = 0;
  private draftConflict: Extract<TimerConflict, { kind: "draft" }> | null = null;
  private savedConflict: Extract<TimerConflict, { kind: "saved" }> | null = null;
  private baseline: BlockTimerConfig = newTimerSequence();
  private uses = new Map<string, PendingUse>();
  private preferenceQueue: Promise<void> = Promise.resolve();
  readonly scope: string;
  private transport: typeof fetch;
  constructor(scope: string, writable: boolean, transport: typeof fetch = fetch) { this.scope = scope; this.transport = transport; this.snapshot = initial(scope, writable); }
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private emit(patch: Partial<Snapshot>) { this.snapshot = { ...this.snapshot, ...patch, conflict: this.draftConflict ?? this.savedConflict }; this.listeners.forEach(listener => listener()); }
  private setConflict(conflict: TimerConflict) {
    if (conflict.kind === "draft") this.draftConflict = conflict; else this.savedConflict = conflict;
    this.emit({});
  }
  private clearConflict(kind: TimerConflict["kind"]) {
    if (kind === "draft") this.draftConflict = null; else this.savedConflict = null;
    this.emit({});
  }
  private current(generation: number) { return this.alive && generation === this.generation; }
  private async request(body?: Body, keepalive = false): Promise<Result> {
    const generation = this.generation, controller = new AbortController(); this.controllers.add(controller);
    try {
      const transport = this.transport;
      const res = await transport("/api/training/timer", { method: body ? "POST" : "GET", cache: "no-store", credentials: "same-origin", signal: controller.signal, keepalive, headers: { "Content-Type": "application/json", "X-Timer-Scope": this.scope }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const data = await res.json();
      if (!this.current(generation)) throw new DOMException("Perfil cambiado", "AbortError");
      if (!res.ok) throw new TimerRequestError(data.code, data.error ?? "No se pudo guardar.");
      if (data.scope !== this.scope) { this.dispose(); throw new DOMException("Perfil cambiado", "AbortError"); }
      return data;
    } finally { this.controllers.delete(controller); }
  }
  async start() {
    if (this.snapshot.ready) return;
    this.alive = true; const generation = ++this.generation;
    try {
      const data = await this.request(); if (!this.current(generation)) return;
      const config = editorFromDraft(restoreTimerSequence(data.draft).config);
      this.baseline = copy(config); this.draftVersion = data.draft?.version ?? 0;
      let sourceSaved = data.draft?.sourceSaved ?? null;
      const missing = sourceSaved && !data.saved.some(item => item.id === sourceSaved!.id);
      if (missing) sourceSaved = null;
      this.emit({ ...data, config, sourceSaved, ready: true, notice: missing ? "Este guardado fue eliminado. Podés guardar como nuevo." : "" });
      if (missing && data.writable) this.changed();
    } catch (error) { if (this.current(generation)) this.emit({ error: message(error), status: "No se pudo recuperar la configuración." }); }
  }
  dispose() {
    this.alive = false; this.generation++; clearTimeout(this.debounce); this.controllers.forEach(controller => controller.abort()); this.controllers.clear(); this.clearUses();
    this.draftConflict = null; this.savedConflict = null; this.saving = false; this.blocked = false; this.revision = 0; this.confirmed = 0; this.draftVersion = 0;
    this.emit({ ...initial(this.scope, this.snapshot.writable), status: "" });
  }
  clearUses() { this.uses.forEach(use => clearTimeout(use.timer)); this.uses.clear(); this.emit({ pendingUses: 0 }); }
  setConfig(update: BlockTimerConfig | ((value: BlockTimerConfig) => BlockTimerConfig)) {
    if (!this.snapshot.ready) return;
    const config = typeof update === "function" ? update(this.snapshot.config) : update;
    this.emit({ config, notice: "" }); this.changed();
  }
  private changed() {
    if (!this.snapshot.writable || !this.alive) return;
    this.revision++; clearTimeout(this.debounce);
    if (this.blocked) return;
    this.emit({ status: "Cambios pendientes" });
    this.debounce = setTimeout(() => { void this.flush(); }, 800);
  }
  async flush(keepalive = false) {
    clearTimeout(this.debounce);
    if (!this.alive || !this.snapshot.ready || !this.snapshot.writable || this.blocked || this.saving || this.confirmed === this.revision) return;
    const generation = this.generation, revision = this.revision;
    const body = { action: "draft", version: this.draftVersion, config: draftFromEditor(this.snapshot.config), sourceSaved: copy(this.snapshot.sourceSaved) };
    this.saving = true; this.emit({ status: "Guardando borrador…" });
    let succeeded = false;
    try {
      const data = await this.request(body, keepalive); if (!this.current(generation)) return;
      this.draftVersion = data.draft!.version; this.confirmed = revision; succeeded = true;
      this.emit({ draft: data.draft, status: revision === this.revision ? "Borrador guardado" : "Cambios pendientes", error: "" });
    } catch (error) {
      if (!this.current(generation)) return;
      this.blocked = true; clearTimeout(this.debounce);
      if (error instanceof TimerRequestError && error.code === "VERSION_CONFLICT") {
        try { const data = await this.request(); if (this.current(generation)) { this.setConflict({ kind: "draft", remote: data.draft }); this.emit({ status: "El borrador cambió en otro dispositivo. Tu copia se conserva." }); } }
        catch { if (this.current(generation)) this.emit({ error: "No se pudo consultar el conflicto. Reintentá.", status: "Cambios sin confirmar" }); }
      } else this.emit({ error: message(error), status: "Cambios sin confirmar" });
    } finally {
      if (this.current(generation)) { this.saving = false; if (succeeded && this.revision !== this.confirmed) void this.flush(keepalive); }
    }
  }
  retryDraft() { if (this.snapshot.conflict) return; this.blocked = false; this.emit({ error: "" }); void this.flush(); }
  setSound = (update: boolean | ((value: boolean) => boolean)) => { this.setPreference({ sound: typeof update === "function" ? update(this.snapshot.preferences.sound) : update }); };
  setPreference(patch: Partial<TimerState["preferences"]>) {
    if (!this.snapshot.ready) return;
    this.emit({ preferences: { ...this.snapshot.preferences, ...patch } });
    if (!this.snapshot.writable) return;
    const generation = this.generation;
    // Field updates retain click order even when network requests have different latency.
    this.preferenceQueue = this.preferenceQueue.then(async () => {
      if (!this.current(generation)) return;
      try { await this.request({ action: "preferences", ...patch }); }
      catch (error) { if (this.current(generation)) this.emit({ error: `${message(error)} Volvé a elegir la preferencia para reintentar.` }); }
    });
  }
  load(config: BlockTimerConfig, sourceSaved: TimerSource): boolean {
    return this.replace(config, sourceSaved, "¿Cargar otro temporizador? Se reemplazará el borrador con tus cambios.");
  }
  newSequence(): boolean {
    if (this.snapshot.busy || this.snapshot.conflict) return false;
    return this.replace(newTimerSequence(), null, "¿Crear un temporizador nuevo? Se reemplazará el borrador con tus cambios.");
  }
  private replace(config: BlockTimerConfig, sourceSaved: TimerSource, question: string): boolean {
    if (!this.snapshot.ready) return false;
    if (!same(this.snapshot.config, this.baseline) && !window.confirm(question)) return false;
    this.baseline = copy(config);
    this.emit({ config: copy(config), sourceSaved: copy(sourceSaved), loadRevision: this.snapshot.loadRevision + 1, notice: "Temporizador cargado", status: "" });
    this.changed(); return true;
  }
  private collections(data: Result) {
    this.emit({ saved: data.saved, recent: data.recent });
    if (this.snapshot.sourceSaved && !data.saved.some(item => item.id === this.snapshot.sourceSaved!.id)) {
      this.emit({ sourceSaved: null, notice: "Este guardado fue eliminado. Podés guardar como nuevo." }); this.changed();
    }
  }
  async refresh() {
    if (!this.alive || !this.snapshot.ready) return;
    const generation = this.generation, epoch = this.collectionEpoch;
    try { const data = await this.request(); if (this.current(generation) && epoch === this.collectionEpoch) this.collections(data); }
    catch { /* Keep local edits and retry reading on the next focus. */ }
  }
  async mutate(action: Body, resolving = false): Promise<boolean> {
    if (this.snapshot.busy || !this.snapshot.writable || !this.alive || (!resolving && this.snapshot.conflict !== null)) return false;
    const generation = this.generation; this.collectionEpoch++;
    this.emit({ busy: true, error: "", notice: "" });
    try {
      const data = await this.request(action); if (!this.current(generation)) return false;
      this.collections(data);
      if (data.item && (action.action === "create" || this.snapshot.sourceSaved?.id === data.item.id)) {
        this.emit({ sourceSaved: { id: data.item.id, version: data.item.version } }); this.changed();
      }
      if (action.action === "create" || action.action === "update") this.baseline = copy(action.config as BlockTimerConfig);
      if (action.action === "delete" && this.snapshot.sourceSaved?.id === action.id) { this.emit({ sourceSaved: null }); this.changed(); }
      this.clearConflict("saved");
      this.emit({ status: action.action === "delete" ? "Guardado eliminado" : "Temporizador guardado" });
      return true;
    } catch (error) {
      if (!this.current(generation)) return false;
      if (error instanceof TimerRequestError && error.code === "SAVED_TIMER_NOT_FOUND") this.clearConflict("saved");
      if (error instanceof TimerRequestError && (error.code === "VERSION_CONFLICT" || error.code === "SAVED_TIMER_NOT_FOUND" || error.code === "SAVED_TIMER_LIMIT_REACHED")) {
        if (error.code === "SAVED_TIMER_NOT_FOUND" && action.action === "delete") {
          this.emit({ saved: this.snapshot.saved.filter(item => item.id !== action.id) });
          if (this.snapshot.sourceSaved?.id === action.id) { this.emit({ sourceSaved: null }); this.changed(); }
          this.emit({ status: "Guardado eliminado" }); return true;
        }
        try {
          const data = await this.request(); if (!this.current(generation)) return false;
          this.collections(data); const remote = data.saved.find(item => item.id === action.id);
          if (error.code === "VERSION_CONFLICT" && remote) { this.setConflict({ kind: "saved", remote, action: copy(action) }); this.emit({ status: "Este guardado cambió en otro dispositivo. Tu copia se conserva." }); }
          else {
            if (action.id === this.snapshot.sourceSaved?.id) { this.emit({ sourceSaved: null }); this.changed(); }
            this.emit({ error: error.message });
          }
        } catch { if (this.current(generation)) this.emit({ error: "No se pudo consultar la versión actual. Tu copia se conserva; reintentá." }); }
      } else this.emit({ error: message(error) });
      return false;
    } finally { if (this.current(generation)) this.emit({ busy: false }); }
  }
  async resolveConflict(replace: boolean) {
    const conflict = this.snapshot.conflict; if (!conflict) return false;
    if (conflict.kind === "draft") {
      if (!replace) {
        if (conflict.remote && !this.load(editorFromDraft(conflict.remote.config), conflict.remote.sourceSaved)) return false;
        if (!conflict.remote && !this.load(newTimerSequence(), null)) return false;
      }
      this.draftVersion = conflict.remote?.version ?? 0;
      this.blocked = false; this.clearConflict("draft"); this.emit({ error: "" });
      if (replace) { this.changed(); await this.flush(); }
      else { clearTimeout(this.debounce); this.confirmed = this.revision; this.emit({ draft: conflict.remote, status: "Versión remota cargada" }); }
    } else {
      if (replace) {
        if (conflict.action.action === "delete" && !window.confirm(`«${conflict.remote.name}» cambió. ¿Eliminar la versión actual?`)) return false;
        return await this.mutate({ ...conflict.action, version: conflict.remote.version }, true);
      } else {
        if (conflict.action.action === "update" && !this.load(conflict.remote.config, { id: conflict.remote.id, version: conflict.remote.version })) return false;
        this.clearConflict("saved"); this.emit({ status: "Versión remota cargada" });
        if (this.snapshot.sourceSaved?.id === conflict.remote.id) { this.emit({ sourceSaved: { id: conflict.remote.id, version: conflict.remote.version } }); this.changed(); }
      }
    }
    return true;
  }
  recordUse(config: BlockTimerConfig) {
    void this.flush();
    if (!this.snapshot.writable) return;
    const use: PendingUse = { operationId: crypto.randomUUID(), config: copy(config), attempts: 0, createdAt: Date.now() };
    this.uses.set(use.operationId, use); this.emit({ pendingUses: this.uses.size }); void this.sendUse(use);
  }
  private async sendUse(use: PendingUse) {
    if (!this.alive || !this.uses.has(use.operationId)) return;
    if (Date.now() - use.createdAt >= TIMER_OPERATION_TTL) { this.uses.delete(use.operationId); this.emit({ pendingUses: this.uses.size }); return; }
    clearTimeout(use.timer); const generation = this.generation;
    try {
      const data = await this.request({ action: "use", operationId: use.operationId, config: use.config });
      if (!this.current(generation) || !this.uses.has(use.operationId)) return;
      this.emit({ recent: data.recent }); this.uses.delete(use.operationId); this.emit({ pendingUses: this.uses.size });
    } catch {
      if (!this.current(generation) || !this.uses.has(use.operationId)) return;
      const delay = [2000, 5000, 15000][use.attempts++];
      if (delay !== undefined) use.timer = setTimeout(() => { void this.sendUse(use); }, delay);
      else this.emit({ error: "No se pudo registrar un reciente. Podés reintentar mientras esta pantalla siga abierta." });
    }
  }
  retryUses() { this.uses.forEach(use => { void this.sendUse(use); }); }
}
