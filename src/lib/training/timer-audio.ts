import type { TimerEvent } from "./simple-timer.ts";
type Tone = { frequency: number; duration: number; delay?: number };
const tones: Partial<Record<TimerEvent["type"], readonly Tone[]>> = {
  countdown: [{ frequency: 660, duration: 0.07 }],
  phaseChanged: [{ frequency: 880, duration: 0.16 }],
  finished: [{ frequency: 880, duration: 0.16 }, { frequency: 1100, duration: 0.26, delay: 0.2 }],
};
export class TimerAudio {
  private context: AudioContext | null = null;
  private nodes = new Set<OscillatorNode>();
  async unlock(): Promise<boolean> {
    try {
      if (typeof AudioContext === "undefined") return false;
      this.context ??= new AudioContext();
      if (this.context.state !== "running") await this.context.resume();
      return this.context.state === "running";
    } catch { return false; }
  }
  play(event: TimerEvent): boolean {
    const notes = tones[event.type];
    if (!notes) return true;
    const context = this.context;
    if (!context || context.state !== "running") return false;
    try {
      for (const tone of notes) {
        const oscillator = context.createOscillator(), gain = context.createGain();
        const start = context.currentTime + (tone.delay ?? 0);
        oscillator.type = "sine"; oscillator.frequency.value = tone.frequency;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(0.12, start + 0.01);
        gain.gain.linearRampToValueAtTime(0, start + tone.duration);
        oscillator.connect(gain); gain.connect(context.destination);
        this.nodes.add(oscillator);
        oscillator.onended = () => { this.nodes.delete(oscillator); oscillator.disconnect(); gain.disconnect(); };
        oscillator.start(start); oscillator.stop(start + tone.duration);
      }
      return true;
    } catch { return false; }
  }
  stop(): void {
    for (const node of this.nodes) { try { node.stop(); } catch { /* already stopped */ } }
    this.nodes.clear();
  }
  dispose(): void {
    this.stop();
    const context = this.context; this.context = null;
    if (context) void context.close().catch(() => {});
  }
}
