import assert from "node:assert/strict";
import test from "node:test";
import { pauseBlockRun, resumeBlockRun } from "./block-timer.ts";
import { applyRoutineStages, createRoutineRun, generateRoutinePhases, replaceRoutineSelection, routineAlternatives, tickRoutineRun, validateRoutine } from "./routine-timer.ts";
import { PRESS_CHANGE_GUIDANCE, ROUTINE_EXERCISES, strengthRoutine } from "./routine-template.ts";
import { checkpointRoutine, readRoutineCheckpoint, restoreRoutineRun, ROUTINE_RECOVERY_KEY, writeRoutineCheckpoint } from "./routine-recovery.ts";

test("80 minutes: six distinct rounds, twelve bikes, all rests, one warmup and independent cooldown", () => {
  const config = strengthRoutine(), phases = generateRoutinePhases(config);
  assert.deepEqual(validateRoutine(config), []);
  assert.equal(phases.reduce((sum, phase) => sum + phase.durationMs, 0), 4_800_000);
  const blocks = phases.filter(phase => phase.stageIndex === 0);
  assert.equal(blocks.filter(phase => phase.exerciseId === "bike").length, 12);
  assert.equal(blocks.filter(phase => phase.blockId === "rest").length, 6);
  assert.equal(blocks.filter(phase => phase.section === "warmup").length, 2);
  assert.equal(blocks.filter(phase => phase.section === "cooldown").length, 1);
  assert.equal(phases.at(-1)?.durationMs, 180_000);
  assert.equal(phases.at(-1)?.instruction, "");
  assert.equal(phases.at(-1)?.exerciseId, "bike-easy");
  assert.deepEqual(config.circuits[0].rounds.map(round => round.selections.core.exercise.id), ["bird-dog", "sapo", "obliques", "reverse-crunch", "halo", "russian-twist"]);
  for (const [index, round] of config.circuits[0].rounds.entries()) {
    assert.equal(round.selections.arms.exercise.id, ["curl-band", "triceps", "wrist-extension", "hammer", "triceps", "wrist-flexion"][index]);
    assert.equal(round.selections.legs.exercise.id, ["squat-trx", "rdl", "step", "squat-trx", "rdl", "step"][index]);
  }
});

test("actual monotonic engine completes all 4800 seconds, counting internal pauses once", () => {
  const run = createRoutineRun(strengthRoutine(), 0);
  let snapshot = tickRoutineRun(run, 0, 1_000_000);
  let sounds = snapshot.sounds.length;
  for (let ms = 1000; ms <= 4_800_000; ms += 1000) {
    snapshot = tickRoutineRun(run, ms, 1_000_000 + ms);
    assert.equal(snapshot.sounds.some(sound => sound.startsWith("count-")), false);
    sounds += snapshot.sounds.length;
  }
  assert.equal(snapshot.complete, true);
  assert.equal(snapshot.elapsedMs, 4_800_000);
  assert.equal(snapshot.workMs + snapshot.restMs, 4_800_000);
  assert.equal(snapshot.changeMs, 0);
  assert.ok(sounds > 54);
});

test("side and pace cues preserve the remaining block clock; press has no transition countdown", () => {
  const config = strengthRoutine(), phases = generateRoutinePhases(config);
  const press = phases.find(phase => phase.exerciseId === "press-kneeling")!;
  assert.ok(press.description.includes(PRESS_CHANGE_GUIDANCE));
  const run = createRoutineRun(config, 0);
  run.elapsedMs = press.blockStartMs; run.anchorElapsedMs = run.elapsedMs;
  assert.equal(tickRoutineRun(run, 0, 1_000_000).blockRemainingMs, 90_000);
  let snapshot = tickRoutineRun(run, 0, 1_000_000);
  for (let ms = 1000; ms <= 45000; ms += 1000) snapshot = tickRoutineRun(run, ms, 1_000_000 + ms);
  assert.equal(snapshot.phase?.side, "Izquierdo"); assert.equal(snapshot.blockRemainingMs, 45_000);
  assert.ok(snapshot.phase?.instruction.includes(PRESS_CHANGE_GUIDANCE));
  assert.deepEqual(snapshot.sounds, ["start"]);
});

test("multiple circuits independently repeat in order, with once-only bookends", () => {
  const config = strengthRoutine(), second = structuredClone(config.circuits[0]);
  second.id = "second"; second.name = "Segundo circuito"; second.rounds = second.rounds.slice(0, 2);
  config.circuits.push(second);
  const phases = generateRoutinePhases(config);
  assert.equal(phases.reduce((n, phase) => n + phase.durationMs, 0), 6_240_000);
  assert.equal(phases.filter(phase => phase.circuitId === "second" && phase.stageIndex === 0).length, 18);
  assert.equal(phases.find(phase => phase.circuitId === "second")?.round, 1);
  assert.equal(phases.at(-2)?.round, 2); assert.equal(phases.at(-1)?.section, "cooldown");
});

test("alternatives belong to the selected exercise and replacement never inherits side stages", () => {
  const selection = strengthRoutine().circuits[0].rounds[0].selections.upper;
  assert.deepEqual(routineAlternatives(selection, ROUTINE_EXERCISES).map(item => item.id), ["push-elevated"]);
  const alternate = ROUTINE_EXERCISES.find(item => item.id === "push-elevated")!;
  assert.equal(replaceRoutineSelection(selection, alternate).exercise.id, "push-elevated");
  assert.throws(() => replaceRoutineSelection(selection, ROUTINE_EXERCISES.find(item => item.id === "press-seated")!));
  const unilateral = strengthRoutine().circuits[0].rounds[1].selections.upper;
  unilateral.exercise.alternativeIds = [alternate.id];
  const result = replaceRoutineSelection(unilateral, alternate);
  assert.deepEqual(result.stages, []);
  assert.equal(unilateral.stages.length, 2);
});

test("stage edits affect selection copies only and every affected round is validated with context", () => {
  const config = strengthRoutine(), circuit = config.circuits[0];
  const stages = [{ durationSeconds: 20, side: "Derecho" as const, instruction: "Acomodate." }];
  config.circuits[0] = applyRoutineStages(circuit, "hip-extension", stages);
  const errors = validateRoutine(config);
  assert.deepEqual(errors.map(error => error.round), [1, 4]);
  assert.ok(errors.every(error => error.circuit === "Circuito de fuerza" && error.block === "Cadera/gemelos" && error.exercise.includes("Extensión")));
  assert.equal(circuit.rounds[0].selections.hips.stages.length, 3);
  assert.equal(config.circuits[0].rounds[0].selections.hips.exercise.stages.length, 3);
  assert.throws(() => generateRoutinePhases(config));
});

test("validates total limits and stable identities before expansion", () => {
  const config = strengthRoutine(); config.circuits[0].blocks[0].durationSeconds = 0;
  assert.ok(validateRoutine(config).some(error => error.message.includes("3600")));
  const duplicate = strengthRoutine(); duplicate.circuits.push(structuredClone(duplicate.circuits[0]));
  assert.ok(validateRoutine(duplicate).some(error => error.message.includes("únicos")));
  const huge = strengthRoutine(); huge.circuits[0].rounds = Array.from({ length: 100 }, (_, i) => ({ ...structuredClone(huge.circuits[0].rounds[0]), id: `round-${i}` }));
  assert.ok(validateRoutine(huge).some(error => error.message.includes("cuatro horas")));
});

function memoryStorage() {
  const data = new Map<string, string>();
  return { data, getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); }, removeItem: (key: string) => { data.delete(key); } };
}
const sessionId = "f0000000-0000-4000-8000-000000000001";
test("recovery retains frozen selection, identity and elapsed time; resumes paused with no missed cues", () => {
  const storage = memoryStorage(), config = strengthRoutine(), run = createRoutineRun(config, 0);
  for (let ms = 1000; ms <= 35000; ms += 1000) tickRoutineRun(run, ms, 1_000_000 + ms);
  const checkpoint = checkpointRoutine("profile:a", sessionId, config, run, "run");
  config.warmup!.rounds[0].selections["warmup-0"].exercise.name = "Changed after start";
  assert.equal(writeRoutineCheckpoint(storage, checkpoint), true);
  const saved = readRoutineCheckpoint(storage, "profile:a")!;
  const recovered = restoreRoutineRun(saved, 500_000);
  assert.equal(recovered.snapshot.paused, true); assert.equal(recovered.snapshot.elapsedMs, 35_000);
  assert.equal(recovered.snapshot.workMs, 35_000); assert.deepEqual(recovered.snapshot.sounds, []);
  assert.equal(recovered.run.firstWorkAt, run.firstWorkAt); assert.equal(saved.sessionId, sessionId);
  assert.equal(recovered.snapshot.phase?.movement, "Movilidad general");
  resumeBlockRun(recovered.run, 500_000);
  const next = tickRoutineRun(recovered.run, 501_000, 2_000_000);
  assert.equal(next.elapsedMs, 36_000); assert.deepEqual(next.sounds, []);
  assert.equal(next.pausedMs, 0);
});

test("recovery rejects another profile, malformed data, invalid stages, and positions outside timeline", () => {
  const config = strengthRoutine(), run = createRoutineRun(config, 0), storage = memoryStorage();
  const checkpoint = checkpointRoutine("profile:a", sessionId, config, run, "run");
  writeRoutineCheckpoint(storage, checkpoint);
  assert.equal(readRoutineCheckpoint(storage, "profile:b"), null); assert.equal(storage.data.size, 0);
  for (const raw of ["{", JSON.stringify({ ...checkpoint, elapsedMs: 5_000_000 }), JSON.stringify({ ...checkpoint, config: { schemaVersion: 2 } }), JSON.stringify({ ...checkpoint, elapsedMs: -1 })]) {
    storage.setItem(ROUTINE_RECOVERY_KEY, raw);
    assert.equal(readRoutineCheckpoint(storage, "profile:a"), null); assert.equal(storage.data.size, 0);
  }
  assert.equal(writeRoutineCheckpoint({ setItem() { throw new Error("Quota"); } }, checkpoint), false);
});

test("partial summary survives reload; interruption pauses without counting wall time", () => {
  const config = strengthRoutine(), run = createRoutineRun(config, 0);
  tickRoutineRun(run, 1000, 1_001_000);
  assert.equal(tickRoutineRun(run, 5000, 1_005_000).paused, true);
  assert.equal(run.elapsedMs, 1000);
  pauseBlockRun(run, 6000, 1_006_000);
  const saved = checkpointRoutine("profile:a", sessionId, config, run, "summary");
  const recovered = restoreRoutineRun(saved, 100_000);
  assert.equal(saved.status, "summary"); assert.equal(recovered.snapshot.workMs, 1000);
});


test("recovery drops unknown payload fields rather than carrying notes into the A contract", () => {
  const storage = memoryStorage(), config = strengthRoutine();
  const value = checkpointRoutine("profile:a", sessionId, config, createRoutineRun(config, 0), "run");
  const untrusted = JSON.parse(JSON.stringify(value));
  untrusted.notes = { other: "private" };
  untrusted.config.circuits[0].rounds[0].selections.core.note = "not part of A";
  storage.setItem(ROUTINE_RECOVERY_KEY, JSON.stringify(untrusted));
  const restored = readRoutineCheckpoint(storage, "profile:a")!;
  assert.ok(restored);
  assert.equal(JSON.stringify(restored).includes("private"), false);
  assert.equal(JSON.stringify(restored).includes("not part of A"), false);
});


test("recovery preserves time paused before reload and excludes the time absent", () => {
  const config = strengthRoutine(), run = createRoutineRun(config, 0);
  tickRoutineRun(run, 1000, 1_001_000); pauseBlockRun(run, 1000, 1_001_000);
  const saved = checkpointRoutine("profile:a", sessionId, config, run, "run", 11000);
  assert.equal(saved.elapsedMs, 1000); assert.equal(saved.pausedMs, 10000);
  const restored = restoreRoutineRun(saved, 900000);
  resumeBlockRun(restored.run, 901000);
  const snapshot = tickRoutineRun(restored.run, 902000, 2_000_000);
  assert.equal(snapshot.elapsedMs, 2000); assert.equal(snapshot.pausedMs, 11000);
});
