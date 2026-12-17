import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { getPool } from "@/db";
import { navigationKey } from "@/lib/navigation/storage";
import { trainingEnabled, trainingHiitEnabled, trainingDiaryEnabled, trainingRoutineLibraryEnabled } from "./config";
import { actorFor, activeActor, errorResponse, fail, response, trainingUnavailable } from "./server";
import { identifier, integer, object, onlyKeys, TrainingValidationError } from "./rules";
import { canonicalTimerConfig, completeTimerConfig, savedTimerName, timerDraftConfig, timerSource, TIMER_BODY_BYTES, TIMER_SCHEMA_VERSION, type TimerDraft, type SavedTimer, type RecentTimer } from "./timer-config";

async function readBody(request: Request) {
  if (Number(request.headers.get("content-length")) > TIMER_BODY_BYTES) fail(413, "TOO_LARGE", "El formulario supera 64 KiB.");
  if (!request.body) throw new TrainingValidationError("Formulario vacío.");
  const reader = request.body.getReader(), chunks: Uint8Array[] = []; let size = 0;
  try { for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength; if (size > TIMER_BODY_BYTES) { await reader.cancel(); fail(413, "TOO_LARGE", "El formulario supera 64 KiB."); } chunks.push(value); } }
  finally { reader.releaseLock(); }
  try { return object(JSON.parse(Buffer.concat(chunks).toString("utf8"))); } catch { throw new TrainingValidationError("Formulario inválido."); }
}
async function state(tx: PoolClient, member: string, family: string) {
  const args = [member, family];
  const preferences = (await tx.query("SELECT mode,sound FROM training_timer_preferences WHERE owner_member_id=$1 AND family_id=$2", args)).rows[0] ?? { mode: "hiit", sound: true };
  const draft = (await tx.query<TimerDraft>('SELECT config,source_saved AS "sourceSaved",version FROM training_timer_drafts WHERE owner_member_id=$1 AND family_id=$2', args)).rows[0] ?? null;
  const saved = (await tx.query<SavedTimer>('SELECT id,name,config,version,updated_at AS "updatedAt" FROM training_timer_saved s WHERE owner_member_id=$1 AND family_id=$2 AND NOT EXISTS(SELECT 1 FROM training_unified_timer_library r WHERE r.legacy_timer_id=s.id AND r.unified) ORDER BY updated_at DESC,id DESC', args)).rows;
  const recent = (await tx.query<RecentTimer>('SELECT id,config,schema_version AS "schemaVersion",fingerprint,used_at AS "usedAt" FROM training_timer_recent WHERE owner_member_id=$1 AND family_id=$2 ORDER BY used_at DESC,id DESC', args)).rows;
  return { preferences, draft, saved, recent };
}
export async function timerRequest(request: Request) {
  if (!trainingEnabled() || !trainingHiitEnabled()) return trainingUnavailable();
  let tx: PoolClient | undefined;
  try {
    const actor = await actorFor(request);
    const expectedScope = request.headers.get("x-timer-scope");
    if (expectedScope && expectedScope !== navigationKey(actor.familyId, actor.memberId)) fail(403, "NO_ACCESS", "El perfil cambió. Volvé a abrir el temporizador.");
    if (new URL(request.url).search) throw new TrainingValidationError("Filtros no permitidos.");
    const write = request.method !== "GET";
    if (write) { const origin = request.headers.get("origin"); if (origin && origin !== new URL(request.url).origin) fail(403, "NO_ACCESS", "Origen no permitido."); }
    const body = write ? await readBody(request) : null;
    tx = await getPool().connect(); await tx.query(write ? "BEGIN ISOLATION LEVEL READ COMMITTED" : "BEGIN ISOLATION LEVEL REPEATABLE READ"); await activeActor(tx, actor);
    if (write && !trainingDiaryEnabled()) fail(503, "DIARY_READ_ONLY", "Modo de consulta: los cambios son temporales.");
    const member = actor.memberId, family = actor.familyId, args = [member, family];
    let item: SavedTimer | null = null, replayed = false;
    if (body) {
      if (typeof body.action !== "string") throw new TrainingValidationError("Acción inválida.");
      // All timer writes use one per-profile transaction lock; it also protects first insert and capacity.
      await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`training-timer:${family}:${member}`]);
      if (body.action === "preferences") {
        onlyKeys(body, ["action", "mode", "sound"]);
        if (body.mode !== undefined && (typeof body.mode !== "string" || !["hiit", "blocks", "strength"].includes(body.mode))) throw new TrainingValidationError("Modo inválido.");
        if (body.sound !== undefined && typeof body.sound !== "boolean") throw new TrainingValidationError("Sonido inválido.");
        await tx.query(`INSERT INTO training_timer_preferences(owner_member_id,family_id,mode,sound) VALUES($1,$2,COALESCE($3,'hiit'),COALESCE($4,true)) ON CONFLICT(owner_member_id) DO UPDATE SET mode=COALESCE($3,training_timer_preferences.mode),sound=COALESCE($4,training_timer_preferences.sound)`, [...args, body.mode ?? null, body.sound ?? null]);
      } else if (body.action === "draft") {
        onlyKeys(body, ["action", "config", "sourceSaved", "version"]);
        const config = timerDraftConfig(body.config), source = timerSource(body.sourceSaved), version = integer(body.version, "Versión", 2147483646, 0);
        const result = version === 0
          ? await tx.query("INSERT INTO training_timer_drafts(owner_member_id,family_id,config,source_saved) VALUES($1,$2,$3,$4) ON CONFLICT(owner_member_id) DO NOTHING RETURNING version", [...args, JSON.stringify(config), JSON.stringify(source)])
          : await tx.query("UPDATE training_timer_drafts SET config=$3,source_saved=$4,version=version+1 WHERE owner_member_id=$1 AND family_id=$2 AND version=$5 RETURNING version", [...args, JSON.stringify(config), JSON.stringify(source), version]);
        if (!result.rowCount) fail(409, "VERSION_CONFLICT", "El borrador cambió en otro dispositivo. Conservamos tu copia.");
      } else if (body.action === "use") {
        onlyKeys(body, ["action", "operationId", "config"]);
        const operation = identifier(body.operationId), config = completeTimerConfig(body.config), fingerprint = createHash("sha256").update(canonicalTimerConfig(config)).digest("hex");
        await tx.query("DELETE FROM training_timer_operations WHERE owner_member_id=$1 AND family_id=$2 AND accepted_at<=clock_timestamp()-interval '7 days'", args);
        const previous = (await tx.query("SELECT fingerprint FROM training_timer_operations WHERE owner_member_id=$1 AND family_id=$2 AND operation_id=$3", [...args, operation])).rows[0];
        if (previous) { if (previous.fingerprint !== fingerprint) fail(409, "OPERATION_CONFLICT", "Este inicio ya se registró con otro temporizador."); replayed = true; }
        else {
          const accepted = (await tx.query("INSERT INTO training_timer_operations(owner_member_id,family_id,operation_id,fingerprint,accepted_at) VALUES($1,$2,$3,$4,clock_timestamp()) RETURNING accepted_at", [...args, operation, fingerprint])).rows[0].accepted_at;
          await tx.query("INSERT INTO training_timer_recent(owner_member_id,family_id,config,schema_version,fingerprint,used_at) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(owner_member_id,fingerprint) DO UPDATE SET used_at=EXCLUDED.used_at,config=EXCLUDED.config", [...args, JSON.stringify(config), TIMER_SCHEMA_VERSION, fingerprint, accepted]);
          await tx.query("DELETE FROM training_timer_recent WHERE owner_member_id=$1 AND family_id=$2 AND id NOT IN (SELECT id FROM training_timer_recent WHERE owner_member_id=$1 AND family_id=$2 ORDER BY used_at DESC,id DESC LIMIT 10)", args);
        }
      } else if (body.action === "create") {
        onlyKeys(body, ["action", "name", "config"]);
        const name = savedTimerName(body.name), config = completeTimerConfig(body.config);
        const count = (await tx.query("SELECT count(*)::int AS count FROM training_timer_saved WHERE owner_member_id=$1 AND family_id=$2", args)).rows[0].count;
        if (count >= 100) fail(409, "SAVED_TIMER_LIMIT_REACHED", "Llegaste a 100 guardados. Eliminá uno para guardar otro.");
        item = (await tx.query<SavedTimer>('INSERT INTO training_timer_saved(owner_member_id,family_id,name,config) VALUES($1,$2,$3,$4) RETURNING id,name,config,version,updated_at AS "updatedAt"', [...args, name, JSON.stringify(config)])).rows[0];
      } else if (["update", "rename", "delete"].includes(String(body.action))) {
        onlyKeys(body, body.action === "update" ? ["action", "id", "version", "config"] : body.action === "rename" ? ["action", "id", "version", "name"] : ["action", "id", "version"]);
        const id = identifier(body.id), version = integer(body.version, "Versión", 2147483646);
        const old = (await tx.query("SELECT version FROM training_timer_saved WHERE owner_member_id=$1 AND family_id=$2 AND id=$3", [...args, id])).rows[0];
        if (!old) fail(404, "SAVED_TIMER_NOT_FOUND", "Este guardado fue eliminado.");
        if (old.version !== version) fail(409, "VERSION_CONFLICT", "Este guardado cambió en otro dispositivo. Conservamos tu copia.");
        if (body.action === "delete") await tx.query("DELETE FROM training_timer_saved WHERE owner_member_id=$1 AND family_id=$2 AND id=$3", [...args, id]);
        else {
          const field = body.action === "rename" ? "name" : "config";
          const value = field === "name" ? savedTimerName(body.name) : JSON.stringify(completeTimerConfig(body.config));
          item = (await tx.query<SavedTimer>(`UPDATE training_timer_saved SET ${field}=$4,version=version+1,updated_at=clock_timestamp() WHERE owner_member_id=$1 AND family_id=$2 AND id=$3 RETURNING id,name,config,version,updated_at AS "updatedAt"`, [...args, id, value])).rows[0];
        }
      } else throw new TrainingValidationError("Acción inválida.");
    }
    const result = await state(tx, member, family);
    await tx.query("COMMIT");
    return response({ ...result, scope: navigationKey(family, member), writable: trainingDiaryEnabled(), routineLibrary: trainingRoutineLibraryEnabled(), item, replayed });
  } catch (error) { if (tx) await tx.query("ROLLBACK"); return errorResponse(error); }
  finally { tx?.release(); }
}
