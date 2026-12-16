import assert from "node:assert/strict";
import test from "node:test";
import { strengthRoutine, ROUTINE_EXERCISES } from "./routine-template.ts";
import { addRoutineCircuit, duplicateRoutineCircuit, removeRoutineCircuit, moveRoutineCircuit, addRoutineBlock, chooseRoutineExercise, editRoutinePart, moveRoutineBlock, newRoutine, removeRoutineBlock, routineRounds, routineTotalSeconds } from "./routine-editor.ts";
import { RoutineEditorDraft, type RoutineEditorOrigin } from "./routine-editor-client.ts";
import { libraryConfig, type RoutineLibraryState } from "./routine-library.ts";
import { applyRoutineStages, validateRoutine } from "./routine-timer.ts";

test("editor keeps identities, once-only parts and original contents; round copies get new IDs without notes", () => {
  const original = strengthRoutine(), before = structuredClone(original);
  const moved = moveRoutineBlock(original, "strength", "core", -1);
  assert.equal(moved.circuits[0].blocks[0].id, "core"); assert.deepEqual(moved.circuits[0].rounds, original.circuits[0].rounds);
  const expanded = routineRounds(moved, "strength", 7, () => "new-round"); assert.equal(expanded.circuits[0].rounds[6].id, "new-round");
  assert.deepEqual(expanded.circuits[0].rounds[6].selections, moved.circuits[0].rounds[5].selections);
  expanded.circuits[0].rounds[6].selections.core.stages.push({ durationSeconds: 1, instruction: "Local" });
  assert.equal(moved.circuits[0].rounds[5].selections.core.stages.length, 0);
  assert.throws(() => routineRounds(original, "warmup", 2));
  assert.deepEqual(original, before); assert.equal(routineTotalSeconds(original), 4800);
  assert.equal(removeRoutineBlock(original, "strength", "core").circuits[0].rounds.some(r => r.selections.core), false);
});
test("replacement uses only direct alternatives of the selected round and never inherits old side stages or changes time", () => {
  const original = strengthRoutine(), bilateral = { id: "bilateral", name: "Bilateral", description: "Ambos brazos", stages: [], alternativeIds: [] };
  original.circuits[0].rounds[2].selections.upper.exercise.alternativeIds.push(bilateral.id);
  const changed = chooseRoutineExercise(original, "strength", "strength-round-3", "upper", bilateral);
  assert.deepEqual(changed.circuits[0].rounds[2].selections.upper.stages, []); assert.equal(changed.circuits[0].blocks.find(b => b.id === "upper")?.durationSeconds, 90);
  assert.equal(changed.circuits[0].rounds[5].selections.upper.exercise.id, "press-kneeling");
  assert.throws(() => chooseRoutineExercise(original, "strength", "strength-round-6", "upper", bilateral));
  const push = chooseRoutineExercise(original, "strength", "strength-round-1", "upper", ROUTINE_EXERCISES.find(e => e.id === "push-elevated")!);
  assert.equal(push.circuits[0].rounds[0].selections.upper.exercise.id, "push-elevated");
});
test("incomplete stage drafts persist but a valid routine requires every block/round split; multiple circuits retain independent identities and contents", () => {
  let config = strengthRoutine(); config = editRoutinePart(config, "strength", part => { Object.assign(part, applyRoutineStages(part, "bike", [{ durationSeconds: 0, instruction: "" }])); });
  assert.doesNotThrow(() => libraryConfig(config, false)); assert.throws(() => libraryConfig(config));
  assert.ok(validateRoutine(config).some(e => e.circuit === "Circuito de fuerza" && e.round === 6 && e.block === "Bici" && e.exercise === "Bici"));
  assert.deepEqual(ROUTINE_EXERCISES.find(e => e.id === "bike")!.stages.map(s => s.durationSeconds), [45,45,30]);
  const multi = strengthRoutine(); multi.circuits.push({ ...structuredClone(multi.circuits[0]), id: "second" });
  const duplicate = duplicateRoutineCircuit(strengthRoutine(), "strength");
  const [first, second] = duplicate.circuits;
  assert.notEqual(first.id, second.id);
  assert.notEqual(first.blocks[0].id, second.blocks[0].id);
  assert.notEqual(first.rounds[0].id, second.rounds[0].id);
  assert.deepEqual(second.rounds[0].selections[second.blocks[0].id], first.rounds[0].selections[first.blocks[0].id]);
  const reordered = moveRoutineCircuit(duplicate, second.id, -1);
  assert.equal(reordered.circuits[0].id, second.id);
  const expandedSecond = routineRounds(reordered, second.id, 2);
  assert.equal(expandedSecond.circuits[0].rounds.length, 2);
  assert.equal(expandedSecond.circuits[1].rounds.length, 6);
  assert.equal(removeRoutineCircuit(expandedSecond, second.id).circuits.length, 1);
  assert.throws(() => removeRoutineCircuit(strengthRoutine(), "strength"));
  assert.equal(addRoutineCircuit(multi).circuits.length, 3);
  assert.doesNotThrow(() => removeRoutineBlock(multi, "strength", "core"));
  const blank = newRoutine("new"); const added = addRoutineBlock(blank, blank.circuits[0].id, "work"); assert.equal(added.circuits[0].blocks.length, 1); assert.ok(validateRoutine(added).length);
});
function origin(): RoutineEditorOrigin { return { config: strengthRoutine(), sourceId: "strength-80-v1", sourceVersion: 1, draftVersion: 0, resumed: false }; }
function state(): RoutineLibraryState { return { scope: "owner", writable: true, routines: [], exercises: [], notes: [], draft: null, recent: [] }; }
test("draft serializes successive changes and confirms a lost response from a reordered JSONB payload", async () => {
  const remote = state(); let lost = true, requests = 0;
  const client = new RoutineEditorDraft(origin(), async body => {
    if (body) { requests++; remote.draft = { config: libraryConfig(body.config, false), sourceId: body.sourceId as string, sourceVersion: body.sourceVersion as number, version: Number(body.version) + 1 }; if (lost) { lost = false; throw new Error("lost"); } }
    // PostgreSQL JSONB need not retain property insertion order.
    return structuredClone({ ...remote, draft: remote.draft ? { ...remote.draft, config: Object.fromEntries(Object.entries(remote.draft.config).reverse()) as never } : null });
  });
  assert.equal(await client.flush(), true); assert.equal(requests, 1); assert.equal(client.getSnapshot().draftVersion, 1);
  client.change({ ...client.getSnapshot().config, name: "Changed" }); assert.equal(await client.flush(), true);
  assert.equal(remote.draft?.config.name, "Changed"); assert.equal(client.getSnapshot().dirty, false); client.dispose();
});
test("draft conflicts preserve the local copy and original base version until an explicit choice", async () => {
  const remote = state(); remote.draft = { config: { ...strengthRoutine(), name: "Remote" }, sourceId: "strength-80-v1", sourceVersion: 3, version: 4 };
  const client = new RoutineEditorDraft(origin(), async body => { if (body) throw new Error("conflict"); return remote; });
  assert.equal(await client.flush(), false); assert.equal(client.getSnapshot().config.name, strengthRoutine().name); assert.equal(client.getSnapshot().sourceVersion, 1);
  client.resolveConflict(false); assert.equal(client.getSnapshot().sourceVersion, 3); assert.equal(client.getSnapshot().config.name, "Remote"); client.dispose();
});

test("edits made while a draft request is pending are serialized against its acknowledged version", async () => {
  const remote = state(), names: string[] = []; let unblock!: () => void, started!: () => void;
  const firstStarted = new Promise<void>(resolve => { started = resolve; });
  const firstResponse = new Promise<void>(resolve => { unblock = resolve; });
  const client = new RoutineEditorDraft(origin(), async body => {
    assert.ok(body); assert.equal(body.version, names.length); names.push((body.config as { name: string }).name);
    if (names.length === 1) { started(); await firstResponse; }
    remote.draft = { config: libraryConfig(body.config, false), sourceId: body.sourceId as string, sourceVersion: body.sourceVersion as number, version: names.length };
    return structuredClone(remote);
  });
  const pending = client.flush(); await firstStarted;
  client.change({ ...client.getSnapshot().config, name: "Latest while pending" }); unblock();
  assert.equal(await pending, true); assert.deepEqual(names, [strengthRoutine().name, "Latest while pending"]);
  assert.equal(client.getSnapshot().draftVersion, 2); assert.equal(client.getSnapshot().dirty, false); client.dispose();
});
