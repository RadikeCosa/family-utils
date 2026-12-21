import { isDeepStrictEqual } from "node:util";
import type { PoolClient } from "pg";
import { getPool } from "@/db";
import { navigationKey } from "@/lib/navigation/storage";
import { trainingDiaryEnabled, trainingTimerNodeStorageEnabled } from "./config";
import { actorFor, activeActor, errorResponse, fail, response, trainingUnavailable } from "./server";
import { CHECKPOINT_BYTES, ROUTINE_BYTES, parseCheckpoint as decodeCheckpoint, parseLibraryNodes as decodeNodes,
  routineName as decodeName, storageId as decodeId, storageVersion as decodeVersion,
  type CheckpointInput, type StoredRoutine } from "./timer-storage-contract";
import { object, onlyKeys, TrainingValidationError } from "./rules";

const LEASE_SECONDS = 30;
function validated<T>(decode: () => T): T {
  try { return decode(); } catch { throw new TrainingValidationError("Los datos del temporizador son inválidos."); }
}
const parseCheckpoint = (value: unknown) => validated(() => decodeCheckpoint(value));
const parseRoutineNodes = (value: unknown) => validated(() => decodeNodes(value));
const routineName = (value: unknown) => validated(() => decodeName(value));
const storageId = (value: unknown) => validated(() => decodeId(value));
const storageVersion = (value: unknown, zero = false) => validated(() => decodeVersion(value, zero));
function invalid(message = "Datos inválidos."): never { throw new TrainingValidationError(message); }
async function body(request: Request): Promise<Record<string, unknown>> {
  const limit = CHECKPOINT_BYTES + 4096;
  if (Number(request.headers.get("content-length")) > limit) fail(413, "TOO_LARGE", "Formulario demasiado grande.");
  const reader = request.body?.getReader();
  if (!reader) return invalid();
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); fail(413, "TOO_LARGE", "Formulario demasiado grande."); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  try { return object(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
  catch { return invalid(); }
}
function checkpointRow(row: { checkpoint: CheckpointInput; version: number; updated_at: Date; busy?: boolean } | undefined) {
  return row ? { checkpoint: { ...row.checkpoint, savedAt: new Date(row.updated_at).toISOString() },
    version: row.version, busy: !!row.busy } : null;
}
async function routineVersion(tx: PoolClient, family: string, id: string, version: number) {
  const row = (await tx.query("SELECT name,nodes FROM training_timer_node_versions WHERE routine_id=$1 AND family_id=$2 AND version=$3",
    [id, family, version])).rows[0];
  if (!row) fail(404, "NOT_FOUND", "No encontramos esa versión de la rutina.");
  return row as { name: string; nodes: ReturnType<typeof parseRoutineNodes> };
}
async function routines(tx: PoolClient, family: string, input: Record<string, unknown> | null, url: URL) {
  if (!input) {
    const id = url.searchParams.get("id"), version = url.searchParams.get("version");
    if ([...url.searchParams.keys()].some(key => !["id","version"].includes(key)) || (version && !id)) return invalid();
    if (id) {
      const routineId = storageId(id);
      const head = (await tx.query("SELECT version FROM training_timer_node_routines WHERE id=$1 AND family_id=$2", [routineId, family])).rows[0];
      if (!head) fail(404, "NOT_FOUND", "No encontramos la rutina.");
      if (version) {
        const n = storageVersion(Number(version));
        return { id: routineId, version: n, ...await routineVersion(tx, family, routineId, n) };
      }
      const history = (await tx.query("SELECT version,name,created_at AS \"createdAt\" FROM training_timer_node_versions WHERE routine_id=$1 AND family_id=$2 ORDER BY version DESC",
        [routineId, family])).rows;
      return { id: routineId, version: head.version, history };
    }
    const rows = (await tx.query(`SELECT r.id,r.version,v.name,r.updated_at AS "updatedAt" FROM training_timer_node_routines r
      JOIN training_timer_node_versions v ON v.routine_id=r.id AND v.family_id=r.family_id AND v.version=r.version
      WHERE r.family_id=$1 ORDER BY r.updated_at DESC,r.id LIMIT 101`, [family])).rows;
    if (rows.length > 100) fail(409, "LIMIT", "La biblioteca supera el límite.");
    return { routines: rows satisfies StoredRoutine[] };
  }
  if (url.search) return invalid();
  const action = input.action;
  if (!["create","revise","rename","duplicate"].includes(String(action))) return invalid();
  const id = storageId(input.id), op = storageId(input.operationId);
  // Serialize family writes, including first insertion and the library limit.
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", ["timer-node-family:" + family]);
  let name: string, nodes: ReturnType<typeof parseRoutineNodes>, expected: number;
  if (action === "create") {
    onlyKeys(input, ["action","id","operationId","name","nodes"]);
    name = routineName(input.name); nodes = parseRoutineNodes(input.nodes); expected = 0;
  } else if (action === "duplicate") {
    onlyKeys(input, ["action","id","operationId","sourceId","sourceVersion","name"]);
    const source = await routineVersion(tx, family, storageId(input.sourceId), storageVersion(input.sourceVersion));
    name = routineName(input.name); nodes = parseRoutineNodes(source.nodes); expected = 0;
  } else {
    onlyKeys(input, action === "rename" ? ["action","id","operationId","version","name"] :
      ["action","id","operationId","version","name","nodes"]);
    expected = storageVersion(input.version);
    const previous = await routineVersion(tx, family, id, expected);
    name = routineName(input.name); nodes = action === "rename" ? previous.nodes : parseRoutineNodes(input.nodes);
  }
  if (Buffer.byteLength(JSON.stringify(nodes)) > ROUTINE_BYTES) return invalid();
  const replay = (await tx.query("SELECT routine_id,version,name,nodes FROM training_timer_node_versions WHERE family_id=$1 AND operation_id=$2", [family, op])).rows[0];
  if (replay) {
    if (replay.routine_id !== id || replay.version !== expected + 1 || replay.name !== name || !isDeepStrictEqual(replay.nodes, nodes))
      fail(409, "OPERATION_CONFLICT", "Este intento ya se usó con otros datos.");
    return { id, version: replay.version, name, replayed: true };
  }
  if (!expected) {
    const count = Number((await tx.query("SELECT count(*) FROM training_timer_node_routines WHERE family_id=$1", [family])).rows[0].count);
    if (count >= 100) fail(409, "LIMIT", "La biblioteca admite hasta 100 rutinas.");
    const inserted = await tx.query("INSERT INTO training_timer_node_routines(id,family_id,version) VALUES($1,$2,1) ON CONFLICT DO NOTHING RETURNING id", [id, family]);
    if (!inserted.rowCount) fail(409, "VERSION_CONFLICT", "La identidad de la rutina ya existe.");
  } else {
    const updated = await tx.query("UPDATE training_timer_node_routines SET version=version+1,updated_at=clock_timestamp() WHERE id=$1 AND family_id=$2 AND version=$3 RETURNING id", [id, family, expected]);
    if (!updated.rowCount) fail(409, "VERSION_CONFLICT", "La rutina cambió. Conservá tu edición y revisá la versión actual.");
  }
  await tx.query("INSERT INTO training_timer_node_versions(routine_id,family_id,version,name,nodes,operation_id) VALUES($1,$2,$3,$4,$5::jsonb,$6)",
    [id, family, expected + 1, name, JSON.stringify(nodes), op]);
  return { id, version: expected + 1, name, replayed: false };
}
async function archiveFinished(tx: PoolClient, family: string, member: string, value: CheckpointInput) {
  if (value.run.status !== "finished") return;
  await tx.query(`INSERT INTO training_timer_node_sessions(id,owner_member_id,family_id,checkpoint)
    VALUES($1,$2,$3,$4::jsonb) ON CONFLICT DO NOTHING`, [value.sessionId, member, family, JSON.stringify(value)]);
  const saved = (await tx.query("SELECT checkpoint FROM training_timer_node_sessions WHERE id=$1 AND owner_member_id=$2 AND family_id=$3",
    [value.sessionId, member, family])).rows[0];
  if (!saved || !isDeepStrictEqual(saved.checkpoint, value))
    fail(409, "SESSION_CONFLICT", "La sesión finalizada ya existe con otros datos.");
}
async function checkpoint(tx: PoolClient, family: string, member: string, input: Record<string, unknown> | null) {
  const args = [member, family];
  const read = async () => (await tx.query(`SELECT checkpoint,version,updated_at,
    (holder_id IS NOT NULL AND lease_until>clock_timestamp()) AS busy, holder_id FROM training_timer_node_checkpoints
    WHERE owner_member_id=$1 AND family_id=$2`, args)).rows[0];
  if (!input) return { checkpoint: checkpointRow(await read()) };
  await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", ["timer-node-session:" + family + ":" + member]);
  const action = input.action, holder = storageId(input.holderId), version = storageVersion(input.version, true);
  const old = await read();
  if (action === "create") {
    onlyKeys(input, ["action","holderId","version","checkpoint"]);
    const value = parseCheckpoint(input.checkpoint);
    if (version !== 0) return invalid();
    if (old) {
      if (old.holder_id === holder && isDeepStrictEqual(old.checkpoint, value))
        return { checkpoint: checkpointRow(old) };
      fail(409, "SESSION_EXISTS", "Ya hay una sesión recuperable. Recuperala o descartala primero.");
    }
    if (value.source) await routineVersion(tx, family, value.source.id, value.source.version);
    if ((await tx.query("SELECT id FROM training_timer_node_sessions WHERE id=$1", [value.sessionId])).rowCount)
      fail(409, "SESSION_CONFLICT", "Esta sesión ya finalizó.");
    await archiveFinished(tx, family, member, value);
    await tx.query(`INSERT INTO training_timer_node_checkpoints(owner_member_id,family_id,session_id,version,checkpoint,holder_id,lease_until)
      VALUES($1,$2,$3,1,$4::jsonb,$5,clock_timestamp()+interval '30 seconds')`,
    [member, family, value.sessionId, JSON.stringify(value), holder]);
  } else {
    if (!old) fail(404, "NOT_FOUND", "La sesión ya no está disponible.");
    if (old.version !== version) fail(409, "VERSION_CONFLICT", "La sesión cambió en otro dispositivo.");
    if (action === "claim") {
      onlyKeys(input, ["action","holderId","version"]);
      if (old.busy && old.holder_id !== holder) fail(409, "SESSION_BUSY", "La sesión está abierta en otro dispositivo. Esperá unos segundos.");
      await tx.query(`UPDATE training_timer_node_checkpoints SET holder_id=$3,lease_until=clock_timestamp()+interval '${LEASE_SECONDS} seconds',
        version=version+1 WHERE owner_member_id=$1 AND family_id=$2`, [...args, holder]);
    } else {
      if (!old.busy || old.holder_id !== holder) fail(409, "SESSION_BUSY", "Se perdió el control de esta sesión.");
      if (action === "save") {
        onlyKeys(input, ["action","holderId","version","checkpoint"]);
        const value = parseCheckpoint(input.checkpoint);
        if (value.sessionId !== old.checkpoint.sessionId || !isDeepStrictEqual(value.source, old.checkpoint.source))
          fail(409, "SESSION_CONFLICT", "La identidad de la sesión cambió.");
        if (value.run.elapsedMs < old.checkpoint.run.elapsedMs) fail(409, "SESSION_CONFLICT", "El progreso retrocedió.");
        if (old.checkpoint.run.status === "finished" && !isDeepStrictEqual(old.checkpoint, value))
          fail(409, "SESSION_CONFLICT", "Una sesión finalizada es inmutable.");
        await archiveFinished(tx, family, member, value);
        await tx.query(`UPDATE training_timer_node_checkpoints SET checkpoint=$3::jsonb,version=version+1,
          updated_at=clock_timestamp(),lease_until=clock_timestamp()+interval '30 seconds' WHERE owner_member_id=$1 AND family_id=$2`,
        [...args, JSON.stringify(value)]);
      } else if (action === "release" || action === "discard") {
        onlyKeys(input, ["action","holderId","version"]);
        if (action === "discard") await tx.query("DELETE FROM training_timer_node_checkpoints WHERE owner_member_id=$1 AND family_id=$2", args);
        else await tx.query("UPDATE training_timer_node_checkpoints SET holder_id=NULL,lease_until=NULL,version=version+1 WHERE owner_member_id=$1 AND family_id=$2", args);
      } else return invalid();
    }
  }
  return { checkpoint: checkpointRow(await read()) };
}
export async function timerNodeRequest(request: Request, kind: "routines" | "checkpoint") {
  if (!trainingTimerNodeStorageEnabled()) return trainingUnavailable();
  let tx: PoolClient | undefined;
  try {
    const actor = await actorFor(request), scope = request.headers.get("x-timer-scope");
    if (scope !== navigationKey(actor.familyId, actor.memberId)) fail(403, "NO_ACCESS", "El perfil cambió. Volvé a abrir el temporizador.");
    const write = request.method !== "GET";
    if (write) {
      const origin = request.headers.get("origin");
      if (origin && origin !== new URL(request.url).origin) fail(403, "NO_ACCESS", "Origen no permitido.");
      if (!trainingDiaryEnabled()) fail(503, "READ_ONLY", "El modo de consulta no permite guardar cambios.");
    }
    const input = write ? await body(request) : null;
    tx = await getPool().connect();
    await tx.query(write ? "BEGIN" : "BEGIN ISOLATION LEVEL REPEATABLE READ");
    await activeActor(tx, actor);
    let result;
    if (kind === "routines") result = await routines(tx, actor.familyId, input, new URL(request.url));
    else {
      if (new URL(request.url).search) return invalid();
      result = await checkpoint(tx, actor.familyId, actor.memberId, input);
    }
    await tx.query("COMMIT");
    return response(result);
  } catch (error) {
    if (tx) await tx.query("ROLLBACK");
    return errorResponse(error);
  } finally { tx?.release(); }
}
