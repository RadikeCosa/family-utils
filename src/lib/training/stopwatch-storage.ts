import { emptyStopwatch, MAX_LAPS, MAX_STOPWATCH_MS, type StopwatchState } from "./stopwatch.ts";

export function stopwatchKey(scope: string) { return `entrenamiento:cronometro:v1:${scope}`; }
export function wakePreferenceKey(scope: string) { return `entrenamiento:cronometro:pantalla:v1:${scope}`; }

export function parseStopwatch(raw: string | null): StopwatchState {
  try {
    if (!raw) return emptyStopwatch();
    const state = JSON.parse(raw);
    const validMs = (value: unknown): value is number =>
      typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= MAX_STOPWATCH_MS;
    if (!state || state.version !== 1 || !["idle", "running", "paused"].includes(state.status)
      || !validMs(state.accumulatedMs) || !validMs(state.lapStartElapsedMs)
      || !Array.isArray(state.laps) || state.laps.length > MAX_LAPS
      || (state.status === "running" ? !Number.isSafeInteger(state.startedAt) || state.startedAt < 0 : state.startedAt !== null)) return emptyStopwatch();
    let previous = 0;
    for (const lap of state.laps) {
      if (!lap || !validMs(lap.partialMs) || !validMs(lap.totalMs) || lap.totalMs - previous !== lap.partialMs) return emptyStopwatch();
      previous = lap.totalMs;
    }
    if (previous !== state.lapStartElapsedMs || previous > state.accumulatedMs
      || (state.status === "idle" && (state.accumulatedMs !== 0 || state.laps.length !== 0))) return emptyStopwatch();
    return state as StopwatchState;
  } catch { return emptyStopwatch(); }
}

export function readStopwatch(storage: Storage, scope: string) {
  try { return parseStopwatch(storage.getItem(stopwatchKey(scope))); } catch { return emptyStopwatch(); }
}
export function writeStopwatch(storage: Storage, scope: string, state: StopwatchState): boolean {
  try { storage.setItem(stopwatchKey(scope), JSON.stringify(state)); return true; } catch { return false; }
}
export function readWakePreference(storage: Storage, scope: string): boolean {
  try { return storage.getItem(wakePreferenceKey(scope)) !== "false"; } catch { return true; }
}
export function writeWakePreference(storage: Storage, scope: string, enabled: boolean): boolean {
  try { storage.setItem(wakePreferenceKey(scope), String(enabled)); return true; } catch { return false; }
}
