import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import pg from 'pg';
const connectionString=process.env.FAMILY_UTILS_TEST_DATABASE_URL;
if(!connectionString)throw new Error('Geography routes require a local test database');
const target=new URL(connectionString);
if(!['127.0.0.1','localhost'].includes(target.hostname)||!target.pathname.endsWith('_test'))throw new Error('Only local test databases are allowed');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function start(port,enabled){
 const origin=`http://localhost:${port}`;
 const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-p',String(port)],{env:{...process.env,DATABASE_URL:connectionString,GEOGRAPHY_ENABLED:String(enabled),BETTER_AUTH_URL:origin,BETTER_AUTH_SECRET:'geography-route-tests-only-secret-32-characters',CODE_PEPPER:'geography-route-tests-only-pepper-32-characters',GOOGLE_CLIENT_ID:'',GOOGLE_CLIENT_SECRET:''},stdio:'ignore'});
 for(let i=0;i<150;i++){if(server.exitCode!==null)throw new Error('Geography server exited');try{if((await fetch(origin)).ok)return{origin,server};}catch{}await wait(100);}server.kill();throw new Error('Geography server startup timed out');
}
async function stop(server){server.kill();if(server.exitCode===null)await once(server,'exit');}

test('geography gates, ownership, resumable modes, correction and idempotency',{timeout:180_000},async t=>{
 const disabled=await start(3370,false);
 try{for(const path of ['/geografia','/geografia/ar','/geografia/jugar','/geografia/intentos/'+randomUUID(),'/api/geografia','/api/geografia/familia','/geografia/familia','/api/geografia/intentos/'+randomUUID()])assert.equal((await fetch(disabled.origin+path)).status,404);
 assert.equal((await fetch(disabled.origin+'/api/geografia/intentos',{method:'POST'})).status,404);
 }finally{await stop(disabled.server);}
 const{origin,server}=await start(3371,true);const pool=new pg.Pool({connectionString});const families=[],users=[];
 async function family(){const id=(await pool.query("INSERT INTO families(name) VALUES('Familia geografía ficticia') RETURNING id")).rows[0].id;families.push(id);return id;}
 async function identity(familyId,existingMember){const prepared=await fetch(origin+'/api/access/prepare',{method:'POST',headers:{Origin:origin,'x-forwarded-for':`2001:db8:${randomUUID().slice(0,4)}::1`}});assert.equal(prepared.status,200);const cookie=prepared.headers.getSetCookie().map(c=>c.split(';',1)[0]).join('; ');const session=await(await fetch(origin+'/api/auth/get-session',{headers:{Cookie:cookie}})).json();users.push(session.user.id);const memberId=existingMember??(await pool.query("INSERT INTO members(family_id,name,role) VALUES($1,'Test','member') RETURNING id",[familyId])).rows[0].id;await pool.query('INSERT INTO member_devices(member_id,auth_user_id) VALUES($1,$2)',[memberId,session.user.id]);return{cookie,memberId,userId:session.user.id};}
 async function req(person,path='',method='GET',body,headers={}){const r=await fetch(origin+'/api/geografia'+path,{method,headers:{Cookie:person?.cookie??'',Origin:origin,'Content-Type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)});return{status:r.status,body:await r.json(),cache:r.headers.get('cache-control')};}
 const create=(mode='exam',extra={})=>({mode,operationId:randomUUID(),...extra});
 try{
  const familyId=await family();const owner=await identity(familyId),secondDevice=await identity(familyId,owner.memberId),peer=await identity(familyId),outsider=await identity(await family());
  let exam,practice;
  await t.test('capability is not authorization and writes require origin and bounded JSON',async()=>{
   assert.equal((await req(null)).status,403);assert.equal((await req(owner,'/intentos','POST',create(),{Origin:'https://other.invalid'})).status,403);
   assert.equal((await req(owner,'/intentos','POST',{...create(),ownerMemberId:peer.memberId})).status,400);
   assert.equal((await req(owner,'/intentos','POST',{...create(),extra:'x'.repeat(17000)})).status,413);
  });
  await t.test('concurrent creation is idempotent and practice/exam resume independently',async()=>{
   const input=create();const responses=await Promise.all([req(owner,'/intentos','POST',input),req(owner,'/intentos','POST',input)]);
   assert.deepEqual(responses.map(r=>r.status).sort(),[200,201]);exam=responses[0].body.attempt;assert.equal(responses[1].body.attempt.id,exam.id);
   assert.equal((await req(owner,'/intentos','POST',{...input,mode:'practice'})).status,409);
   const current=await req(secondDevice);assert.equal(current.body.exam.id,exam.id);assert.equal(current.cache,'private, no-store');
   practice=(await req(owner,'/intentos','POST',create('practice'))).body.attempt;assert.notEqual(practice.id,exam.id);
   for(const other of [peer,outsider])assert.equal((await req(other,'/intentos/'+exam.id)).status,404);
   assert.ok(exam.questions.every(q=>!('feedback'in q)&&!('countryId'in q)&&!('correctOptionId'in q)&&!('explanation'in q)));
  });
  await t.test('answers persist, retry safely and reject stale devices without revealing solutions',async()=>{
   const q=exam.questions[0];const body={operationId:randomUUID(),version:exam.version,questionId:q.id,optionId:q.options[0].id};
   let r=await req(owner,`/intentos/${exam.id}/respuestas`,'POST',body);assert.equal(r.status,200);exam=r.body.attempt;
   const retry=await req(secondDevice,`/intentos/${exam.id}/respuestas`,'POST',body);assert.equal(retry.body.attempt.version,exam.version);
   assert.equal((await req(owner,`/intentos/${exam.id}/respuestas`,'POST',{...body,optionId:q.options[1].id})).status,409);
   assert.equal((await req(secondDevice,`/intentos/${exam.id}/respuestas`,'POST',{...body,operationId:randomUUID(),optionId:q.options[1].id})).status,409);
   assert.equal((await req(owner,`/intentos/${exam.id}/finalizar`,'POST',{operationId:randomUUID(),version:exam.version})).status,422);
   assert.ok(exam.questions.every(q=>!q.feedback));assert.equal(exam.score,null);
   const answered=await req(owner,`/intentos/${practice.id}/respuestas`,'POST',{operationId:randomUUID(),version:practice.version,questionId:practice.questions[0].id,optionId:practice.questions[0].options[0].id});practice=answered.body.attempt;
   assert.ok(practice.questions[0].feedback);assert.ok(practice.questions.slice(1).every(q=>!q.feedback));
   assert.equal((await req(secondDevice)).body.practice.answers[practice.questions[0].id],practice.answers[practice.questions[0].id]);
  });
  async function complete(attempt,wrongCount,person=owner){
   const stored=(await pool.query('SELECT questions FROM geography_attempts WHERE id=$1',[attempt.id])).rows[0].questions;
   for(let i=0;i<stored.length;i++){const q=stored[i],optionId=i<wrongCount?q.options.find(o=>o.id!==q.correctOptionId).id:q.correctOptionId;const r=await req(person,`/intentos/${attempt.id}/respuestas`,'POST',{operationId:randomUUID(),version:attempt.version,questionId:q.id,optionId});assert.equal(r.status,200,JSON.stringify(r.body));attempt=r.body.attempt;assert.ok(attempt.questions.every(q=>!q.feedback));}
   const body={operationId:randomUUID(),version:attempt.version};const r=await req(person,`/intentos/${attempt.id}/finalizar`,'POST',body);assert.equal(r.status,200);const replay=await req(person,`/intentos/${attempt.id}/finalizar`,'POST',body);assert.deepEqual(replay.body,r.body);return r.body.attempt;
  }
  await t.test('23/24 fails, 24/24 passes and later attempts never erase approval',async()=>{
   exam=await complete(exam,1);assert.equal(exam.score,23);assert.equal(exam.passed,false);assert.ok(exam.questions.every(q=>q.feedback));
   let retry=(await req(owner,'/intentos','POST',create())).body.attempt;assert.notEqual(retry.id,exam.id);retry=await complete(retry,0);assert.equal(retry.passed,true);
   const progress=await req(owner);assert.equal(progress.body.approved,true);
   const another=(await req(owner,'/intentos','POST',create())).body.attempt;await complete(another,2);assert.equal((await req(owner)).body.approved,true);
  });
  await t.test('family board reveals states only, preserves approval and excludes archived or foreign profiles',async()=>{
   let board=await req(owner,'/familia');assert.equal(board.status,200);assert.equal(board.cache,'private, no-store');
   assert.deepEqual(board.body.members.map(m=>m.id).sort(),[owner.memberId,peer.memberId].sort());
   assert.equal(board.body.members.find(m=>m.id===owner.memberId).state,'approved');assert.equal(board.body.members.find(m=>m.id===peer.memberId).state,'not-started');
   assert.equal(board.body.allApproved,false);assert.ok(board.body.members.every(m=>Object.keys(m).sort().join(',')==='id,name,state'));
   const peerAttempt=(await req(peer,'/intentos','POST',create())).body.attempt;
   assert.equal((await req(owner,'/familia')).body.members.find(m=>m.id===peer.memberId).state,'in-progress');
   await complete(peerAttempt,0,peer);assert.equal((await req(owner,'/familia')).body.allApproved,true);
   await pool.query('UPDATE members SET archived_at=now() WHERE id=$1',[peer.memberId]);
   board=await req(owner,'/familia');assert.deepEqual(board.body.members.map(m=>m.id),[owner.memberId]);assert.equal(board.body.allApproved,true);
   const foreign=await req(outsider,'/familia');assert.deepEqual(foreign.body.members.map(m=>m.id),[outsider.memberId]);assert.equal((await req(null,'/familia')).status,403);
  });
  await t.test('archived profiles and revoked devices cannot read or write old attempts',async()=>{
   await pool.query('UPDATE member_devices SET revoked_at=now() WHERE auth_user_id=$1',[secondDevice.userId]);assert.equal((await req(secondDevice)).status,403);
   await pool.query('UPDATE members SET archived_at=now() WHERE id=$1',[owner.memberId]);assert.equal((await req(owner)).status,403);assert.equal((await req(owner,'/intentos','POST',create())).status,403);
  });
 }finally{for(const id of families)await pool.query('DELETE FROM families WHERE id=$1',[id]);for(const id of users)await pool.query('DELETE FROM "user" WHERE id=$1',[id]);await pool.end();await stop(server);}
});
