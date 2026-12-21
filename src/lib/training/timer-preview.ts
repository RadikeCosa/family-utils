import { compileTimeline, stepTimeCategory, type Intensity, type StepTimeCategory, type TimerGroup, type TimerNode } from "./simple-timer.ts";

export function routinePreview(root: TimerGroup) {
  const timeline = compileTimeline([root]);
  const categories: Record<StepTimeCategory, number> = {
    station: 0, scheduledRest: 0, includedChange: 0, additionalTransition: 0, windowRemainder: 0, manualRestExtension: 0,
  };
  const bike: Record<Intensity | "unspecified", number> = { easy: 0, moderate: 0, hard: 0, unspecified: 0 };
  const equipment = new Set<string>();
  let includedSideWindows = 0;
  const circuits = new Map<string, { id: string; name: string; rounds: number; durationMs: number; perRound: number[] }>();
  for (const item of timeline) {
    categories[stepTimeCategory(item.step)] += item.endMs - item.startMs;
    if (item.step.activity === "bike") bike[item.step.intensity ?? "unspecified"] += item.endMs - item.startMs;
    if (item.step.details?.material) equipment.add(item.step.details.material);
    if (item.step.kind === "work" && item.step.details?.side === "each") includedSideWindows++;
    const group = item.groups?.find(g => g.role === "circuit");
    if (!group) continue;
    const entry = circuits.get(group.id) ?? { id: group.id, name: group.name ?? group.id,
      rounds: group.rounds, durationMs: 0, perRound: Array<number>(group.rounds).fill(0) };
    const duration = item.endMs - item.startMs;
    entry.durationMs += duration; entry.perRound[group.round - 1] += duration;
    circuits.set(group.id, entry);
  }
  const warnings: string[] = [];
  const inspect = (node: TimerNode) => {
    if (node.type === "step") return;
    if (node.role === "station" && node.expectedDurationMs !== undefined) {
      const actual = compileTimeline([node]).at(-1)!.endMs;
      if (actual !== node.expectedDurationMs) warnings.push(`${node.name ?? node.id}: los tramos no suman el tiempo previsto.`);
    }
    if (node.role === "circuit" && node.expectedDurationMs !== undefined) {
      const steps = compileTimeline([node]);
      const finalRest = node.children.find(child => child.id === node.finalRestId);
      const omittedMs = finalRest?.type === "step" ? finalRest.durationMs : 0;
      for (let round = 1; round <= node.repeats; round++) {
        const actual = steps.filter(step => step.groups?.find(group => group.id === node.id && group.role === "circuit")?.round === round)
          .reduce((sum, step) => sum + step.endMs - step.startMs, 0);
        const expected = node.expectedDurationMs - (round === node.repeats ? omittedMs : 0);
        if (actual !== expected) warnings.push(`${node.name ?? node.id}, vuelta ${round}: el total difiere del previsto.`);
      }
    }
    for (const child of node.children) inspect(child);
    for (const patch of Object.values(node.patches ?? {})) for (const child of Object.values(patch)) if (child) inspect(child);
  };
  inspect(root);
  return { totalMs: timeline.at(-1)!.endMs, categories, bike, equipment: [...equipment],
    circuits: [...circuits.values()], includedSideWindows, warnings: [...new Set(warnings)] };
}

export function routineClock(ms: number): string {
  const seconds = Math.ceil(Math.max(0, ms) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remainder = String(seconds % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${remainder}` : `${minutes}:${remainder}`;
}
