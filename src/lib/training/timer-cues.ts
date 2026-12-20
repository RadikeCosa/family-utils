import type { TimerEvent, TimelineStep } from "./simple-timer.ts";

type VoiceInfo = { lang: string };
export function preferredSpanishVoice<T extends VoiceInfo>(voices: readonly T[]): T | undefined {
  const normalized = (voice: T) => voice.lang.replace(/_/g, "-").toLowerCase();
  return voices.find(voice => normalized(voice) === "es-ar") ??
    voices.find(voice => normalized(voice) === "es") ??
    voices.find(voice => normalized(voice).startsWith("es-"));
}

/** Announce only at the start of a rest or transition with time before countdown. */
export function announcementFor(step: TimelineStep, timeline: readonly TimelineStep[], remainingMs: number): string | null {
  if (!["rest", "transition"].includes(step.step.kind) || remainingMs <= 3000 ||
      step.endMs - step.startMs - remainingMs > 500) return null;
  const next = timeline.find(item => item.startMs >= step.endMs && item.step.kind === "work");
  if (!next) return null;
  const exercise = next.step.details?.exerciseName || next.step.name;
  const side = step.step.sideChange?.to;
  return side ? `Siguiente: ${exercise}, lado ${side === "left" ? "izquierdo" : "derecho"}.` : `Siguiente: ${exercise}.`;
}

/** One primary cue per sample, with completion and phase changes taking priority. */
export function primaryCue(events: readonly TimerEvent[]): TimerEvent | undefined {
  return events.find(event => event.type === "finished") ??
    [...events].reverse().find(event => event.type === "phaseChanged") ??
    [...events].reverse().find(event => event.type === "countdown");
}

export function intensityAnnouncement(event: Extract<TimerEvent, { type: "phaseChanged" }>, remainingMs: number): string | null {
  const from = event.from?.step, to = event.to.step;
  if (!from || from.kind !== "work" || to.kind !== "work" || !to.intensity ||
      from.intensity === to.intensity || remainingMs <= 3000 ||
      event.to.endMs - event.to.startMs - remainingMs > 500) return null;
  const labels = { easy: "suave", moderate: "moderado", hard: "intenso" };
  return `Tramo ${labels[to.intensity]}.`;
}

export function vibrationPattern(event: TimerEvent): number[] | null {
  if (event.type === "finished") return [180, 100, 300];
  if (event.type === "phaseChanged") return [120];
  return null;
}

/** Browser-only optional cues. The timer never depends on either device API. */
export class TimerCues {
  private pending: ReturnType<typeof setTimeout> | null = null;
  private speaking = false;
  voice = false;
  vibration = false;
  get voiceSupported() { return typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window; }
  get vibrationSupported() { return typeof navigator !== "undefined" && typeof navigator.vibrate === "function"; }
  prepareVoice() {
    if (this.voiceSupported) { try { window.speechSynthesis.getVoices(); } catch { /* unavailable */ } }
  }
  stopVoice() {
    if (this.pending !== null) { clearTimeout(this.pending); this.pending = null; }
    if (this.speaking && this.voiceSupported) window.speechSynthesis.cancel();
    this.speaking = false;
  }
  stop() {
    this.stopVoice();
    if (this.vibration && this.vibrationSupported) { try { navigator.vibrate(0); } catch { /* unsupported device */ } }
  }
  handle(events: readonly TimerEvent[], timeline: readonly TimelineStep[], remainingMs: number, audible: boolean) {
    if (!audible || remainingMs <= 3000) this.stopVoice();
    let spoken = false;
    for (const event of events) {
      if (event.type !== "phaseChanged" && event.type !== "finished") continue;
      this.stopVoice();
      if (this.vibration && this.vibrationSupported) {
        const pattern = vibrationPattern(event);
        if (pattern) { try { navigator.vibrate(pattern); } catch { /* unsupported device */ } }
      }
      if (!audible || !this.voice || !this.voiceSupported || event.type !== "phaseChanged") continue;
      const message = announcementFor(event.to, timeline, remainingMs) ?? intensityAnnouncement(event, remainingMs);
      if (!message) continue;
      const deadline = Date.now() + remainingMs - 3000;
      spoken = true;
      this.pending = setTimeout(() => {
        this.pending = null;
        if (document.visibilityState !== "visible" || Date.now() >= deadline) return;
        try {
          const utterance = new SpeechSynthesisUtterance(message);
          const voice = preferredSpanishVoice(window.speechSynthesis.getVoices());
          if (voice) utterance.voice = voice;
          utterance.lang = voice?.lang ?? "es";
          utterance.onend = utterance.onerror = () => { this.speaking = false; };
          this.speaking = true;
          window.speechSynthesis.speak(utterance);
        } catch { this.speaking = false; }
      }, 300);
    }
    return spoken;
  }
}
