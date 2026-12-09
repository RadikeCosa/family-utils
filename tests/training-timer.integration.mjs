import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import test from "node:test";
import { connectionString, diaryDatabase, diaryServer, diaryProfile, diaryCall } from "./training-diary-fixture.mjs";
import { INITIAL_BLOCK_CONFIG } from "../src/lib/training/block-timer.ts";
import { canonicalTimerConfig } from "../src/lib/training/timer-config.ts";
const config = structuredClone(INITIAL_BLOCK_CONFIG);
test("personal timer persistence, races, receipts, read-only and rollback compatibility", { skip: !connectionString && "requires local isolated PostgreSQL 18", timeout: 300000 }, async t => {
  const db = await diaryDatabase(); let server, reader;
  try {
    assert.ok(Number((await db.pool.query("SHOW server_version_num")).rows[0].server_version_num) >= 180000);
    await db.pool.query("SELECT public.training_diary_transition()");
    server = await diaryServer(db.url, true, true, true, true); reader = await diaryServer(db.url, false, true, true, true);
    const owner = await diaryProfile(server, "Timer owner", db.pool), peer = await diaryProfile(server, "Timer peer", db.pool, owner.familyId), outsider = await diaryProfile(server, "Timer outsider", db.pool);
    const call = (body, person = owner, target = server) => diaryCall(target, person, "timer", body ? "POST" : "GET", body);
    let saved;
    await t.test("first draft insert is conditional; long and incomplete drafts persist independently of execution", async () => {
      const body = { action: "draft", version: 0, config: { ...config, rounds: 100 }, sourceSaved: null };
      const results = await Promise.all([call(body), call(body)]); assert.deepEqual(results.map(value => value.status).sort(), [200,409]);
      assert.equal(results.find(value => value.status === 409).body.code, "VERSION_CONFLICT");
      assert.equal((await call()).body.draft.config.rounds, 100);
      for (const action of [{ action: "create", name: "Long", config: body.config }, { action: "use", operationId: randomUUID(), config: body.config }]) assert.equal((await call(action)).body.code, "INVALID");
      const incomplete = { blocks: [], rounds: null, changeSeconds: null, omitFinalRest: false };
      assert.equal((await call({ ...body, config: incomplete, version: 1 })).status, 200);
      assert.equal((await call({ ...body, version: 1 })).body.code, "VERSION_CONFLICT");
      assert.equal((await call({ action: "create", name: "x".repeat(65536), config })).body.code, "TOO_LARGE");
    });
    await t.test("saved copies normalize names, allow duplicate names and protect every mutation by version", async () => {
      const first = await call({ action: "create", name: "  Mi   circuito ", config }); assert.equal(first.status, 200); saved = first.body.item;
      assert.equal(saved.name, "Mi circuito"); assert.equal((await call({ action: "create", name: saved.name, config })).status, 200);
      const rename = await call({ action: "rename", id: saved.id, version: 1, name: "Otro" }); assert.equal(rename.body.item.version, 2);
      for (const action of ["rename", "update", "delete"]) {
        const body = { action, id: saved.id, version: 1, ...(action === "rename" ? { name: "Viejo" } : action === "update" ? { config } : {}) };
        assert.equal((await call(body)).body.code, "VERSION_CONFLICT");
      }
      const updated = await call({ action: "update", id: saved.id, version: 2, config }); assert.equal(updated.body.item.version, 3); saved = updated.body.item;
      assert.equal((await call()).body.saved[0].id, saved.id);
    });
    let firstUse;
    await t.test("concurrent duplicate circuits upsert once; receipts survive lost response and intervening use", async () => {
      firstUse = { action: "use", operationId: randomUUID(), config };
      const results = await Promise.all([call(firstUse), call(firstUse)]); assert.ok(results.every(value => value.status === 200));
      let state = (await call()).body; assert.equal(state.recent.length, 1); const initialDate = state.recent[0].usedAt;
      const next = await call({ ...firstUse, operationId: randomUUID() }); const laterDate = next.body.recent[0].usedAt; assert.ok(laterDate >= initialDate);
      const retry = await call(firstUse); assert.equal(retry.body.replayed, true); assert.equal(retry.body.recent[0].usedAt, laterDate);
      assert.equal((await call({ ...firstUse, config: { ...config, rounds: 2 } })).body.code, "OPERATION_CONFLICT");
      const concurrent = await Promise.all(Array.from({ length: 5 }, () => call({ ...firstUse, operationId: randomUUID() })));
      assert.ok(concurrent.every(value => value.body.recent.length === 1));
      const before = (await call()).body.recent[0].fingerprint;
      await call({ action: "preferences", sound: false }); await call({ ...firstUse, operationId: randomUUID() });
      assert.equal((await call()).body.recent[0].fingerprint, before);
    });
    await t.test("receipts prune after seven days without renewing retries inside the window", async () => {
      const old = randomUUID();
      await db.pool.query("INSERT INTO training_timer_operations(owner_member_id,family_id,operation_id,fingerprint,accepted_at) VALUES($1,$2,$3,$4,clock_timestamp()-interval '8 days')", [owner.id, owner.familyId, old, "a".repeat(64)]);
      await db.pool.query("UPDATE training_timer_operations SET accepted_at=clock_timestamp()-interval '6 days' WHERE owner_member_id=$1 AND operation_id=$2", [owner.id, firstUse.operationId]);
      const date = (await db.pool.query("SELECT accepted_at FROM training_timer_operations WHERE operation_id=$1", [firstUse.operationId])).rows[0].accepted_at.toISOString();
      assert.equal((await call(firstUse)).body.replayed, true);
      const receipts = (await db.pool.query("SELECT operation_id,accepted_at FROM training_timer_operations WHERE owner_member_id=$1", [owner.id])).rows;
      assert.ok(!receipts.some(value => value.operation_id === old)); assert.equal(receipts.find(value => value.operation_id === firstUse.operationId).accepted_at.toISOString(), date);
      await db.pool.query("UPDATE training_timer_operations SET accepted_at=clock_timestamp()-interval '8 days' WHERE operation_id=$1", [firstUse.operationId]);
      assert.equal((await call(firstUse)).body.replayed, false);
    });
    await t.test("pruned recents stay pruned on replay; schema versions coexist and share capacity", async () => {
      const fresh = { action: "use", operationId: randomUUID(), config };
      await call(fresh);
      for (let rounds = 1; rounds <= 11; rounds++) await call({ ...fresh, operationId: randomUUID(), config: { ...config, rounds } });
      assert.equal((await call()).body.recent.length, 10);
      assert.equal((await call(fresh)).body.recent.some(item => item.config.rounds === 6), true); // Another distinct later use of the same circuit survives.
      await db.pool.query("DELETE FROM training_timer_recent WHERE owner_member_id=$1", [owner.id]);
      assert.equal((await call(fresh)).body.recent.length, 0);
      const fingerprint = createHash("sha256").update(canonicalTimerConfig(config, 2)).digest("hex");
      await db.pool.query("INSERT INTO training_timer_recent(owner_member_id,family_id,config,schema_version,fingerprint) VALUES($1,$2,$3,2,$4)", [owner.id, owner.familyId, config, fingerprint]);
      await call({ ...fresh, operationId: randomUUID() }); assert.deepEqual((await call()).body.recent.map(item => item.schemaVersion).sort(), [1,2]);
    });
    await t.test("deleting origin preserves drafts and recent snapshots", async () => {
      const before = (await call()).body;
      await call({ action: "draft", version: before.draft.version, config, sourceSaved: { id: saved.id, version: saved.version } });
      assert.equal((await call({ action: "delete", id: saved.id, version: saved.version })).status, 200);
      const after = (await call()).body; assert.deepEqual(after.recent, before.recent); assert.equal(after.draft.sourceSaved.id, saved.id);
      assert.equal((await call({ action: "update", id: saved.id, version: saved.version, config })).body.code, "SAVED_TIMER_NOT_FOUND");
      assert.equal((await call({ action: "delete", id: saved.id, version: saved.version })).status, 404);
    });
    await t.test("capacity race allows only the hundredth creation, and updates remain permitted", async () => {
      await db.pool.query("INSERT INTO training_timer_saved(owner_member_id,family_id,name,config) SELECT $1,$2,'Synthetic '||g,$3 FROM generate_series(1,98) g", [owner.id, owner.familyId, config]);
      const created = await Promise.all([call({ action: "create", name: "A", config }), call({ action: "create", name: "B", config })]);
      assert.deepEqual(created.map(value => value.status).sort(), [200,409]); assert.equal(created.find(value => value.status === 409).body.code, "SAVED_TIMER_LIMIT_REACHED");
      const item = created.find(value => value.status === 200).body.item;
      assert.equal((await call({ action: "update", id: item.id, version: item.version, config })).status, 200);
    });
    await t.test("read-only reads only authenticated owner, never writes or accepts a foreign scope", async () => {
      const before = (await call()).body;
      const read = await call(undefined, owner, reader); assert.equal(read.body.writable, false); assert.deepEqual(read.body.saved, before.saved);
      for (const person of [peer, outsider]) { const read = (await call(undefined, person, reader)).body; assert.equal(read.saved.length, 0); assert.equal(read.recent.length, 0); assert.equal(read.draft, null); }
      for (const action of [{ action: "preferences", mode: "blocks" }, { action: "use", operationId: randomUUID(), config }, { action: "create", name: "No", config }, { action: "draft", version: before.draft.version, config, sourceSaved: null }]) assert.equal((await call(action, owner, reader)).body.code, "DIARY_READ_ONLY");
      const res = await fetch(`${server.origin}/api/training/timer`, { headers: { Cookie: peer.cookie, "X-Timer-Scope": before.scope } }); assert.equal(res.status, 403);
      assert.equal((await diaryCall(server, owner, `timer?owner=${peer.id}`)).body.code, "INVALID");
      assert.deepEqual((await call()).body.draft, before.draft);
    });
  } finally { await server?.close(); await reader?.close(); await db.close(); }
});
