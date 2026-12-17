import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { connectionString,diaryDatabase,diaryServer,diaryProfile,diaryCall } from "./training-diary-fixture.mjs";
import { strengthRoutine } from "../src/lib/training/routine-template.ts";
import { newUnifiedTimer,clonePart } from "../src/lib/training/unified-timer.ts";
test("unified timer privacy, reusable blocks, legacy compatibility, retries and history",{skip:!connectionString&&"requires PostgreSQL 18",timeout:300000},async t=>{
  const db=await diaryDatabase();let server,reader;
  try{
    await db.pool.query("SELECT training_diary_transition()");server=await diaryServer(db.url,true,true,true,true,true,true,true);reader=await diaryServer(db.url,false,true,true,true,true,true,true);
    const owner=await diaryProfile(server,"Alex",db.pool),sibling=await diaryProfile(server,"Pat",db.pool,owner.familyId),other=await diaryProfile(server,"Sam",db.pool);
    const scope=p=>`family-navigation:v1:${p.familyId}:${p.id}`;
    async function call(body,person=owner,target=server,version="v3"){if(body&&body.action!=="session")body.operationId??=randomUUID();const res=await fetch(`${target.origin}/api/training/timer/${version}`,{method:body?"POST":"GET",headers:{Cookie:person.cookie,Origin:target.origin,"Content-Type":"application/json","X-Timer-Scope":scope(person)},...(body?{body:JSON.stringify(body)}:{})});return{status:res.status,body:await res.json()};}
    const config=newUnifiedTimer();config.name="Personal ficticio";
    await t.test("personal entries cannot be read, edited, started, copied or annotated by another member",async()=>{
      const save={action:"saveRoutine",config,version:0,visibility:"personal"};assert.equal((await call(save)).status,200);assert.equal((await call(save)).body.routines.length,1);
      assert.equal((await call(undefined,sibling)).body.routines.length,0);assert.equal((await db.pool.query("SELECT count(*)::int AS count FROM training_routine_library WHERE family_id=$1",[owner.familyId])).rows[0].count,0);assert.equal((await call(undefined,other)).body.routines.length,0);
      for(const body of [{action:"saveRoutine",config,version:1,visibility:"family"},{action:"start",config,sourceId:config.id,sessionId:randomUUID()},{action:"notes",routineId:config.id,version:0,notes:[]},{action:"delete",kind:"routine",id:config.id,version:1},{action:"copyRoutine",sourceId:config.id,id:randomUUID(),version:1}])assert.equal((await call(body,sibling)).status,404);
      assert.equal((await call({action:"saveRoutine",config:{...config,name:"Otro"},version:1,visibility:"personal"},owner,reader)).status,503);
    });
    await t.test("family entries support edits, CAS conflicts and operation replay",async()=>{
      const family={...structuredClone(config),id:randomUUID(),name:"Familiar ficticio"};assert.equal((await call({action:"saveRoutine",config:family,version:0,visibility:"family"})).status,200);
      assert.equal((await call(undefined,sibling)).body.routines[0].config.name,family.name);
      const edit={action:"saveRoutine",config:{...family,name:"Editado"},version:1,visibility:"family"};assert.equal((await call(edit,sibling)).status,200);assert.equal((await call(edit,sibling)).status,200);
      assert.equal((await call({...edit,operationId:randomUUID()},owner)).status,409);
      assert.equal((await call({...edit,config:{...family,name:"Intento distinto"}},sibling)).status,409);
    });
    await t.test("deployed v2 family SQL mirrors writes, protects v3 edits and preserves private notes",async()=>{
      const legacy={...strengthRoutine(),id:randomUUID(),name:"Rutina anterior ficticia"};
      await db.pool.query("INSERT INTO training_routine_library(id,family_id,config,creation_hash) VALUES($1,$2,$3,'synthetic')",[legacy.id,owner.familyId,legacy]);
      await db.pool.query("INSERT INTO training_routine_notes(owner_member_id,family_id,routine_id,notes) VALUES($1,$2,$3,'[]')",[owner.id,owner.familyId,legacy.id]);
      assert.equal((await call()).body.routines.find(r=>r.id===legacy.id).visibility,"family");
      assert.equal((await call(undefined,sibling)).body.notes.some(n=>n.routineId===legacy.id),false);
      await db.pool.query("UPDATE training_routine_library SET version=version+1,config=jsonb_set(config,'{name}','\"Actualizada desde v2\"') WHERE id=$1 AND family_id=$2",[legacy.id,owner.familyId]);
      const row=(await call()).body.routines.find(r=>r.id===legacy.id);assert.equal(row.version,2);assert.equal(row.config.name,"Actualizada desde v2");
      assert.equal((await call({action:"saveRoutine",config:row.config,version:2,visibility:"family"})).status,200);
      await assert.rejects(db.pool.query("UPDATE training_routine_library SET version=version+1 WHERE id=$1 AND family_id=$2",[legacy.id,owner.familyId]),e=>e.code==="P3001");
      assert.equal((await call({action:"notes",routineId:legacy.id,version:1,notes:[]})).status,200);
      await assert.rejects(db.pool.query("UPDATE training_routine_notes SET version=version+1 WHERE routine_id=$1 AND owner_member_id=$2",[legacy.id,owner.id]),e=>e.code==="P3001");
      const raw=(await db.pool.query("SELECT config FROM training_routine_library WHERE family_id=$1",[owner.familyId])).rows;assert.equal(raw.length,1);assert.equal(raw[0].config.name,"Actualizada desde v2");
    });
    await t.test("blocks have independent visibility and snapshots; incomplete drafts survive",async()=>{
      const block={...structuredClone(config),id:randomUUID(),name:"Bloque ficticio"};assert.equal((await call({action:"saveBlock",config:block,version:0,visibility:"personal"})).status,200);assert.equal((await call(undefined,sibling)).body.blocks.length,0);
      assert.equal((await call({action:"deleteBlock",id:block.id,version:1},sibling)).status,404);
      const draft={...structuredClone(config),name:"Incompleto"};draft.circuits[0].blocks[0].durationSeconds=0;
      assert.equal((await call({action:"draft",config:draft,sourceId:null,sourceVersion:null,version:0})).status,200);assert.equal((await call()).body.draft.config.circuits[0].blocks[0].durationSeconds,0);
      const assembled={...structuredClone(config),id:randomUUID(),circuits:[clonePart(block.circuits[0]),clonePart(block.circuits[0])]};assert.equal((await call({action:"saveRoutine",config:assembled,version:0,visibility:"personal"})).status,200);
      block.circuits[0].blocks[0].durationSeconds=99;assert.equal((await call({action:"saveBlock",config:block,version:1,visibility:"personal"})).status,200);assert.equal((await call()).body.routines.find(r=>r.id===assembled.id).config.circuits[0].blocks[0].durationSeconds,60);
    });
    await t.test("legacy v1 saves are mirrored privately and an upgraded timer rejects lossy old writes",async()=>{
      const old={blocks:[{name:"Paso",kind:"work",durationSeconds:20}],rounds:2,changeSeconds:3,omitFinalRest:false};
      const res=await fetch(`${server.origin}/api/training/timer`,{method:"POST",headers:{Cookie:owner.cookie,Origin:server.origin,"Content-Type":"application/json","X-Timer-Scope":scope(owner)},body:JSON.stringify({action:"create",name:"Anterior",config:old})});assert.equal(res.status,200);const saved=(await res.json()).item;
      const row=(await call()).body.routines.find(r=>r.id===`timer-v1-${saved.id}`);assert.equal(row.visibility,"personal");assert.equal(row.config.circuits[0].changeSeconds,3);
      assert.equal((await call(undefined,sibling)).body.routines.some(r=>r.id===row.id),false);
      assert.equal((await call({action:"saveRoutine",config:{...row.config,circuits:[...row.config.circuits,clonePart(row.config.circuits[0])]},version:row.version,visibility:"personal"})).status,200);
      const oldWrite=await fetch(`${server.origin}/api/training/timer`,{method:"POST",headers:{Cookie:owner.cookie,Origin:server.origin,"Content-Type":"application/json"},body:JSON.stringify({action:"rename",id:saved.id,version:saved.version,name:"Viejo"})});assert.equal(oldWrite.status,409);
    });
    await t.test("frozen sessions and registration replay exclude transition time and never duplicate entries",async()=>{
      const frozen=structuredClone(config);frozen.circuits[0].changeSeconds=3;frozen.circuits[0].rounds.push({...structuredClone(frozen.circuits[0].rounds[0]),id:randomUUID()});
      const start={action:"start",config:frozen,sourceId:config.id,sessionId:randomUUID()};assert.equal((await call(start)).status,200);assert.equal((await call(start)).body.item.id,start.sessionId);
      await assert.rejects(db.pool.query("UPDATE training_routine_sessions SET registration='{}'::jsonb WHERE id=$1",[start.sessionId]),e=>e.code==="P3001");
      const today=(await call()).body.today,register={action:"register",sessionId:start.sessionId,date:today,elapsedMs:123000,effort:null};
      const first=await call(register);assert.equal(first.status,200);assert.equal((await call(register)).body.item.entryId,first.body.item.entryId);
      const entry=await diaryCall(server,owner,`entries/${first.body.item.entryId}`);assert.equal(entry.body.item.result.durationSeconds,120);
      assert.equal((await db.pool.query("SELECT count(*)::int AS count FROM training_entries WHERE owner_member_id=$1",[owner.id])).rows[0].count,1);
    });
    await t.test("history pagination and ranges are private, cursor-bound and preserve durations",async()=>{
      const today=(await call()).body.today;for(const date of ["2020-01-01","2020-01-02"])assert.equal((await diaryCall(server,owner,"entries","POST",{input:{date,kind:"training",plan:null,result:{text:"Actividad ficticia",durationSeconds:90},disposition:"open",sourceRoutineId:null},operationKey:randomUUID()})).status,201);
      const first=await diaryCall(server,owner,"entries?view=history&limit=1");assert.equal(first.body.items.length,1);assert.equal(first.body.items[0].date,today);assert.ok(first.body.nextCursor);
      assert.equal((await diaryCall(server,owner,"entries","POST",{input:{date:"2199-01-01",kind:"training",plan:{text:"Plan anterior ficticio"},result:null,disposition:"open",sourceRoutineId:null},operationKey:randomUUID()})).status,201);
      assert.equal((await diaryCall(server,owner,"entries?view=history&to=2199-01-01")).body.items.some(i=>i.date>today),false);
      const range=await diaryCall(server,owner,"entries?view=history&from=2020-01-01&to=2020-01-02");assert.equal(range.body.items.length,2);assert.equal(range.body.items[0].result.durationSeconds,90);
      assert.equal((await diaryCall(server,owner,`entries?view=history&from=2020-01-01&cursor=${first.body.nextCursor}`)).status,400);assert.equal((await diaryCall(server,sibling,"entries?view=history")).body.items.length,0);
    });
  }finally{await reader?.close();await server?.close();await db.close();}
});

test("migration imports v1 once with stable identities, preserves originals and both drafts",{skip:!connectionString&&"requires PostgreSQL 18",timeout:300000},async()=>{
  let member,family,timer;const old={blocks:[{name:"Ejercicio",kind:"work",durationSeconds:10},{name:"Descanso",kind:"rest",durationSeconds:4}],rounds:3,changeSeconds:2,omitFinalRest:true};
  const db=await diaryDatabase({beforeUnifiedTimer:async pool=>{
    family=(await pool.query("INSERT INTO families(name) VALUES('Familia ficticia') RETURNING id")).rows[0].id;
    member=(await pool.query("INSERT INTO members(name,family_id) VALUES('Integrante ficticio',$1) RETURNING id",[family])).rows[0].id;
    timer=(await pool.query("INSERT INTO training_timer_saved(owner_member_id,family_id,name,config) VALUES($1,$2,'Anterior',$3) RETURNING id",[member,family,old])).rows[0].id;
    await pool.query("INSERT INTO training_timer_drafts(owner_member_id,family_id,config) VALUES($1,$2,$3)",[member,family,{...old,rounds:null,changeSeconds:null}]);
  }});
  try{
    const row=(await db.pool.query("SELECT * FROM training_unified_timer_library WHERE legacy_timer_id=$1",[timer])).rows[0];assert.equal(row.owner_member_id,member);assert.equal(row.config.id,`timer-v1-${timer}`);assert.equal(row.config.circuits[0].rounds.length,3);assert.equal(row.config.circuits[0].changeSeconds,2);assert.equal(row.config.circuits[0].omitFinalRest,true);
    assert.equal((await db.pool.query("SELECT count(*)::int AS count FROM training_routine_library WHERE family_id=$1 AND owner_member_id IS NOT NULL",[family])).rows[0].count,0);
    assert.deepEqual((await db.pool.query("SELECT config FROM training_timer_saved WHERE id=$1",[timer])).rows[0].config,old);
    assert.equal((await db.pool.query("SELECT config FROM training_timer_drafts WHERE owner_member_id=$1",[member])).rows[0].config.rounds,null);
    const {migrate}=await import("drizzle-orm/node-postgres/migrator"),{drizzle}=await import("drizzle-orm/node-postgres");await migrate(drizzle(db.pool),{migrationsFolder:"drizzle"});assert.equal((await db.pool.query("SELECT count(*)::int AS count FROM training_unified_timer_library WHERE legacy_timer_id=$1",[timer])).rows[0].count,1);
  }finally{await db.close();}
});
