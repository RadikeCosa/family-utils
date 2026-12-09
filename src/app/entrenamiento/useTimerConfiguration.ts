"use client";
import { useSyncExternalStore } from "react";
import type { TimerClient } from "@/lib/training/timer-client";
export function useTimerConfiguration(client: TimerClient) {
  const state = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getSnapshot);
  return { state, config: state.config, setConfig: client.setConfig.bind(client), sound: state.preferences.sound, setSound: client.setSound };
}
