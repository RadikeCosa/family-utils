import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {mkdtemp,readFile,writeFile,copyFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import pg from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import {migrate} from 'drizzle-orm/node-postgres/migrator';
const url=process.env.FAMILY_UTILS_TEST_DATABASE_URL;
if(!url)throw new Error('Geography migration test requires an isolated local database');
const target=new URL(url);
if(!['127.0.0.1','localhost'].includes(target.hostname)||!target.pathname.endsWith('_test'))throw new Error('Local test database required');

test('geography additive migration preserves existing families and enforces ownership',{timeout:120_000},async()=>{
 const admin=new pg.Pool({connectionString:url});const name='geography_'+randomUUID().replaceAll('-','')+'_test';let pool;let created=false;const dir=await mkdtemp(path.join(tmpdir(),'geography-migration-'));
 try{
  await admin.query(`CREATE DATABASE "${name}"`);created=true;const isolated=new URL(url);isolated.pathname='/'+name;pool=new pg.Pool({connectionString:isolated.toString()});
  const journal=JSON.parse(await readFile('drizzle/meta/_journal.json','utf8'));const baseline={...journal,entries:journal.entries.filter(e=>e.tag!=='0078_geography_attempts')};await mkdir(path.join(dir,'meta'));await writeFile(path.join(dir,'meta/_journal.json'),JSON.stringify(baseline));
  for(const entry of baseline.entries)await copyFile(`drizzle/${entry.tag}.sql`,path.join(dir,entry.tag+'.sql'));
  await migrate(drizzle(pool),{migrationsFolder:dir});
  const familyId=(await pool.query("INSERT INTO families(name) VALUES('Familia sintética previa') RETURNING id")).rows[0].id;
  const memberId=(await pool.query("INSERT INTO members(family_id,name) VALUES($1,'Perfil sintético previo') RETURNING id",[familyId])).rows[0].id;
  const before=(await pool.query('SELECT id,family_id,name,role FROM members WHERE id=$1',[memberId])).rows[0];
  await migrate(drizzle(pool),{migrationsFolder:'./drizzle'});
  assert.deepEqual((await pool.query('SELECT id,family_id,name,role FROM members WHERE id=$1',[memberId])).rows[0],before);
  const params=[familyId,memberId,'practice','v1',JSON.stringify([{}])];
  const insert="INSERT INTO geography_attempts(family_id,owner_member_id,mode,content_version,questions) VALUES($1,$2,$3,$4,$5::jsonb) RETURNING id";
  const attempt=(await pool.query(insert,params)).rows[0].id;
  await assert.rejects(pool.query(insert,params),e=>e.code==='23505');
  const other=(await pool.query("INSERT INTO families(name) VALUES('Otra familia sintética') RETURNING id")).rows[0].id;
  await assert.rejects(pool.query(insert,[other,memberId,...params.slice(2)]),e=>e.code==='23503');
  await assert.rejects(pool.query(insert,[familyId,memberId,'exam','v1',JSON.stringify([{}])]),e=>e.code==='23514');
  await assert.rejects(pool.query("UPDATE geography_attempts SET status='completed',score=2,completed_at=now() WHERE id=$1",[attempt]),e=>e.code==='23514');
  await pool.query("UPDATE geography_attempts SET status='completed',score=1,completed_at=now() WHERE id=$1",[attempt]);
  await pool.query(insert,params);
 }finally{await pool?.end();if(created)await admin.query(`DROP DATABASE "${name}"`);await admin.end();await rm(dir,{recursive:true,force:true});}
});
