"use client";
import { useEffect, useState } from "react";

export function useStopwatchWakeLock(active: boolean, enabled: boolean) {
  const [availability, setAvailability] = useState<"available" | "unavailable" | "active">("available");
  useEffect(() => {
    if (!("wakeLock" in navigator)) {
      queueMicrotask(() => setAvailability("unavailable"));
      return;
    }
    let lock: WakeLockSentinel | undefined;
    let disposed = false;
    let requesting = false;
    async function release() {
      const current = lock;
      lock = undefined;
      if (current && !current.released) await current.release().catch(() => {});
    }
    async function sync() {
      if (!active || !enabled || document.visibilityState !== "visible") {
        await release();
        if (!disposed) setAvailability("available");
        return;
      }
      if (lock && !lock.released || requesting) return;
      requesting = true;
      try {
        const acquired = await navigator.wakeLock.request("screen");
        if (disposed || document.visibilityState !== "visible") {
          await acquired.release().catch(() => {});
          return;
        }
        lock = acquired;
        setAvailability("active");
        acquired.addEventListener("release", () => {
          if (lock === acquired) lock = undefined;
          if (!disposed) setAvailability("available");
        }, { once: true });
      } catch {
        if (!disposed) setAvailability("unavailable");
      } finally { requesting = false; }
    }
    void sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", sync);
      void release();
    };
  }, [active, enabled]);
  return availability;
}
