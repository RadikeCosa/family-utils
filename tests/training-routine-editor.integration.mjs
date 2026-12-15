import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { connectionString, diaryDatabase, diaryServer, diaryProfile } from "./training-diary-fixture.mjs";
import { strengthRoutine } from "../src/lib/training/routine-template.ts";

test("single circuit editor keeps private base versions, incomplete stages and atomic family saves", { skip: !connectionString && "requires isolated PostgreSQL 18", timeout: 300000 }, async t => {
  const db = await diaryDatabase(); let server;
  try {
    server = await diaryServer(db.url, true, true, true, true, true, true);
    const owner = await diaryProfile(server, "Editor owner", db.pool), peer = await diaryProfile(server, "Editor peer", db.pool, owner.familyId);
    async function call(body, person = owner) {
      const res = await fetch(`${server.origin}/api/training/timer/v2`, { method: body ? "POST" : "GET", headers: { Cookie: person.cookie, Origin: server.origin, "Content-Type": "application/json", "X-Timer-Scope": `family-navigation:v1:${person.familyId}:${person.id}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: res.status, body: await res.json() };
    }
    await call({ action: "initialize" }); const config = strengthRoutine();
    await t.test("incomplete stage instructions and times survive only in a private draft", async () => {
      const incomplete = structuredClone(config); incomplete.circuits[0].rounds[2].selections.upper.stages = [{ durationSeconds: 0, instruction: "" }];
      const result = await call({ action: "draft", config: incomplete, sourceId: config.id, sourceVersion: 1, version: 0 });
      assert.equal(result.status, 200); assert.equal(result.body.draft.sourceVersion, 1);
      assert.equal((await call(undefined, peer)).body.draft, null);
      assert.equal((await call({ action: "saveRoutine", config: incomplete, version: 1, draftVersion: 1 })).status, 400);
      assert.equal((await call({ action: "start", config: incomplete, sourceId: config.id, sessionId: randomUUID() })).status, 400);
    });
    await t.test("a resumed draft retains its original version and cannot overwrite a peer's newer routine", async () => {
      assert.equal((await call({ action: "saveRoutine", config: { ...config, name: "Peer changed" }, version: 1 }, peer)).status, 200);
      assert.equal((await call()).body.draft.sourceVersion, 1);
      const draft = { ...config, name: "My edits" };
      assert.equal((await call({ action: "draft", config: draft, sourceId: config.id, sourceVersion: 1, version: 1 })).status, 200);
      assert.equal((await call({ action: "saveRoutine", config: draft, version: 1, draftVersion: 2 })).status, 409);
      assert.equal((await call()).body.draft.config.name, "My edits");
      assert.equal((await call()).body.routines.find(r => r.id === config.id).config.name, "Peer changed");
    });
    await t.test("save as new uses a stable identity, clears only the confirmed private draft and excludes notes", async () => {
      const id = randomUUID(), copy = { ...config, id, name: "My copy" };
      assert.equal((await call({ action: "draft", config: copy, sourceId: null, sourceVersion: null, version: 2 })).status, 200);
      const result = await call({ action: "saveRoutine", config: copy, version: 0, draftVersion: 3 });
      assert.equal(result.status, 200); assert.equal(result.body.draft, null); assert.equal(result.body.notes.some(n => n.routineId === id), false);
      assert.equal((await call({ action: "saveRoutine", config: copy, version: 0 })).status, 200);
      assert.equal((await call()).body.routines.filter(r => r.id === id).length, 1);
    });
    await t.test("stale draft deletion cannot erase a newer draft or partially save a routine", async () => {
      const fresh = await call({ action: "draft", config, sourceId: config.id, sourceVersion: 2, version: 0 });
      const previousVersion = fresh.body.draft.version;
      assert.ok(previousVersion > 3);
      await call({ action: "draft", config: { ...config, name: "New draft" }, sourceId: config.id, sourceVersion: 2, version: previousVersion });
      assert.equal((await call({ action: "clearDraft", version: previousVersion })).status, 409);
      assert.equal((await call({ action: "saveRoutine", config: { ...config, name: "Should not save" }, version: 2, draftVersion: previousVersion })).status, 409);
      assert.equal((await call()).body.routines.find(r => r.id === config.id).version, 2);
      assert.equal((await call()).body.draft.config.name, "New draft");
    });
    await t.test("discard and recreate keep monotonically increasing versions so stale devices cannot overwrite a new draft", async () => {
      const before = (await call()).body.draft.version;
      assert.equal((await call({ action: "clearDraft", version: before })).body.draft, null);
      const recreated = await call({ action: "draft", config: { ...config, name: "Recreated" }, sourceId: config.id, sourceVersion: 2, version: 0 });
      assert.ok(recreated.body.draft.version > before);
      assert.equal((await call({ action: "draft", config, sourceId: config.id, sourceVersion: 2, version: before })).status, 409);
      assert.equal((await call()).body.draft.config.name, "Recreated");
    });
    await t.test("legacy B drafts remain readable with unknown base version and no private identity input is accepted", async () => {
      assert.equal((await call({ action: "draft", config, sourceId: config.id, version: 0 }, peer)).status, 200);
      assert.equal((await call(undefined, peer)).body.draft.sourceVersion, null);
      assert.equal((await call({ action: "draft", config, sourceId: null, sourceVersion: 1, version: 2 })).status, 400);
      assert.equal((await call({ action: "clearDraft", version: 2, ownerMemberId: peer.id })).status, 400);
    });
  } finally { await server?.close(); await db.close(); }
});

test("editor metadata migration preserves existing B drafts, family configuration, versions and private notes", { skip: !connectionString && "requires isolated PostgreSQL 18", timeout: 300000 }, async () => {
  const config = strengthRoutine(); let member, family;
  const db = await diaryDatabase({ beforeRoutineEditor: async pool => {
    family = (await pool.query("INSERT INTO families(name) VALUES('Synthetic migration family') RETURNING id")).rows[0].id;
    member = (await pool.query("INSERT INTO members(family_id,name) VALUES($1,'Synthetic migration member') RETURNING id", [family])).rows[0].id;
    await pool.query("INSERT INTO training_routine_library(id,family_id,config,creation_hash) VALUES($1,$2,$3,$4)", [config.id, family, config, "a".repeat(64)]);
    await pool.query("INSERT INTO training_routine_drafts(owner_member_id,family_id,config,source_id,version) VALUES($1,$2,$3,$4,4)", [member, family, config, config.id]);
    await pool.query("INSERT INTO training_routine_notes(owner_member_id,family_id,routine_id,notes) VALUES($1,$2,$3,'[]')", [member, family, config.id]);
  } });
  try {
    const draft = (await db.pool.query("SELECT config,version,source_id,source_version FROM training_routine_drafts WHERE owner_member_id=$1", [member])).rows[0];
    assert.deepEqual(draft, { config, version: 4, source_id: config.id, source_version: null });
    assert.deepEqual((await db.pool.query("SELECT config FROM training_routine_library WHERE family_id=$1", [family])).rows[0].config, config);
    assert.deepEqual((await db.pool.query("SELECT notes FROM training_routine_notes WHERE owner_member_id=$1", [member])).rows[0].notes, []);
    await assert.rejects(db.pool.query("UPDATE training_routine_drafts SET source_version=0 WHERE owner_member_id=$1", [member]), error => error.code === "23514");
  } finally { await db.close(); }
});
