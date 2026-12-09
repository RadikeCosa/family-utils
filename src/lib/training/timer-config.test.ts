import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { INITIAL_BLOCK_CONFIG } from "./block-timer.ts";
import { canonicalTimerConfig, completeTimerConfig, draftFromEditor, editorFromDraft, savedTimerName, summarizeBlockTimerConfig, timerDraftConfig } from "./timer-config.ts";
import { newTimerSequence, readTimerDuration, restoreTimerSequence, timerDurationFields, timerSequenceChanged, timerSequenceTotalSeconds } from "./timer-sequence.ts";
const base = () => structuredClone(INITIAL_BLOCK_CONFIG);
const hash = (value: ReturnType<typeof base>, version = 1) => createHash("sha256").update(canonicalTimerConfig(value, version)).digest("hex");
test("canonical circuit includes all execution settings and names, independent of object order and sound", () => {
  const config = base(), expected = hash(config);
  assert.equal(expected, hash({ ...config, blocks: config.blocks.map(block => ({ durationSeconds: block.durationSeconds, kind: block.kind, name: `  ${block.name}  ` })) }));
  assert.equal(expected, hash({ ...config, ...{ sound: false } }));
  assert.notEqual(expected, hash(config, 2));
  for (const changed of [{ ...config, rounds: 1 }, { ...config, changeSeconds: 0 }, { ...config, omitFinalRest: false }, { ...config, blocks: config.blocks.toReversed() }, { ...config, blocks: [{ ...config.blocks[0], name: "Otra bici" }, ...config.blocks.slice(1)] }]) assert.notEqual(expected, hash(changed));
  assert.equal(hash(config), expected);
});
test("draft accepts incomplete and over-four-hour circuits; permanent configuration rejects them", () => {
  const long = { ...base(), rounds: 100 };
  assert.equal(timerDraftConfig(long).rounds, 100);
  assert.throws(() => completeTimerConfig(long), /cuatro horas/);
  const incomplete = { blocks: [{ name: "", kind: "work", durationSeconds: null }], rounds: null, changeSeconds: null, omitFinalRest: false };
  assert.deepEqual(timerDraftConfig(incomplete), incomplete);
  assert.throws(() => completeTimerConfig(incomplete), /Completá/);
  assert.deepEqual(draftFromEditor(editorFromDraft(incomplete as Parameters<typeof editorFromDraft>[0])), incomplete);
  for (const config of [{ ...base(), rounds: 101 }, { ...base(), changeSeconds: 61 }, { ...base(), blocks: Array(51).fill(base().blocks[0]) }]) assert.throws(() => timerDraftConfig(config));
});
test("names normalize spaces, allow Unicode and repeated names; summaries are deterministic Spanish", () => {
  assert.equal(savedTimerName("  Mi\t circuito \n diario "), "Mi circuito diario");
  assert.throws(() => savedTimerName(" "));
  assert.throws(() => savedTimerName("a".repeat(121)));
  assert.equal(summarizeBlockTimerConfig(base()), "7 pasos · 6 repeticiones · 67:30");
  assert.equal(summarizeBlockTimerConfig({ blocks: [], rounds: null, changeSeconds: null, omitFinalRest: false }), "0 pasos · repeticiones pendientes · duración pendiente");
  assert.equal(summarizeBlockTimerConfig({ blocks: [{ name: "X", kind: "work", durationSeconds: 60 }], rounds: 1, changeSeconds: 0, omitFinalRest: false }), "1 paso · 1 repetición · 1:00");
});

test("unified sequence starts at one minute without mutating the legacy circuit or other instances", () => {
  const sequence = newTimerSequence();
  assert.deepEqual(sequence, { blocks: [{ name: "Ejercicio", kind: "work", durationSeconds: 60 }], rounds: 1, changeSeconds: 0, omitFinalRest: false });
  assert.deepEqual(completeTimerConfig(sequence), sequence);
  sequence.blocks[0].name = "Editado";
  assert.equal(newTimerSequence().blocks[0].name, "Ejercicio");
  assert.equal(INITIAL_BLOCK_CONFIG.blocks[0].name, "Bici");
});

test("duration fields round-trip every supported second, including 60:00", () => {
  for (let seconds = 1; seconds <= 3600; seconds++) {
    assert.deepEqual(readTimerDuration(timerDurationFields(seconds)), { durationSeconds: seconds, error: null });
  }
  assert.deepEqual(timerDurationFields(3600), { minutes: "60", seconds: "00" });
  assert.deepEqual(timerDurationFields(null), { minutes: "", seconds: "" });
  assert.deepEqual(readTimerDuration({ minutes: "0", seconds: "1" }), { durationSeconds: 1, error: null });
});

test("invalid duration stays nullable without rounding, clamping or silently interpreting empty fields", () => {
  for (const fields of [
    { minutes: "60", seconds: "01" }, { minutes: "61", seconds: "00" },
    { minutes: "00", seconds: "60" }, { minutes: "00", seconds: "00" },
    { minutes: "", seconds: "30" }, { minutes: "01", seconds: "" },
    { minutes: "-1", seconds: "30" }, { minutes: "1.5", seconds: "00" },
    { minutes: "1e1", seconds: "00" }, { minutes: "01", seconds: "0.5" },
    { minutes: "Infinity", seconds: "00" }, { minutes: "9".repeat(400), seconds: "00" },
  ]) {
    const result = readTimerDuration(fields);
    assert.equal(result.durationSeconds, null);
    assert.ok(result.error);
    const draft = { ...newTimerSequence(), blocks: [{ name: "Ejercicio", kind: "work" as const, durationSeconds: result.durationSeconds }] };
    assert.deepEqual(timerDraftConfig(draft), draft);
    assert.equal(timerSequenceTotalSeconds(draft), null);
    assert.throws(() => completeTimerConfig(draft));
  }
  assert.match(readTimerDuration({ minutes: "60", seconds: "01" }).error!, /60:00.*segundos deben ser 0/);
});

test("legacy draft, saved and recent configurations round-trip without losing execution settings", () => {
  const configurations = [base(), newTimerSequence(), {
    blocks: [
      { name: "Descanso inicial", kind: "rest", durationSeconds: 5 },
      { name: "Ejercicio", kind: "work", durationSeconds: 40 },
      { name: "Descanso", kind: "rest", durationSeconds: 20 },
      { name: "Descanso", kind: "rest", durationSeconds: 10 },
    ], rounds: 8, changeSeconds: 3, omitFinalRest: true,
  }];
  for (const raw of configurations) {
    const wire = timerDraftConfig(raw);
    assert.deepEqual(draftFromEditor(editorFromDraft(wire)), wire);
    assert.deepEqual(completeTimerConfig(wire), raw);
  }
  const legacy = { config: timerDraftConfig(base()), sourceSaved: { id: "00000000-0000-4000-8000-000000000001", version: 7 }, version: 12 };
  const restored = restoreTimerSequence(legacy);
  assert.deepEqual(restored, legacy);
  restored.config.blocks[0].name = "Cambio local";
  restored.sourceSaved!.version++;
  assert.equal(legacy.config.blocks[0].name, "Bici");
  assert.equal(legacy.sourceSaved.version, 7);
  assert.deepEqual(restoreTimerSequence(null), { config: draftFromEditor(newTimerSequence()), sourceSaved: null, version: 0 });
  const incomplete = { config: { blocks: [], rounds: null, changeSeconds: null, omitFinalRest: true }, sourceSaved: null, version: 3 };
  assert.deepEqual(restoreTimerSequence(incomplete), incomplete);
});

test("dirty comparison covers all execution settings, normalizes names and ignores presentation metadata", () => {
  const baseline = timerDraftConfig(base());
  assert.equal(timerSequenceChanged({ ...baseline, blocks: baseline.blocks.map(block => ({ ...block, name: `  ${block.name}  ` })) }, baseline), false);
  assert.equal(timerSequenceChanged({ ...baseline, ...{ sound: false, expandedRow: 2 } }, baseline), false);
  for (const changed of [
    { ...baseline, rounds: 1 }, { ...baseline, changeSeconds: 0 }, { ...baseline, omitFinalRest: false },
    { ...baseline, blocks: baseline.blocks.toReversed() },
    { ...baseline, blocks: [{ ...baseline.blocks[0], kind: "rest" as const }, ...baseline.blocks.slice(1)] },
    { ...baseline, blocks: [{ ...baseline.blocks[0], name: "Otra bici" }, ...baseline.blocks.slice(1)] },
    { ...baseline, blocks: [{ ...baseline.blocks[0], durationSeconds: null }, ...baseline.blocks.slice(1)] },
  ]) assert.equal(timerSequenceChanged(changed, baseline), true);
  const incomplete = { blocks: [], rounds: null, changeSeconds: null, omitFinalRest: false };
  assert.equal(timerSequenceChanged(incomplete, structuredClone(incomplete)), false);
  // A hidden omission preference remains part of the comparison, even when
  // the last row is work and the engine correctly ignores it for execution.
  assert.equal(timerSequenceChanged({ ...newTimerSequence(), omitFinalRest: true }, newTimerSequence()), true);
});

test("total preview refuses invalid drafts and accepts exact execution limits", () => {
  assert.equal(timerSequenceTotalSeconds({ blocks: [], rounds: null, changeSeconds: null, omitFinalRest: false }), null);
  assert.equal(timerSequenceTotalSeconds({ ...newTimerSequence(), blocks: [{ name: "Descanso", kind: "rest", durationSeconds: 60 }] }), null);
  assert.equal(timerSequenceTotalSeconds({ ...newTimerSequence(), rounds: 101 }), null);
  assert.equal(timerSequenceTotalSeconds({ ...newTimerSequence(), changeSeconds: 61 }), null);
  assert.equal(timerSequenceTotalSeconds({ ...newTimerSequence(), blocks: Array.from({ length: 51 }, () => ({ name: "Ejercicio", kind: "work" as const, durationSeconds: 1 })) }), null);
  const max = { ...newTimerSequence(), blocks: [{ name: "Ejercicio", kind: "work" as const, durationSeconds: 3600 }], rounds: 4 };
  assert.equal(timerSequenceTotalSeconds(max), 14400);
  assert.equal(timerSequenceTotalSeconds({ ...max, changeSeconds: 1 }), null);
  assert.equal(timerSequenceTotalSeconds({ ...max, rounds: 5 }), null);
  assert.equal(timerSequenceTotalSeconds({ ...max, blocks: [{ ...max.blocks[0], durationSeconds: 3601 }] }), null);
});

test("invalid numeric editor values persist as pending rather than rejected drafts", () => {
  for (const config of [{ ...base(), rounds: 1.5 }, { ...base(), rounds: 101 }, { ...base(), changeSeconds: NaN }, { ...base(), changeSeconds: 61 }, { ...base(), blocks: [{ name: "Ejercicio", kind: "work" as const, durationSeconds: 3601 }] }]) {
    const draft = draftFromEditor(config);
    assert.deepEqual(timerDraftConfig(draft), draft);
    assert.equal(timerSequenceTotalSeconds(draft), null);
    assert.throws(() => completeTimerConfig(draft));
  }
});
