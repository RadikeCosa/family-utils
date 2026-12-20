export const MAX_STOPWATCH_MS = 359_999_990;
export const MAX_LAPS = 999;

export type StopwatchLap = { partialMs: number; totalMs: number };
export type StopwatchState = {
  version: 1;
  status: "idle" | "running" | "paused";
  startedAt: number | null;
  accumulatedMs: number;
  laps: StopwatchLap[];
  lapStartElapsedMs: number;
};

export function emptyStopwatch(): StopwatchState {
  return { version: 1, status: "idle", startedAt: null, accumulatedMs: 0, laps: [], lapStartElapsedMs: 0 };
}

export function elapsedTime(state: StopwatchState, now: number): number {
  const runningMs = state.status === "running" && state.startedAt !== null
    ? Math.max(0, now - state.startedAt) : 0;
  return Math.min(MAX_STOPWATCH_MS, Math.max(0, state.accumulatedMs + runningMs));
}

export function stopwatchAction(state: StopwatchState, action: "start" | "pause" | "lap" | "reset", now: number): StopwatchState {
  const elapsed = Math.max(state.lapStartElapsedMs, elapsedTime(state, now));
  if (action === "reset") return emptyStopwatch();
  if (action === "start" && state.status !== "running" && elapsed < MAX_STOPWATCH_MS) {
    return { ...state, status: "running", startedAt: now };
  }
  if (action === "pause" && state.status === "running") {
    return { ...state, status: "paused", startedAt: null, accumulatedMs: elapsed };
  }
  if (action === "lap" && state.status === "running" && state.laps.length < MAX_LAPS && elapsed < MAX_STOPWATCH_MS) {
    return { ...state, accumulatedMs: elapsed, startedAt: now,
      laps: [...state.laps, { partialMs: elapsed - state.lapStartElapsedMs, totalMs: elapsed }],
      lapStartElapsedMs: elapsed };
  }
  return state;
}

export function formatStopwatch(ms: number): string {
  const centiseconds = Math.floor(Math.min(MAX_STOPWATCH_MS, Math.max(0, ms)) / 10);
  const hours = Math.floor(centiseconds / 360000);
  const minutes = Math.floor(centiseconds / 6000) % 60;
  const seconds = Math.floor(centiseconds / 100) % 60;
  const fraction = centiseconds % 100;
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${hours ? hours + ":" : ""}${pad(minutes)}:${pad(seconds)}.${pad(fraction)}`;
}

export function lapExtremes(laps: StopwatchLap[]): { best: number; worst: number } | null {
  if (laps.length < 2) return null;
  let best = 0, worst = 0;
  for (let index = 1; index < laps.length; index++) {
    if (laps[index].partialMs < laps[best].partialMs) best = index;
    if (laps[index].partialMs > laps[worst].partialMs) worst = index;
  }
  return { best, worst };
}
