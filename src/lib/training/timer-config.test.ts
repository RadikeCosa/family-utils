import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { INITIAL_BLOCK_CONFIG } from "./block-timer.ts";
import { canonicalTimerConfig, completeTimerConfig, draftFromEditor, editorFromDraft, savedTimerName, summarizeBlockTimerConfig, timerDraftConfig } from "./timer-config.ts";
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
  assert.equal(summarizeBlockTimerConfig(base()), "7 bloques · 6 vueltas · 67:30");
  assert.equal(summarizeBlockTimerConfig({ blocks: [], rounds: null, changeSeconds: null, omitFinalRest: false }), "0 bloques · vueltas pendientes · duración pendiente");
  assert.equal(summarizeBlockTimerConfig({ blocks: [{ name: "X", kind: "work", durationSeconds: 60 }], rounds: 1, changeSeconds: 0, omitFinalRest: false }), "1 bloque · 1 vuelta · 1:00");
});
