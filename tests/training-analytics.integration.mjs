import assert from "node:assert/strict";
import test from "node:test";
import { performance } from "node:perf_hooks";
import { mkdir, writeFile } from "node:fs/promises";
import { connectionString, diaryDatabase, diaryServer, diaryProfile, diaryCall } from "./training-diary-fixture.mjs";
function mondayOf(date) { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0,10); }
function shift(date, days) { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0,10); }
test("activity analytics: scope, coverage, query plans and HTTP performance", { skip: !connectionString && "requires isolated PostgreSQL", timeout: 300000 }, async t => {
  const db = await diaryDatabase(); let server;
  try {
    server = await diaryServer(db.url, false);
    const owner = await diaryProfile(server, "Activity owner", db.pool), peer = await diaryProfile(server, "Peer", db.pool, owner.familyId), admin = await diaryProfile(server, "Admin", db.pool, owner.familyId, "administrator"), other = await diaryProfile(server, "Other family", db.pool);
    assert.equal((await diaryCall(server, owner, "analytics")).status, 404);
    await db.pool.query("SELECT training_diary_transition()");
    const today = (await diaryCall(server, owner, "analytics")).body.today;
    await db.pool.query(`INSERT INTO training_entries(family_id,owner_member_id,date,kind,result) VALUES ($1,$2,$3,'training','{"text":"Synthetic","durationSeconds":61,"effort":3}'),($1,$2,$3,'training','{"text":"Synthetic no duration"}')`, [owner.familyId, owner.id, today]);
    await db.pool.query(`INSERT INTO training_entries(family_id,owner_member_id,date,kind,plan) VALUES ($1,$2,$3,'training','{"text":"Plan only","durationSeconds":900}')`, [owner.familyId, owner.id, today]);
    await db.pool.query(`INSERT INTO training_entries(family_id,owner_member_id,date,kind,result) VALUES ($1,$2,$3,'rest','{}')`, [owner.familyId, owner.id, today]);
    await db.pool.query(`INSERT INTO training_entries(family_id,owner_member_id,date,kind,result,archived_at) VALUES ($1,$2,$3,'training','{"text":"Archived","durationSeconds":999}',now())`, [owner.familyId, owner.id, today]);
    // Direct synthetic fixture models a future-dated historical row; reads must exclude it.
    await db.pool.query(`INSERT INTO training_entries(family_id,owner_member_id,date,kind,result) VALUES ($1,$2,$3::date+1,'training','{"text":"Future fixture","durationSeconds":888}')`, [owner.familyId, owner.id, today]);
    await t.test("sessions, dates, missing values, exact seconds and no text leakage", async () => {
      const result = await diaryCall(server, owner, "analytics?period=todo"); assert.equal(result.status, 200);
      assert.deepEqual(result.body.metrics, { sessions: 2, activeDays: 1, durationSessions: 1, durationSeconds: 61, averageSeconds: 61 });
      assert.equal(result.body.comparison, null); assert.equal(result.body.firstActivity, today);
      const weekStart=mondayOf(today);
      assert.deepEqual(result.body.streaks,{currentWeeks:1,longestWeeks:1});
      assert.deepEqual(result.body.bestWeek,{start:weekStart,end:shift(weekStart,6),activeDays:1});
      assert.deepEqual(result.body.series.scale,{maxActiveDays:1,maxSessions:2,maxDurationSeconds:61});
      assert.ok(!JSON.stringify(result.body).includes("Synthetic")); assert.equal(result.body.writable, false);
      assert.equal((await diaryCall(server, owner, "analytics")).body.comparisonOmitted, "insufficient-history");
    });
    await t.test("bounded calendar, actual effort distribution and empty series", async () => {
      const result=await diaryCall(server,owner,"analytics?period=todo");
      assert.deepEqual(result.body.details,{longestSeconds:61,lastActivity:today,effort:{soft:1,moderate:0,hard:0,recorded:1}});
      assert.ok(result.body.calendar.days.length<=42); assert.equal(result.body.calendar.days.reduce((n,d)=>n+d.sessions,0),2);
      assert.equal(result.body.series.items.reduce((n,d)=>n+d.metrics.sessions,0),2);
      for (const path of ["analytics?month=2026-13","analytics?seriesPage=-1","analytics?seriesPage=602"])assert.equal((await diaryCall(server,owner,path)).status,400);
    });
    await t.test("administrator sees only own activity; no client identity or shared caching", async () => {
      for (const person of [peer, admin, other]) assert.equal((await diaryCall(server, person, "analytics")).body.metrics.sessions, 0);
      const empty=(await diaryCall(server,peer,"analytics?period=todo")).body;
      assert.deepEqual(empty.streaks,{currentWeeks:0,longestWeeks:0});assert.equal(empty.bestWeek,null);
      assert.deepEqual(empty.series.scale,{maxActiveDays:0,maxSessions:0,maxDurationSeconds:null});
      for (const path of [`analytics?memberId=${owner.id}`, "analytics?period=bad"]) assert.equal((await diaryCall(server, admin, path)).status, 400);
      for (const headers of [{ Cookie: owner.cookie, "X-Training-Contract": "3" }, {}]) {
        const res = await fetch(`${server.origin}/api/training/analytics`, { headers });
        assert.equal(res.headers.get("cache-control"), "private, no-store"); assert.ok(res.headers.get("vary").toLowerCase().split(/,\s*/).includes("cookie"));
      }
      assert.equal((await diaryCall(server, owner, "analytics", "GET", undefined, "2")).status, 409);
    });
    await t.test("weekly streaks use distinct active dates, remain current through the previous week, and break on gaps", async () => {
      const person=await diaryProfile(server,"Synthetic streaks",db.pool,owner.familyId);
      const currentWeek=mondayOf(today), dates=[];
      for(const offset of [-7,-6,-5,-4,-2,-1]) dates.push(shift(currentWeek,offset*7));
      dates.push(today,today); // Two sessions on one date still count as one active day/week.
      for(const date of dates) await db.pool.query(`INSERT INTO training_entries(family_id,owner_member_id,date,kind,result) VALUES($1,$2,$3,'training','{"text":"Synthetic streak"}')`,[person.familyId,person.id,date]);
      await db.pool.query(`INSERT INTO training_entries(family_id,owner_member_id,date,kind,plan) VALUES($1,$2,$3,'training','{"text":"Planned only"}')`,[person.familyId,person.id,today]);
      await db.pool.query(`INSERT INTO training_entries(family_id,owner_member_id,date,kind,result,archived_at) VALUES($1,$2,$3,'training','{"text":"Archived"}',now())`,[person.familyId,person.id,shift(currentWeek,-14)]);
      await db.pool.query(`INSERT INTO training_entries(family_id,owner_member_id,date,kind,result) VALUES($1,$2,$3,'rest','{}')`,[person.familyId,person.id,shift(currentWeek,-21)]);
      const result=(await diaryCall(server,person,"analytics?period=todo")).body;
      assert.deepEqual(result.streaks,{currentWeeks:3,longestWeeks:4});
      assert.deepEqual(result.bestWeek,{start:currentWeek,end:shift(currentWeek,6),activeDays:1});
      const previousOnly=await diaryProfile(server,"Previous-week streak",db.pool,owner.familyId);
      await db.pool.query(`INSERT INTO training_entries(family_id,owner_member_id,date,kind,result) VALUES($1,$2,$3,'training','{"text":"Synthetic streak"}')`,[previousOnly.familyId,previousOnly.id,shift(currentWeek,-7)]);
      assert.deepEqual((await diaryCall(server,previousOnly,"analytics?period=todo")).body.streaks,{currentWeeks:1,longestWeeks:1});
      const expired=await diaryProfile(server,"Expired streak",db.pool,owner.familyId);
      await db.pool.query(`INSERT INTO training_entries(family_id,owner_member_id,date,kind,result) VALUES($1,$2,$3,'training','{"text":"Synthetic streak"}')`,[expired.familyId,expired.id,shift(currentWeek,-14)]);
      assert.deepEqual((await diaryCall(server,expired,"analytics?period=todo")).body.streaks,{currentWeeks:0,longestWeeks:1});
    });
    await t.test("effort category boundaries and missing coverage", async () => {
      const person=await diaryProfile(server,"Synthetic effort",db.pool);
      await db.pool.query(`INSERT INTO training_entries(family_id,owner_member_id,date,kind,result) SELECT $1,$2,$3::date,'training',jsonb_build_object('text','Synthetic effort','effort',CASE WHEN g<=6 THEN (ARRAY[1,3,4,7,8,10])[g] ELSE null END) FROM generate_series(1,7) g`,[person.familyId,person.id,today]);
      const result=(await diaryCall(server,person,"analytics?period=todo")).body;
      assert.equal(result.metrics.sessions,7);assert.deepEqual(result.details.effort,{soft:2,moderate:2,hard:2,recorded:6});assert.equal(result.details.longestSeconds,null);
    });
    await t.test("100k synthetic history, bounded payload, EXPLAIN and p95 under 500ms", async () => {
      await db.pool.query(`INSERT INTO training_entries(family_id,owner_member_id,date,kind,result) SELECT $1,$2,DATE '2020-01-01'+((g-1)/100)::int,'training',jsonb_build_object('text','Synthetic','durationSeconds',61,'effort',5) FROM generate_series(1,100000) g`, [owner.familyId, owner.id]);
      await db.pool.query("ANALYZE training_entries");
      const plans = [];
      for (const [projection, suffix] of [["date::text", "ORDER BY date LIMIT 1"], ["count(*),count(DISTINCT date),count(result->>'durationSeconds'),sum((result->>'durationSeconds')::bigint)", "AND date BETWEEN '2026-01-01' AND '2026-12-31'"], ["count(*),count(DISTINCT date),sum((result->>'durationSeconds')::bigint)", ""]]) plans.push((await db.pool.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT ${projection} FROM training_entries WHERE owner_member_id=$1 AND family_id=$2 AND kind='training' AND result IS NOT NULL AND archived_at IS NULL AND date <= $3::date ${suffix}`, [owner.id, owner.familyId, today])).rows);
      const measurements = {};
      for (const period of ["4-semanas", "semana", "mes", "todo"]) {
        const times = [];
        for (let n=0;n<25;n++) { const start = performance.now(); const res = await diaryCall(server, owner, `analytics?period=${period}`); assert.equal(res.status,200); assert.ok(JSON.stringify(res.body).length < 30000); times.push(performance.now()-start); }
        const p95 = times.sort((a,b)=>a-b)[23]; measurements[period] = { p95, samples: 25 }; assert.ok(p95<=500, `${period}: ${p95}ms`);
      }
      const first=(await diaryCall(server,owner,"analytics?period=todo")).body;
      assert.equal(first.series.unit,"month");assert.equal(first.series.page,0);assert.equal(first.series.items.length,6);assert.equal(first.series.items.at(-1).end,first.range.end);
      let sessions=0,maxActiveDays=0,maxSessions=0,maxDurationSeconds=0;const dates=new Set();
      for(let page=0;page<first.series.pageCount;page++){
        const result=(await diaryCall(server,owner,`analytics?period=todo&seriesPage=${page}`)).body;
        for(const bucket of result.series.items){assert.ok(!dates.has(bucket.key));dates.add(bucket.key);sessions+=bucket.metrics.sessions;maxActiveDays=Math.max(maxActiveDays,bucket.metrics.activeDays);maxSessions=Math.max(maxSessions,bucket.metrics.sessions);maxDurationSeconds=Math.max(maxDurationSeconds,bucket.metrics.durationSeconds);}
        assert.equal(result.metrics.sessions,100002);assert.deepEqual(result.series.scale,first.series.scale);
      }
      assert.equal(sessions,100002);
      assert.deepEqual(first.series.scale,{maxActiveDays,maxSessions,maxDurationSeconds});
      await mkdir("test-results-training-diary", { recursive: true }); await writeFile("test-results-training-diary/analytics-performance.json", JSON.stringify({ measurements, plans }, null, 2));
    });
    await t.test("revocation denies access", async () => {
      await db.pool.query("UPDATE member_devices SET revoked_at=now() WHERE member_id=$1", [owner.id]); assert.equal((await diaryCall(server, owner, "analytics")).status,403);
    });
  } finally { await server?.close(); await db.close(); }
});
