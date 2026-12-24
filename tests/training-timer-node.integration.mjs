import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { connectionString, diaryDatabase, diaryServer, diaryProfile } from "./training-diary-fixture.mjs";
import { compileTimeline, createTimer, simpleSequence, startTimer, pauseTimer } from "../src/lib/training/simple-timer.ts";
import { applyAdjustment } from "../src/lib/training/timer-adjustments.ts";

test("TimerNode family versions and private recoverable checkpoints", { skip: !connectionString && "requires local PostgreSQL 18", timeout: 300000 }, async t => {
  assert.ok(!connectionString || new URL(connectionString).hostname === "127.0.0.1" || new URL(connectionString).hostname === "localhost");
  process.env.TRAINING_TIMER_NODE_STORAGE_ENABLED = "true";
  const db = await diaryDatabase(); let server, reader;
  try {
    assert.ok(Number((await db.pool.query("SHOW server_version_num")).rows[0].server_version_num) >= 180000);
    server = await diaryServer(db.url, true, true, true, true);
    reader = await diaryServer(db.url, false, true, true, true);
    const owner = await diaryProfile(server, "Perfil A", db.pool);
    const peer = await diaryProfile(server, "Perfil B", db.pool, owner.familyId);
    const outsider = await diaryProfile(server, "Perfil C", db.pool);
    async function call(kind, person = owner, payload, query = "", target = server, scope) {
      const res = await fetch(target.origin + "/api/training/timer/node/" + kind + query, {
        method: payload ? "POST" : "GET", headers: { Cookie: person.cookie, Origin: target.origin,
          "Content-Type": "application/json", "X-Timer-Scope": scope ?? `family-navigation:v1:${person.familyId}:${person.id}` },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
      });
      return { status: res.status, body: await res.json() };
    }
    const nodes = simpleSequence({ workSeconds: 30, restSeconds: 10, preparationSeconds: 0, rounds: 3 });
    const id = randomUUID(), create = { action: "create", id, operationId: randomUUID(), name: "Rutina sintética",
      nodes: [{ type: "group", id: "routine", role: "routine", name: "Rutina", repeats: 1, children: nodes }] };
    await t.test("immutable versions, replay, duplication and family isolation", async () => {
      assert.equal((await call("routines", owner, create)).body.version, 1);
      assert.equal((await call("routines", owner, create)).body.replayed, true);
      const rename = { action: "rename", id, operationId: randomUUID(), version: 1, name: "Nombre nuevo" };
      assert.equal((await call("routines", peer, rename)).body.version, 2);
      assert.equal((await call("routines", owner, { ...rename, operationId: randomUUID() })).body.code, "VERSION_CONFLICT");
      assert.equal((await call("routines", owner, undefined, "?id=" + id + "&version=1")).body.name, "Rutina sintética");
      assert.equal((await call("routines", outsider, undefined, "?id=" + id)).status, 404);
      assert.equal((await call("routines", peer, undefined, "", server, `family-navigation:v1:${owner.familyId}:${owner.id}`)).status, 403);
      const copy = await call("routines", owner, { action: "duplicate", id: randomUUID(), operationId: randomUUID(), sourceId: id, sourceVersion: 1, name: "Copia" });
      assert.equal(copy.body.version, 1);
      assert.equal((await call("routines", owner, { ...create, id: randomUUID(), operationId: randomUUID(), nodes: [] })).status, 400);
      assert.equal((await call("routines", owner, create, "", reader)).body.code, "READ_ONLY");
    });
    await t.test("checkpoint is private, leased, versioned and retains adjustments", async () => {
      const clock = wall => ({ wall, monotonic: wall, visible: true });
      const run = createTimer(compileTimeline(nodes), nodes);
      startTimer(run, clock(0)); pauseTimer(run, clock(10000));
      applyAdjustment(run, { type: "skip" }, clock(10000));
      applyAdjustment(run, { type: "extendRest", addedMs: 15000 }, clock(10000));
      const holder = randomUUID(), other = randomUUID();
      const value = { schemaVersion: 1, sessionId: randomUUID(), source: { id, version: 1 }, run, uncertain: false };
      const send = (action, version, holderId = holder, extra = {}) => call("checkpoint", owner, { action, version, holderId, ...extra });
      const created = await send("create", 0, holder, { checkpoint: value });
      assert.equal(created.body.checkpoint.version, 1);
      assert.equal((await call("checkpoint", peer)).body.checkpoint, null);
      assert.equal((await call("checkpoint", outsider)).body.checkpoint, null);
      assert.equal((await send("claim", 1, other)).body.code, "SESSION_BUSY");
      const saved = await send("save", 1, holder, { checkpoint: value });
      assert.equal(saved.body.checkpoint.version, 2);
      assert.equal((await send("save", 1, holder, { checkpoint: value })).body.code, "VERSION_CONFLICT");
      assert.equal((await send("release", 2)).body.checkpoint.version, 3);
      const claim = await send("claim", 3, other);
      assert.equal(claim.body.checkpoint.version, 4);
      applyAdjustment(run, { type: "finish" }, clock(10000));
      const finished = { ...value, run, uncertain: false };
      assert.equal((await send("save", 4, other, { checkpoint: finished })).body.checkpoint.version, 5);
      assert.equal((await send("discard", 5, other)).body.checkpoint, null);
      const archived = (await db.pool.query("SELECT checkpoint FROM training_timer_node_sessions WHERE id=$1 AND owner_member_id=$2",
        [value.sessionId, owner.id])).rows[0].checkpoint;
      assert.equal(archived.source.version, 1);
      assert.equal(archived.run.status, "finished");
      assert.ok(archived.run.log.some(event => event.type === "restExtended"));
    });
  } finally { await server?.close(); await reader?.close(); await db.close(); }
});
