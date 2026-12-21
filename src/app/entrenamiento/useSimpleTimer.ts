"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  compileTimeline, confirmWindow, createTimer, hydrateTimerRun, DEFAULT_TIMER_CONFIG, pauseTimer, resetTimer, resumeTimer, sampleTimer,
  simpleSequence, startTimer, timerSnapshot, type TimerConfig, type TimerEvent, type TimerNode, type TimerRun,
} from "@/lib/training/simple-timer";
import { projectExecution } from "@/lib/training/timer-execution";
import { primaryCue, TimerCues } from "@/lib/training/timer-cues";
import { TimerAudio } from "@/lib/training/timer-audio";
import { applyAdjustment, adjustmentOptions, type TimerAdjustment } from "@/lib/training/timer-adjustments";
import { useTimerWakeLock } from "./useTimerWakeLock";

const subscribeSupport = () => () => {};
const noSupport = () => false;
const supportsVoice = () => typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
const supportsVibration = () => typeof navigator !== "undefined" && typeof navigator.vibrate === "function";

const now = () => ({ monotonic: performance.now(), wall: Date.now(), visible: document.visibilityState === "visible" });

export function useSimpleTimer(visible: boolean) {
  const [run] = useState(() => createTimer(compileTimeline(simpleSequence(DEFAULT_TIMER_CONFIG))));
  const [snapshot, setSnapshot] = useState(() => timerSnapshot(run));
  const [changeVersion, setChangeVersion] = useState(0);
  const audio = useRef<TimerAudio | null>(null);
  const cues = useRef<TimerCues | null>(null);
  const getCues = useCallback(() => cues.current ??= new TimerCues(), []);
  const [voice, setVoice] = useState(false), [vibration, setVibration] = useState(false);
  const cueSupport = {
    voice: useSyncExternalStore(subscribeSupport, supportsVoice, noSupport),
    vibration: useSyncExternalStore(subscribeSupport, supportsVibration, noSupport),
  };
  const mutedRef = useRef(false);
  const [muted, setMuted] = useState(false), [audioUnavailable, setAudioUnavailable] = useState(false);
  const publish = useCallback((events: TimerEvent[]) => {
    const current = timerSnapshot(run);
    setSnapshot(current);
    if (document.visibilityState !== "visible" || run.status === "paused" || run.status === "idle") {
      cues.current?.stop(); return;
    }
    const event = primaryCue(events);
    const spoken = cues.current?.handle(event ? [event] : [], projectExecution(run.timeline, run.log, run.elapsedMs, run.nodes).timeline, current.remainingMs, !mutedRef.current);
    if (!event || mutedRef.current || spoken) return;
    if (audio.current && !audio.current.play(event)) setAudioUnavailable(true);
  }, [run]);
  const unlock = useCallback(async () => {
    const service = audio.current ??= new TimerAudio();
    const ok = await service.unlock();
    setAudioUnavailable(!ok);
    return ok ? service : null;
  }, []);
  const startNodes = useCallback((nodes: TimerNode[]) => {
    if (run.status !== "idle") return;
    Object.assign(run, createTimer(compileTimeline(nodes), nodes));
    const events = startTimer(run, now());
    if (!mutedRef.current) void unlock().then(service => {
      if (service && !mutedRef.current && run.status === "running" && run.elapsedMs < 200)
        { const event = primaryCue(events);
          if (event && !cues.current?.handle([event], run.timeline, timerSnapshot(run).remainingMs, true)) service.play(event); }
    });
    setSnapshot(timerSnapshot(run));
  }, [run, unlock]);
  const start = useCallback((config: TimerConfig) => startNodes(simpleSequence(config)), [startNodes]);
  const confirm = useCallback(() => {
    const id = timerSnapshot(run).position?.occurrenceId;
    if (id) {
      const events = confirmWindow(run, id, now());
      publish(events);
      if (events.some(event => event.type === "windowFinished")) setChangeVersion(v => v + 1);
    }
  }, [run, publish]);
  const pause = useCallback(() => { const events = pauseTimer(run, now()); audio.current?.stop(); cues.current?.stop(); publish(events); }, [run, publish]);
  const resume = useCallback(() => {
    if (!mutedRef.current) void unlock();
    resumeTimer(run, now()); setSnapshot(timerSnapshot(run));
  }, [run, unlock]);
  const reset = useCallback(() => { audio.current?.stop(); cues.current?.stop(); publish(resetTimer(run, now())); }, [run, publish]);
  const getRun = useCallback(() => structuredClone(run), [run]);
  const restoreRun = useCallback((saved: TimerRun) => {
    audio.current?.stop(); cues.current?.stop();
    hydrateTimerRun(run, saved);
    setSnapshot(timerSnapshot(run));
  }, [run]);
  const getAdjustmentOptions = useCallback(() => adjustmentOptions(run), [run]);
  const adjust = useCallback((action: TimerAdjustment) => {
    try {
      const events = applyAdjustment(run, action, now());
      audio.current?.stop(); cues.current?.stop();
      publish(events);
      setChangeVersion(v => v + 1);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : "No se pudo aplicar el ajuste.";
    }
  }, [run, publish]);
  const toggleMute = useCallback(() => {
    mutedRef.current = !mutedRef.current; setMuted(mutedRef.current);
    if (mutedRef.current) { audio.current?.stop(); cues.current?.stopVoice(); }
    else void unlock();
  }, [unlock]);
  const toggleVoice = useCallback(() => {
    const service = getCues();
    service.voice = !service.voice;
    if (service.voice) service.prepareVoice(); else service.stopVoice();
    setVoice(service.voice);
  }, [getCues]);
  const toggleVibration = useCallback(() => {
    const service = getCues();
    service.vibration = !service.vibration;
    if (!service.vibration && service.vibrationSupported) { try { navigator.vibrate(0); } catch { /* unsupported */ } }
    setVibration(service.vibration);
  }, [getCues]);
  useEffect(() => {
    const service = getCues();
    return () => service.stop();
  }, [getCues]);
  const testSound = useCallback(() => {
    void unlock().then(service => {
      if (service) service.play({ type: "phaseChanged", timestamp: Date.now(), from: null, to: run.timeline[0] });
    });
  }, [run, unlock]);

  useEffect(() => {
    if (snapshot.status !== "running") return;
    const tick = () => publish(sampleTimer(run, now()));
    const interval = window.setInterval(tick, 100);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("pageshow", tick); window.addEventListener("focus", tick);
    return () => {
      clearInterval(interval); document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("pageshow", tick); window.removeEventListener("focus", tick);
    };
  }, [snapshot.status, run, publish]);

  useEffect(() => {
    const active = () => run.status === "running" || run.status === "paused";
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (active()) { event.preventDefault(); event.returnValue = ""; }
    };
    // App Router has no beforePopState. Cancel traversals where the Navigation API permits it.
    type NavigationEvent = Event & { navigationType: string; destination: { url: string } };
    type NavigationTarget = EventTarget & {
      addEventListener(type: "navigate", listener: (event: NavigationEvent) => void): void;
      removeEventListener(type: "navigate", listener: (event: NavigationEvent) => void): void;
    };
    const navigation = (window as Window & { navigation?: NavigationTarget }).navigation;
    const traverse = (event: NavigationEvent) => {
      if (event.navigationType !== "traverse" || !event.cancelable || !active()) return;
      const destination = new URL(event.destination.url);
      if (destination.origin === location.origin && destination.pathname === location.pathname) return;
      if (!window.confirm("¿Salir y descartar la sesión del temporizador?")) event.preventDefault();
    };
    // Normal links can also leave the page without a document unload in the App Router.
    const linkClick = (event: MouseEvent) => {
      if (!active() || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href, location.href);
      if (url.origin === location.origin && url.pathname === location.pathname) return;
      if (!window.confirm("¿Salir y descartar la sesión del temporizador?")) {
        event.preventDefault(); event.stopImmediatePropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", linkClick, true);
    navigation?.addEventListener("navigate", traverse);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", linkClick, true);
      navigation?.removeEventListener("navigate", traverse);
      audio.current?.dispose(); audio.current = null;
    };
  }, [run]);
  useTimerWakeLock(visible && snapshot.status === "running");
  return { snapshot, changeVersion, start, startNodes, confirm, pause, resume, reset, getRun, restoreRun, adjust, getAdjustmentOptions, muted, toggleMute, testSound, audioUnavailable,
    voice, vibration, cueSupport, toggleVoice, toggleVibration };
}
