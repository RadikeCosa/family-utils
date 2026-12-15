import assert from "node:assert/strict";
import test from "node:test";
import { strengthRoutine } from "./routine-template.ts";
import { libraryConfig, libraryExercise, personalNotes, routineSelections } from "./routine-library.ts";
import { checkpointRoutine, readRoutineCheckpoint, ROUTINE_RECOVERY_KEY } from "./routine-recovery.ts";
import { createRoutineRun } from "./routine-timer.ts";

test("family configs reject personal data at every nesting level; incomplete drafts remain separate", () => {
  const config = strengthRoutine(); assert.deepEqual(libraryConfig(config), config);
  assert.throws(() => libraryConfig({ ...config, notes: "private" }));
  const copy = structuredClone(config); Object.assign(copy.circuits[0].rounds[0].selections.core, { personalNote: "private" }); assert.throws(() => libraryConfig(copy));
  const draft = { ...config, name: "", circuits: [] }; assert.throws(() => libraryConfig(draft)); assert.equal(libraryConfig(draft, false).name, "");
  const broken = structuredClone(config); broken.circuits[0].blocks[0].durationSeconds = 121;
  assert.throws(() => libraryConfig(broken), /Circuito de fuerza · vuelta 1 · Bici · Bici/);
});
test("notes address one exact exercise and round and cannot target another selection", () => {
  const config = strengthRoutine(), first = routineSelections(config)[0];
  const address = { circuitId: first.circuitId, roundId: first.roundId, blockId: first.blockId, exerciseId: first.exerciseId };
  const note = { ...address, text: "Mancuerna personal" };
  assert.deepEqual(personalNotes([note], config), [note]);
  assert.throws(() => personalNotes([{ ...note, exerciseId: "other" }], config));
  assert.throws(() => personalNotes([note, note], config));
  assert.throws(() => personalNotes([{ ...note, ownerMemberId: "other" }], config));
  assert.throws(() => libraryExercise({ ...config.circuits[0].rounds[0].selections.core.exercise, alternativeIds: ["bird-dog"] }));
});
test("recovery preserves only scoped personal envelope and exact pending registration", () => {
  const config = strengthRoutine(), clock = createRoutineRun(config, 0); clock.elapsedMs = 1200;
  const first = routineSelections(config)[0], address = { circuitId: first.circuitId, roundId: first.roundId, blockId: first.blockId, exerciseId: first.exerciseId };
  const base = checkpointRoutine("owner", "f0000000-0000-4000-8000-000000000001", config, clock, "summary");
  const checkpoint = { ...base, library: { sourceId: config.id, notes: [{ ...address, text: "Mi carga" }] }, registration: { sessionId: base.sessionId, date: "2026-12-15", elapsedMs: 1200, effort: null } };
  let raw: string | null = JSON.stringify(checkpoint); const storage = { getItem: () => raw, removeItem: (key: string) => { assert.equal(key, ROUTINE_RECOVERY_KEY); raw = null; } };
  assert.deepEqual(readRoutineCheckpoint(storage, "owner"), checkpoint);
  assert.equal(readRoutineCheckpoint(storage, "peer"), null); assert.equal(raw, null);
});
