import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import type { PoolClient } from "pg";
import { getPool } from "@/db";
import { getMemberContext, type MemberContext } from "@/lib/auth/context";
import { geographyEnabled } from "./config";
import { geographyContent } from "./content";
import { evaluate, makeQuestions, publicAttempt, type AttemptData } from "./questions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
class GeographyError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
function fail(status: number, code: string, message: string): never { throw new GeographyError(status,code,message); }
function reply(body: unknown, status=200) {
  return NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store',Vary:'Cookie'}});
}
function identifier(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) fail(400,'INVALID','Identificador inválido.');
  return value;
}
function keys(body: Record<string,unknown>, allowed: string[]) {
  if (Object.keys(body).some(key=>!allowed.includes(key))) fail(400,'INVALID','El formulario tiene campos desconocidos.');
}
async function bodyFor(request: Request): Promise<Record<string,unknown>> {
  if (request.headers.get('origin') !== new URL(request.url).origin) fail(403,'ORIGIN','Origen no permitido.');
  if (!request.headers.get('content-type')?.startsWith('application/json')) fail(415,'INVALID','Enviá un formulario JSON.');
  if (!request.body) fail(400,'INVALID','Formulario vacío.');
  const reader=request.body.getReader(); const chunks:Uint8Array[]=[];let bytes=0;
  try {
    for (;;) {
      const {value,done}=await reader.read();if(done)break;
      bytes+=value.byteLength;if(bytes>16_384) {await reader.cancel();fail(413,'TOO_LARGE','El formulario es demasiado grande.');}
      chunks.push(value);
    }
  } finally {reader.releaseLock();}
  let body:unknown;
  try {body=JSON.parse(Buffer.concat(chunks).toString('utf8'));} catch {fail(400,'INVALID','Formulario inválido.');}
  if (!body || typeof body!=='object' || Array.isArray(body)) fail(400,'INVALID','Formulario inválido.');
  return body as Record<string,unknown>;
}
async function lockActor(tx:PoolClient,actor:MemberContext,write:boolean) {
  await tx.query('SELECT id FROM families WHERE id=$1 FOR KEY SHARE',[actor.familyId]);
  const member=await tx.query(`SELECT id FROM members WHERE id=$1 AND family_id=$2 AND archived_at IS NULL FOR ${write?'UPDATE':'SHARE'}`,[actor.memberId,actor.familyId]);
  if (!member.rowCount) fail(403,'NO_ACCESS','Tu acceso ya no está disponible.');
  const device=await tx.query('SELECT id FROM member_devices WHERE member_id=$1 AND auth_user_id=$2 AND revoked_at IS NULL FOR SHARE',[actor.memberId,actor.authUser.id]);
  if (!device.rowCount) fail(403,'NO_ACCESS','Tu acceso ya no está disponible.');
}
async function owned(tx:PoolClient,actor:MemberContext,id:string):Promise<AttemptData> {
  const {rows}=await tx.query<AttemptData>('SELECT * FROM geography_attempts WHERE id=$1 AND owner_member_id=$2 AND family_id=$3',[id,actor.memberId,actor.familyId]);
  if (!rows[0]) fail(404,'NOT_FOUND','No encontramos este intento.');
  return rows[0];
}
async function priorOperation(tx:PoolClient,actor:MemberContext,key:string,hash:string) {
  const {rows}=await tx.query<{attempt_id:string;fingerprint:string}>('SELECT attempt_id,fingerprint FROM geography_operations WHERE owner_member_id=$1 AND family_id=$2 AND operation_id=$3',[actor.memberId,actor.familyId,key]);
  if (!rows[0]) return null;
  if (rows[0].fingerprint!==hash) fail(409,'OPERATION_CONFLICT','Este envío ya se usó para otra acción.');
  return owned(tx,actor,rows[0].attempt_id);
}
async function remember(tx:PoolClient,actor:MemberContext,attemptId:string,key:string,hash:string) {
  await tx.query('INSERT INTO geography_operations(family_id,owner_member_id,attempt_id,operation_id,fingerprint) VALUES($1,$2,$3,$4,$5)',[actor.familyId,actor.memberId,attemptId,key,hash]);
}

export async function geographyRequest(request:Request,action:'progress'|'family'|'create'|'read'|'answer'|'finish',attemptId?:string) {
  if (!geographyEnabled()) return reply({error:'No encontrado.',code:'NOT_FOUND'},404);
  let tx:PoolClient|undefined;
  try {
    const actor=await getMemberContext(request.headers);
    if (!actor) fail(403,'NO_ACCESS','Ingresá a tu familia.');
    const write=['create','answer','finish'].includes(action);
    const body=write?await bodyFor(request):{};
    if (attemptId) identifier(attemptId);
    tx=await getPool().connect();await tx.query('BEGIN');await lockActor(tx,actor,write);
    if (action==='family') {
      const {rows}=await tx.query<{id:string;name:string;state:'not-started'|'in-progress'|'approved'}>(`
        SELECT m.id,m.name,CASE
          WHEN EXISTS(SELECT 1 FROM geography_attempts a WHERE a.family_id=m.family_id AND a.owner_member_id=m.id AND a.region='south-america' AND a.mode='exam' AND a.status='completed' AND a.score=24) THEN 'approved'
          WHEN EXISTS(SELECT 1 FROM geography_attempts a WHERE a.family_id=m.family_id AND a.owner_member_id=m.id AND a.region='south-america') THEN 'in-progress'
          ELSE 'not-started' END AS state
        FROM members m WHERE m.family_id=$1 AND m.archived_at IS NULL ORDER BY lower(m.name),m.id`,[actor.familyId]);
      await tx.query('COMMIT');
      return reply({members:rows,allApproved:rows.length>0&&rows.every(member=>member.state==='approved')});
    }
    if (action==='progress') {
      const {rows}=await tx.query<AttemptData>(`SELECT DISTINCT ON(mode,status) * FROM geography_attempts WHERE owner_member_id=$1 AND family_id=$2 AND region='south-america' ORDER BY mode,status,created_at DESC,id DESC`,[actor.memberId,actor.familyId]);
      const {rows:approvals}=await tx.query(`SELECT EXISTS(SELECT 1 FROM geography_attempts WHERE owner_member_id=$1 AND family_id=$2 AND region='south-america' AND mode='exam' AND status='completed' AND score=24) AS approved`,[actor.memberId,actor.familyId]);
      const find=(mode:string,status:string)=>{const row=rows.find(r=>r.mode===mode && r.status===status);return row?publicAttempt(row):null;};
      await tx.query('COMMIT');
      return reply({practice:find('practice','active'),exam:find('exam','active'),latestPractice:find('practice','completed'),latestExam:find('exam','completed'),approved:approvals[0].approved});
    }
    if (action==='read') {
      const row=await owned(tx,actor,attemptId!);await tx.query('COMMIT');return reply({attempt:publicAttempt(row)});
    }
    const operationId=identifier(body.operationId);
    const hash=createHash('sha256').update(JSON.stringify([action,attemptId??null,Object.entries(body).filter(([key])=>key!=='operationId').sort(([a],[b])=>a.localeCompare(b))])).digest('hex');
    const prior=await priorOperation(tx,actor,operationId,hash);
    if (prior) {await tx.query('COMMIT');return reply({attempt:publicAttempt(prior)});}
    let row:AttemptData;
    let created=false;
    if (action==='create') {
      keys(body,['operationId','mode','reviewAttemptId']);
      const mode=body.mode;
      if (mode!=='practice' && mode!=='exam') fail(400,'INVALID','Elegí práctica o prueba final.');
      if (body.reviewAttemptId!==undefined && mode!=='practice') fail(400,'INVALID','El repaso está disponible en práctica.');
      const {rows:active}=await tx.query<AttemptData>("SELECT * FROM geography_attempts WHERE owner_member_id=$1 AND family_id=$2 AND region='south-america' AND mode=$3 AND status='active'",[actor.memberId,actor.familyId,mode]);
      if (body.reviewAttemptId!==undefined) identifier(body.reviewAttemptId);
      if (active[0] && body.reviewAttemptId!==undefined) fail(409,'ACTIVE_PRACTICE','Terminá la práctica pendiente antes de empezar este repaso.');
      if (active[0]) row=active[0];
      else {
        let questions=makeQuestions(); let version=geographyContent.version;
        if (body.reviewAttemptId!==undefined) {
          const source=await owned(tx,actor,identifier(body.reviewAttemptId));
          if (source.status!=='completed') fail(400,'INVALID','Elegí un intento terminado para repasar.');
          questions=source.questions.filter(q=>source.answers[q.id]!==q.correctOptionId);
          if (!questions.length) fail(400,'INVALID','Este intento no tiene errores para repasar.');
          version=source.content_version;
        }
        const result=await tx.query<AttemptData>('INSERT INTO geography_attempts(owner_member_id,family_id,mode,content_version,questions) VALUES($1,$2,$3,$4,$5::jsonb) RETURNING *',[actor.memberId,actor.familyId,mode,version,JSON.stringify(questions)]);
        row=result.rows[0];created=true;
      }
    } else {
      row=await owned(tx,actor,attemptId!);
      keys(body,action==='answer'?['operationId','version','questionId','optionId']:['operationId','version']);
      if (!Number.isInteger(body.version) || (body.version as number)<1) fail(400,'INVALID','Versión inválida.');
      if (action==='finish' && row.status==='completed') {
        // Completion is immutable even if a client lost the successful reply.
      } else {
        if (row.status!=='active') fail(409,'COMPLETED','Este intento ya terminó.');
        if (row.version!==body.version) fail(409,'VERSION_CONFLICT','El intento cambió en otro dispositivo. Actualizalo antes de continuar.');
        if (action==='answer') {
          const questionId=identifier(body.questionId),optionId=identifier(body.optionId);
          const question=row.questions.find(q=>q.id===questionId);
          if (!question || !question.options.some(o=>o.id===optionId)) fail(400,'INVALID','La opción no pertenece a esta pregunta.');
          if (row.mode==='practice' && row.answers[questionId]) fail(409,'ANSWERED','Esta pregunta ya fue corregida. Podés repasarla al terminar.');
          const answers={...row.answers,[questionId]:optionId};
          row=(await tx.query<AttemptData>('UPDATE geography_attempts SET answers=$1::jsonb,version=version+1,updated_at=now() WHERE id=$2 RETURNING *',[JSON.stringify(answers),row.id])).rows[0];
        } else {
          if (row.questions.some(q=>!row.answers[q.id])) fail(422,'INCOMPLETE','Confirmá una respuesta para cada pregunta antes de terminar.');
          const score=evaluate(row.questions,row.answers);
          row=(await tx.query<AttemptData>("UPDATE geography_attempts SET score=$1,status='completed',completed_at=now(),updated_at=now(),version=version+1 WHERE id=$2 RETURNING *",[score,row.id])).rows[0];
        }
      }
    }
    await remember(tx,actor,row.id,operationId,hash);await tx.query('COMMIT');
    return reply({attempt:publicAttempt(row)},created?201:200);
  } catch (error) {
    if (tx) await tx.query('ROLLBACK');
    if (error instanceof GeographyError) return reply({error:error.message,code:error.code},error.status);
    console.error('geography_request_failed',{code:error && typeof error==='object' && 'code' in error?error.code:'UNAVAILABLE'});
    return reply({error:'No pudimos guardar o consultar el intento. Podés volver a intentar.',code:'UNAVAILABLE'},500);
  } finally {tx?.release();}
}
