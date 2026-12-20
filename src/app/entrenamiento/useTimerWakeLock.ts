"use client";
import { useEffect } from "react";

export function useTimerWakeLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !("wakeLock" in navigator)) return;
    let disposed = false;
    let lock: WakeLockSentinel | null = null;
    let pending = false;
    let generation = 0;
    const release = () => {
      generation++;
      if (lock) { const previous = lock; lock = null; void previous.release().catch(() => {}); }
    };
    const acquire = async () => {
      if (disposed || document.visibilityState !== "visible" || pending || lock) return;
      pending = true;
      const requestGeneration = generation;
      try {
        const acquired = await navigator.wakeLock.request("screen");
        if (disposed || requestGeneration !== generation || document.visibilityState !== "visible") {
          await acquired.release();
        } else {
          lock = acquired;
          acquired.addEventListener("release", () => { if (lock === acquired) lock = null; }, { once: true });
        }
      } catch { /* Unsupported or denied by the system. */ }
      finally {
        pending = false;
        if (!disposed && requestGeneration !== generation && document.visibilityState === "visible") void acquire();
      }
    };
    const visibility = () => { if (document.visibilityState === "visible") void acquire(); else release(); };
    document.addEventListener("visibilitychange", visibility);
    void acquire();
    return () => { disposed = true; release(); document.removeEventListener("visibilitychange", visibility); };
  }, [enabled]);
}
