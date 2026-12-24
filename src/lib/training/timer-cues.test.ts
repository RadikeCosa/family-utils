import test from "node:test";
import assert from "node:assert/strict";
import { compileTimeline, type TimerEvent } from "./simple-timer.ts";
import { announcementFor, intensityAnnouncement, preferredSpanishVoice, primaryCue, vibrationPattern } from "./timer-cues.ts";
import { bikeStation, stationNode } from "./timer-station.ts";

test("voice selection prefers Argentine Spanish then generic Spanish", () => {
  assert.equal(preferredSpanishVoice([{ lang: "es-ES" }, { lang: "es" }, { lang: "es_AR" }])?.lang, "es_AR");
  assert.equal(preferredSpanishVoice([{ lang: "es-MX" }, { lang: "es" }])?.lang, "es");
  assert.equal(preferredSpanishVoice([{ lang: "en-US" }]), undefined);
});
test("rest and side change announce the next exercise only at the beginning with room before countdown", () => {
  const timeline = compileTimeline([stationNode({ id: "s", name: "Bird dog", mode: "sides",
    durationMs: 90000, changeMs: 10000, firstSide: "left", details: { exerciseName: "Bird dog" } })]);
  assert.equal(announcementFor(timeline[1], timeline, 10000), "Siguiente: Bird dog, lado derecho.");
  assert.equal(announcementFor(timeline[1], timeline, 3000), null);
  assert.equal(announcementFor(timeline[1], timeline, 6000), null);
  const rest = { ...timeline[1], step: { ...timeline[1].step, kind: "rest" as const, sideChange: undefined } };
  assert.equal(announcementFor(rest, timeline, 10000), "Siguiente: Bird dog.");
});
test("coincident cues select one signal with finish and phase taking priority", () => {
  const timeline = compileTimeline([bikeStation()]);
  const change: TimerEvent = { type: "phaseChanged", timestamp: 1, from: timeline[0], to: timeline[1] };
  const count: TimerEvent = { type: "countdown", timestamp: 1, seconds: 3 };
  const finish: TimerEvent = { type: "finished", timestamp: 1 };
  assert.equal(primaryCue([count, change]), change);
  assert.equal(primaryCue([count, change, finish]), finish);
  assert.deepEqual(vibrationPattern(change), [120]);
  assert.equal(vibrationPattern(count), null);
  assert.equal(intensityAnnouncement(change, 30000), "Tramo moderado.");
  assert.equal(intensityAnnouncement(change, 3000), null);
});
