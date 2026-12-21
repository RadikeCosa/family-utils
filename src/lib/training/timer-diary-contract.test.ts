import test from "node:test";
import assert from "node:assert/strict";
import { timerDiaryReview, diaryObservations } from "./timer-diary-contract.ts";
const input = { date: "2026-01-01", effort: 5, durationSeconds: 30, confirmedBikeSeconds: null, observations: {} };
test("review validates effort, date and duration without inventing optional data", () => {
  assert.deepEqual(timerDiaryReview(input, "2026-01-02"), input);
  for (const change of [{ effort: 0 }, { effort: 11 }, { durationSeconds: -1 }, { date: "2026-01-03" }, { confirmedBikeSeconds: -1 }])
    assert.throws(() => timerDiaryReview({ ...input, ...change }, "2026-01-02"));
});
test("observations accept private next-day notes and reject unknown fields", () => {
  assert.deepEqual(diaryObservations({ nextDayKnees: "  Sin novedades  ", notes: "" }), { nextDayKnees: "Sin novedades" });
  assert.throws(() => diaryObservations({ extra: "no" }));
});
