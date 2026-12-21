import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { connectionString, diaryDatabase, diaryServer, diaryProfile, diaryCall } from "./training-diary-fixture.mjs";
import { compileTimeline, createTimer, simpleSequence, startTimer } from "../src/lib/training/simple-timer.ts";
import { applyAdjustment } from "../src/lib/training/timer-adjustments.ts";

test("timer diary registers once, compares privately and updates next-day observations", {
  skip: !connectionString && "requires isolated local PostgreSQL", timeout: 300000,
}, async () => {
  process.env.TRAINING_TIMER_NODE_STORAGE_ENABLED = "true";
  process.env.TRAINING_TIMER_DIARY_ENABLED = "true";
  const db = await diaryDatabase(); let server, reader;
  try {
    server = await diaryServer(db.url, true, true, true, true);
    reader = await diaryServer(db.url, false, true, true, true);
    await db.pool.query("SELECT public.training_diary_transition()");
    const owner = await diaryProfile(server, "Perfil de prueba", db.pool);
    const peer = await diaryProfile(server, "Otro perfil", db.pool, owner.familyId);
    const outside = await diaryProfile(server, "Perfil externo", db.pool);
    const today = (await diaryCall(server, owner, "entries")).body.today;
    const sourceId = randomUUID();
    async function archive() {
      const nodes = simpleSequence({ workSeconds: 30, restSeconds: 10, preparationSeconds: 0, rounds: 3 });
      const now = Date.now(), clock = n => ({ wall: now + n, monotonic: n, visible: true });
      const run = createTimer(compileTimeline(nodes), nodes);
      startTimer(run, clock(0)); applyAdjustment(run, { type: "finish" }, clock(10000));
      const sessionId = randomUUID();
      const checkpoint = { schemaVersion: 1, sessionId, source: { id: sourceId, version: 1 }, run, uncertain: false };
      await db.pool.query("INSERT INTO training_timer_node_sessions(id,owner_member_id,family_id,checkpoint) VALUES($1,$2,$3,$4)",
        [sessionId, owner.id, owner.familyId, JSON.stringify(checkpoint)]);
      return sessionId;
    }
    async function call(person, body, query = "", target = server) {
      const r = await fetch(target.origin + "/api/training/timer/node/diary" + query, {
        method: body ? "POST" : "GET", headers: { Cookie: person.cookie, Origin: target.origin,
          "Content-Type": "application/json", "X-Timer-Scope": `family-navigation:v1:${person.familyId}:${person.id}` },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }); return { status: r.status, body: await r.json() };
    }
    const sessionId = await archive();
    const review = { date: today, effort: 6, durationSeconds: 10, confirmedBikeSeconds: null, observations: { loads: "Material de prueba" } };
    const payload = { action: "register", sessionId, operationId: randomUUID(), review };
    assert.equal((await call(peer, null, "?sessionId=" + sessionId)).status, 404);
    assert.equal((await call(outside, payload)).status, 404);
    assert.equal((await call(owner, payload, "", reader)).status, 404); // inactive write gate
    const first = await call(owner, payload); assert.equal(first.status, 200, JSON.stringify(first));
    const retry = await call(owner, payload); assert.equal(retry.body.saved.entry_id, first.body.saved.entry_id);
    assert.equal((await call(owner, { ...payload, review: { ...review, effort: 8 } })).body.code, "SESSION_REGISTERED");
    const entryId = first.body.saved.entry_id;
    const observe = { action: "observations", sessionId, version: 1, observations: { nextDayKnees: "Sin novedades" } };
    assert.equal((await call(owner, observe)).body.saved.version, 2);
    assert.equal((await call(owner, observe)).body.saved.version, 2);
    assert.equal((await call(owner, { ...observe, observations: { nextDayEnergy: "Otra nota" } })).body.code, "VERSION_CONFLICT");
    assert.equal((await call(peer, null, "?entryId=" + entryId)).body.linked, false);
    const detail = await call(owner, null, "?entryId=" + entryId);
    assert.equal(detail.body.saved.review.observations.nextDayKnees, "Sin novedades");
    const second = await archive();
    const comparable = await call(owner, null, "?sessionId=" + second);
    assert.equal(comparable.body.comparable.entry_id, entryId);
    assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM training_timer_diary_links WHERE owner_member_id=$1", [owner.id])).rows[0].n, 1);
  } finally { await server?.close(); await reader?.close(); await db.close(); }
});
