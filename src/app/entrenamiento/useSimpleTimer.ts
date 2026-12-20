"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  compileTimeline, confirmWindow, createTimer, DEFAULT_TIMER_CONFIG, pauseTimer, resetTimer, resumeTimer, sampleTimer,
  simpleSequence, startTimer, timerSnapshot, type TimerConfig, type TimerEvent, type TimerNode,
} from "@/lib/training/simple-timer";
import { TimerAudio } from "@/lib/training/timer-audio";
import { useTimerWakeLock } from "./useTimerWakeLock";

const now = () => ({ monotonic: performance.now(), wall: Date.now(), visible: document.visibilityState === "visible" });

export function useSimpleTimer(visible: boolean) {
  const [run] = useState(() => createTimer(compileTimeline(simpleSequence(DEFAULT_TIMER_CONFIG))));
  const [snapshot, setSnapshot] = useState(() => timerSnapshot(run));
  const audio = useRef<TimerAudio | null>(null);
  const mutedRef = useRef(false);
  const [muted, setMuted] = useState(false), [audioUnavailable, setAudioUnavailable] = useState(false);
  const publish = useCallback((events: TimerEvent[]) => {
    setSnapshot(timerSnapshot(run));
    if (mutedRef.current || document.visibilityState !== "visible") return;
    for (const event of events) if (audio.current && !audio.current.play(event)) setAudioUnavailable(true);
  }, [run]);
  const unlock = useCallback(async () => {
    const service = audio.current ??= new TimerAudio();
    const ok = await service.unlock();
    setAudioUnavailable(!ok);
    return ok ? service : null;
  }, []);
  const startNodes = useCallback((nodes: TimerNode[]) => {
    if (run.status !== "idle") return;
    Object.assign(run, createTimer(compileTimeline(nodes)));
    const events = startTimer(run, now());
    if (!mutedRef.current) void unlock().then(service => {
      if (service && !mutedRef.current && run.status === "running" && run.elapsedMs < 200)
        for (const event of events) service.play(event);
    });
    setSnapshot(timerSnapshot(run));
  }, [run, unlock]);
  const start = useCallback((config: TimerConfig) => startNodes(simpleSequence(config)), [startNodes]);
  const confirm = useCallback(() => {
    const id = timerSnapshot(run).position?.occurrenceId;
    if (id) publish(confirmWindow(run, id, now()));
  }, [run, publish]);
  const pause = useCallback(() => { const events = pauseTimer(run, now()); audio.current?.stop(); publish(events); }, [run, publish]);
  const resume = useCallback(() => {
    if (!mutedRef.current) void unlock();
    resumeTimer(run, now()); setSnapshot(timerSnapshot(run));
  }, [run, unlock]);
  const reset = useCallback(() => { audio.current?.stop(); publish(resetTimer(run, now())); }, [run, publish]);
  const toggleMute = useCallback(() => {
    mutedRef.current = !mutedRef.current; setMuted(mutedRef.current);
    if (mutedRef.current) audio.current?.stop();
    else void unlock();
  }, [unlock]);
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
  return { snapshot, start, startNodes, confirm, pause, resume, reset, muted, toggleMute, testSound, audioUnavailable };
}
