export type ReadState<T> = { key: string; status: "idle" | "loading" | "ready" | "error"; value: T | null; error: string; code: string };

/** One cancellable read channel. Older responses never replace the latest selection. */
export class LatestRead<T> {
  private state: ReadState<T> = { key: "", status: "idle", value: null, error: "", code: "" };
  private initial = this.state;
  private listeners = new Set<() => void>();
  private generation = 0;
  private controller: AbortController | null = null;
  getSnapshot = () => this.state;
  getServerSnapshot = () => this.initial;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private publish(state: ReadState<T>) { this.state = state; for (const listener of this.listeners) listener(); }
  cancel = () => { this.generation++; this.controller?.abort(); };
  async load(key: string, request: (signal: AbortSignal) => Promise<T>, merge?: (previous: T, next: T) => T) {
    this.cancel();
    const generation = this.generation, controller = new AbortController();
    this.controller = controller;
    const previous = this.state.key === key ? this.state.value : null;
    this.publish({ key, status: "loading", value: previous, error: "", code: "" });
    try {
      const result = await request(controller.signal);
      if (generation !== this.generation || controller.signal.aborted) return;
      this.publish({ key, status: "ready", value: previous && merge ? merge(previous, result) : result, error: "", code: "" });
    } catch (error) {
      if (generation !== this.generation || controller.signal.aborted) return;
      const failure = error as { message?: string; code?: string };
      this.publish({ key, status: "error", value: previous, error: failure.message || "No se pudieron consultar los registros.", code: failure.code ?? "" });
    }
  }
}
