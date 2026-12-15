import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { connectionString, diaryDatabase, diaryServer, diaryProfile } from "./training-diary-fixture.mjs";
import { strengthRoutine } from "../src/lib/training/routine-template.ts";
import { routineSelections } from "../src/lib/training/routine-library.ts";

test("routine v2 family persistence, private notes, immutable sessions and diary retry", { skip: !connectionString && "requires isolated PostgreSQL 18", timeout: 300000 }, async t => {
  const db = await diaryDatabase(); let server, reader;
  try {
    await db.pool.query("SELECT public.training_diary_transition()");
    server = await diaryServer(db.url, true, true, true, true, true); reader = await diaryServer(db.url, false, true, true, true, true);
    const owner = await diaryProfile(server, "Routine owner", db.pool), admin = await diaryProfile(server, "Routine admin", db.pool, owner.familyId, "administrator"), outsider = await diaryProfile(server, "Routine outsider", db.pool);
    async function call(body, person = owner, target = server, scope = `family-navigation:v1:${person.familyId}:${person.id}`) {
      const res = await fetch(`${target.origin}/api/training/timer/v2`, { method: body ? "POST" : "GET", headers: { Cookie: person.cookie, Origin: target.origin, "Content-Type": "application/json", "X-Timer-Scope": scope }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: res.status, body: await res.json() };
    }
    const config = strengthRoutine(); let note, sessionId;
    await t.test("initial load is explicit and family shared; alternatives are linked", async () => {
      assert.equal((await call()).body.routines.length, 0);
      assert.equal((await call({ action: "initialize" })).status, 200);
      const state = (await call(undefined, admin)).body; assert.equal(state.routines.length, 1);
      assert.deepEqual(state.exercises.find(e => e.id === "push-knees").exercise.alternativeIds, ["push-elevated"]);
      assert.equal((await call(undefined, outsider)).body.routines.length, 0);
      assert.equal((await call(undefined, admin, server, `family-navigation:v1:${owner.familyId}:${owner.id}`)).status, 403);
    });
    await t.test("notes survive reads and belong to the owner, invisible even to the family admin", async () => {
      const first = routineSelections(config)[0]; note = { circuitId: first.circuitId, roundId: first.roundId, blockId: first.blockId, exerciseId: first.exerciseId, text: "Carga privada ficticia" };
      assert.equal((await call({ action: "notes", routineId: config.id, version: 0, notes: [note] })).status, 200);
      assert.deepEqual((await call()).body.notes[0].notes, [note]);
      assert.deepEqual((await call(undefined, admin)).body.notes, []);
      assert.equal((await call({ action: "notes", routineId: config.id, version: 0, notes: [] })).status, 409);
      assert.equal((await call({ action: "notes", routineId: config.id, version: 1, notes: [{ ...note, exerciseId: "other" }] })).status, 400);
      assert.equal((await call({ action: "saveRoutine", version: 1, config: { ...config, notes: [note] } })).status, 400);
      const results = await Promise.all([call({ action: "notes", routineId: config.id, version: 1, notes: [note] }), call({ action: "notes", routineId: config.id, version: 1, notes: [note] })]);
      assert.deepEqual(results.map(x => x.status).sort(), [200,409]);
    });
    await t.test("family copies and drafts do not copy personal notes, and old versions conflict", async () => {
      const id = randomUUID(), body = { action: "copyRoutine", sourceId: config.id, id, version: 1 };
      assert.equal((await call(body)).status, 200); assert.equal((await call(body)).body.routines.filter(x => x.id === id).length, 1);
      assert.equal((await call()).body.notes.some(x => x.routineId === id), false);
      const draft = { ...config, name: "", circuits: [] };
      assert.equal((await call({ action: "draft", config: draft, sourceId: config.id, version: 0 })).status, 200);
      assert.equal((await call(undefined, admin)).body.draft, null);
      assert.equal((await call({ action: "draft", config: draft, sourceId: config.id, version: 0 })).status, 409);
      assert.equal((await call({ action: "saveRoutine", config: draft, version: 1 })).status, 400);
      assert.equal((await call({ action: "saveRoutine", config, version: 1 }, admin)).status, 200);
      assert.equal((await call({ action: "saveRoutine", config, version: 1 })).status, 409);
    });
    await t.test("sessions freeze only the owner's matching notes and retry one start UUID", async () => {
      sessionId = randomUUID(); const body = { action: "start", sessionId, sourceId: config.id, config };
      assert.equal((await call(body)).status, 200); assert.deepEqual((await call(body)).body.item.notes, [note]);
      assert.equal((await call({ ...body, config: { ...config, name: "Other" } })).status, 409);
      assert.equal((await call({ action: "session", sessionId }, admin)).status, 404);
      assert.equal((await call({ action: "session", sessionId }, outsider)).status, 404);
      assert.equal((await call(undefined, admin)).body.recent.length, 0);
      assert.equal((await call({ action: "notes", routineId: config.id, version: 2, notes: [] })).status, 200);
      assert.deepEqual((await call({ action: "session", sessionId })).body.item.notes, [note]);
      const peer = await call({ ...body, sessionId: randomUUID() }, admin); assert.deepEqual(peer.body.item.notes, []);
    });
    await t.test("diary registration is transactional and indefinitely idempotent even after archival", async () => {
      const body = { action: "register", sessionId, date: "2026-12-14", elapsedMs: 12345, effort: null };
      const results = await Promise.all([call(body), call(body)]); assert.ok(results.every(x => x.status === 200));
      assert.equal(results[0].body.item.entryId, results[1].body.item.entryId); assert.deepEqual(results.map(x => x.body.item.replayed).sort(), [false,true]);
      const entries = (await db.pool.query("SELECT * FROM training_entries WHERE owner_member_id=$1", [owner.id])).rows;
      assert.equal(entries.length, 1); assert.equal(entries[0].result.durationSeconds, 12); assert.equal(entries[0].result.text, "Rutina parcial."); assert.equal(entries[0].source_routine_id, null);
      await db.pool.query("UPDATE training_entries SET archived_at=now() WHERE id=$1", [entries[0].id]);
      assert.equal((await call(body)).body.item.entryId, entries[0].id); assert.equal((await call({ ...body, elapsedMs: 12346 })).status, 409);
      const next = randomUUID(); await call({ action: "start", sessionId: next, sourceId: config.id, config });
      assert.equal((await call({ ...body, sessionId: next, elapsedMs: 4800001 })).status, 400);
      assert.equal((await call({ ...body, sessionId: next, date: "2200-01-01" })).status, 400);
    });
    await t.test("logical delete preserves selections, notes and sessions; seed does not restore or overwrite", async () => {
      let state = (await call()).body, exercise = state.exercises.find(e => e.id === "bike");
      const changed = { ...exercise.exercise, description: "Instrucción editada ficticia" };
      assert.equal((await call({ action: "saveExercise", exercise: changed, version: exercise.version })).status, 200);
      assert.equal((await call({ action: "delete", kind: "exercise", id: "bike", version: 2 })).status, 200);
      const original = state.routines.find(r => r.id === config.id);
      assert.equal((await call({ action: "delete", kind: "routine", id: config.id, version: original.version })).status, 200);
      await call({ action: "initialize" }); state = (await call()).body;
      assert.ok(state.routines.find(r => r.id === config.id).deletedAt); assert.ok(state.exercises.find(e => e.id === "bike").deletedAt);
      assert.equal(state.exercises.find(e => e.id === "bike").exercise.description, changed.description);
      assert.notEqual(state.routines.find(r => r.id === config.id).config.circuits[0].rounds[0].selections["bike-a"].exercise.description, changed.description);
      assert.equal((await call({ action: "session", sessionId })).status, 200);
      assert.equal((await call({ action: "restore", kind: "exercise", id: "bike", version: 3 })).status, 200);
      assert.equal((await call({ action: "restore", kind: "routine", id: config.id, version: original.version + 1 })).status, 200);
    });
    await t.test("read only permits session consultation but no writes; foreign family mutations are rejected", async () => {
      assert.equal((await call(undefined, owner, reader)).body.writable, false);
      assert.equal((await call({ action: "session", sessionId }, owner, reader)).status, 200);
      assert.equal((await call({ action: "initialize" }, owner, reader)).body.code, "DIARY_READ_ONLY");
      assert.equal((await call({ action: "delete", kind: "routine", id: config.id, version: 1 }, outsider)).status, 409);
      assert.equal((await call({ action: "notes", routineId: config.id, version: 0, notes: [] }, outsider)).status, 404);
      const result = await db.pool.query("SELECT count(*)::int n FROM training_routine_sessions WHERE id=$1", [sessionId]); assert.equal(result.rows[0].n, 1);
    });
  } finally { await server?.close(); await reader?.close(); await db.close(); }
});
