import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { getPool } from "@/db";
import { navigationKey } from "@/lib/navigation/storage";
import { actorFor, activeActor, errorResponse, fail, readTrainingBody, response, trainingUnavailable } from "./server";
import { trainingEnabled, trainingHiitEnabled, trainingDiaryEnabled, trainingRoutineLibraryEnabled, trainingRoutineEditorEnabled, trainingUnifiedTimerEnabled } from "./config";
import { identifier, integer, onlyKeys, todayInZone, TrainingValidationError } from "./rules";
import { diaryDate, diaryContent } from "./diary";
import { ROUTINE_EXERCISES, strengthRoutine } from "./routine-template";
import { generateRoutinePhases } from "./routine-timer";
import { unifiedConfig, legacyTimerConfig } from "./unified-timer";
import { libraryConfig, libraryExercise, libraryId, personalNotes, routineSelections, selectionKey, type PersonalRoutineNote, type RoutineRegistration } from "./routine-library";

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`;
  return JSON.stringify(value);
}
function hash(value: unknown) { return createHash("sha256").update(canonical(value)).digest("hex"); }
async function state(tx: PoolClient, member: string, family: string, unified = false) {
  const libraryTable = unified ? "training_unified_timer_library" : "training_routine_library";
  const notesTable = unified ? "training_unified_timer_notes" : "training_routine_notes";
  const draftTable = unified ? "training_unified_timer_drafts" : "training_routine_drafts";
  const routines = (await tx.query(`SELECT id,config,version,deleted_at AS "deletedAt",CASE WHEN owner_member_id IS NULL THEN 'family' ELSE 'personal' END AS visibility FROM ${libraryTable} WHERE family_id=$1 AND (owner_member_id IS NULL OR owner_member_id=$2) AND ($3 OR NOT EXISTS (SELECT 1 FROM training_unified_timer_library u WHERE u.id=${libraryTable}.id AND u.family_id=${libraryTable}.family_id AND u.unified)) ORDER BY updated_at DESC,id`, [family, member, unified])).rows;
  const exercises = (await tx.query('SELECT id,exercise,version,deleted_at AS "deletedAt" FROM training_exercise_library WHERE family_id=$1 ORDER BY exercise->>\'name\',id', [family])).rows;
  const notes = (await tx.query(`SELECT n.routine_id AS "routineId",n.notes,n.version FROM ${notesTable} n JOIN ${libraryTable} r ON r.id=n.routine_id AND r.family_id=n.family_id WHERE n.owner_member_id=$1 AND n.family_id=$2 AND (r.owner_member_id IS NULL OR r.owner_member_id=$1)`, [member, family])).rows;
  const draft = (await tx.query(`SELECT config,source_id AS "sourceId",source_version AS "sourceVersion",version FROM ${draftTable} WHERE owner_member_id=$1 AND family_id=$2 AND cleared_at IS NULL`, [member, family])).rows[0] ?? null;
  // Recents never expose another member's frozen notes. Every session remains available by its own UUID.
  const recent = (await tx.query('SELECT id,config,created_at AS "createdAt" FROM training_routine_sessions WHERE owner_member_id=$1 AND family_id=$2 ORDER BY created_at DESC,id DESC LIMIT 10', [member, family])).rows;
  const blocks = unified ? (await tx.query(`SELECT id,config,version,deleted_at AS "deletedAt",CASE WHEN owner_member_id IS NULL THEN 'family' ELSE 'personal' END AS visibility FROM training_timer_blocks WHERE family_id=$1 AND (owner_member_id IS NULL OR owner_member_id=$2) ORDER BY updated_at DESC,id`, [family,member])).rows : [];
  const legacyDrafts = unified ? [
    ...(await tx.query('SELECT config,source_id AS "sourceId",source_version AS "sourceVersion",version FROM training_routine_drafts WHERE owner_member_id=$1 AND family_id=$2 AND cleared_at IS NULL',[member,family])).rows.map(d => ({...d,kind:"routine",label:"Borrador de rutinas"})),
    ...(await tx.query('SELECT config,version FROM training_timer_drafts WHERE owner_member_id=$1 AND family_id=$2',[member,family])).rows.map(d => ({config:legacyTimerConfig(d.config,`draft-${member}`,"Borrador del temporizador"),sourceId:null,sourceVersion:null,version:d.version,kind:"timer",label:"Borrador del temporizador"}))
  ] : [];
  const legacyRecent = unified ? (await tx.query('SELECT id,config,used_at AS "createdAt" FROM training_timer_recent WHERE owner_member_id=$1 AND family_id=$2 ORDER BY used_at DESC LIMIT 10',[member,family])).rows.map(r => ({...r,config:legacyTimerConfig(r.config,`recent-${r.id}`,"Temporizador reciente")})) : [];
  return { routines, exercises, notes, draft, recent:[...recent,...legacyRecent].sort((a,b) => new Date(b.createdAt).getTime()-new Date(a.createdAt).getTime()).slice(0,10), blocks, legacyDrafts };
}
export async function routineLibraryRequest(request: Request, unified = false) {
  if (!trainingEnabled() || !trainingHiitEnabled() || !(unified ? trainingUnifiedTimerEnabled() : trainingRoutineLibraryEnabled())) return trainingUnavailable();
  let tx: PoolClient | undefined;
  try {
    const actor = await actorFor(request), scope = navigationKey(actor.familyId, actor.memberId);
    if (request.headers.get("x-timer-scope") !== scope) fail(403, "NO_ACCESS", "El perfil cambió. Volvé a abrir el temporizador.");
    const write = request.method === "POST", url = new URL(request.url);
    if (url.search) throw new TrainingValidationError("Filtros no permitidos.");
    if (write && request.headers.has("origin") && request.headers.get("origin") !== url.origin) fail(403, "NO_ACCESS", "Origen no permitido.");
    const body = write ? await readTrainingBody(request) : null;
    tx = await getPool().connect(); await tx.query(write ? "BEGIN" : "BEGIN ISOLATION LEVEL REPEATABLE READ"); await activeActor(tx, actor);
    const family = actor.familyId, member = actor.memberId;
    if (unified) await tx.query("SELECT set_config('family.training_timer_v3','on',true)");
    const sessionSource = unified ? "unified_source_id" : "source_id";
    if (write && body?.action !== "session" && !trainingDiaryEnabled()) fail(503, "DIARY_READ_ONLY", "Modo de consulta: no se pueden guardar cambios.");
    const parseConfig = unified ? unifiedConfig : libraryConfig;
    const libraryTable = unified ? "training_unified_timer_library" : "training_routine_library";
    const notesTable = unified ? "training_unified_timer_notes" : "training_routine_notes";
    const draftTable = unified ? "training_unified_timer_drafts" : "training_routine_drafts";
    let item: unknown = null;
    let operation: string | null = null, operationHash = "", replayed = false;
    const visibility = body?.visibility;
    if (visibility !== undefined && (!unified || visibility !== "personal" && visibility !== "family")) throw new TrainingValidationError("Visibilidad inválida.");
    if (body) {
      // One family lock gives deterministic ordering for library, notes, initial load and capacity races.
      await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`training-routine-library:${family}`]);
      if (unified && body.action !== "session") {
        operation = identifier(body.operationId); operationHash = hash(body);
        const oldOperation = (await tx.query("SELECT fingerprint FROM training_unified_timer_operations WHERE owner_member_id=$1 AND family_id=$2 AND operation_id=$3",[member,family,operation])).rows[0];
        if (oldOperation) { if (oldOperation.fingerprint !== operationHash) fail(409,"OPERATION_CONFLICT","El intento ya contiene otros datos."); replayed = true; }
      }
      const action = body.action;
      const source = action === "saveRoutine" ? (body.config as {id?:string})?.id : action === "notes" ? body.routineId : action === "copyRoutine" || action === "start" || action === "draft" ? body.sourceId : (action === "delete" || action === "restore") && body.kind === "routine" ? body.id : null;
      if (typeof source === "string") {
        const original = (await tx.query(`SELECT owner_member_id,unified FROM training_unified_timer_library WHERE family_id=$1 AND id=$2`,[family,source])).rows[0];
        if (original && original.owner_member_id !== null && original.owner_member_id !== member) fail(404,"NOT_FOUND","No encontramos el temporizador.");
        if (original && !unified && (original.owner_member_id !== null || original.unified)) fail(409,"CLIENT_UPDATE_REQUIRED","Abrí la nueva biblioteca de temporizadores.");
      }
      delete body.operationId;
      if (!replayed) {
      if (unified && (action === "saveBlock" || action === "deleteBlock" || action === "restoreBlock")) {
        onlyKeys(body,action === "saveBlock" ? ["action","config","version","visibility"] : ["action","id","version"]);
        const config = action === "saveBlock" ? parseConfig(body.config) : null, id = config?.id ?? libraryId(body.id), version = integer(body.version,"Versión",2147483646,0);
        if (config && (config.warmup || config.cooldown || config.circuits.length !== 1)) throw new TrainingValidationError("Guardá un único bloque.");
        const old = (await tx.query("SELECT version,owner_member_id,deleted_at FROM training_timer_blocks WHERE id=$1 AND family_id=$2",[id,family])).rows[0];
        if (old && old.owner_member_id !== null && old.owner_member_id !== member) fail(404,"NOT_FOUND","No encontramos el bloque.");
        if (old && (old.version !== version || action === "saveBlock" && old.deleted_at)) fail(409,"VERSION_CONFLICT","El bloque cambió. Tu copia se conserva.");
        if (config) {
          if (old && (old.owner_member_id === null ? "family" : "personal") !== visibility) throw new TrainingValidationError("Guardá una copia para cambiar la visibilidad.");
          if (old) await tx.query("UPDATE training_timer_blocks SET config=$3,version=version+1,updated_at=clock_timestamp() WHERE id=$1 AND family_id=$2",[id,family,config]);
          else { if (version) fail(404,"NOT_FOUND","No encontramos el bloque."); if (Number((await tx.query("SELECT count(*) FROM training_timer_blocks WHERE family_id=$1",[family])).rows[0].count)>=500) fail(409,"LIBRARY_LIMIT","La biblioteca de bloques está completa."); await tx.query("INSERT INTO training_timer_blocks(id,family_id,owner_member_id,config) VALUES($1,$2,$3,$4)",[id,family,visibility === "family" ? null : member,config]); }
        } else { if (!old) fail(404,"NOT_FOUND","No encontramos el bloque."); await tx.query(`UPDATE training_timer_blocks SET deleted_at=${action === "deleteBlock" ? "clock_timestamp()" : "NULL"},version=version+1,updated_at=clock_timestamp() WHERE id=$1 AND family_id=$2`,[id,family]); }
      } else if (action === "initialize") {
        onlyKeys(body, ["action"]);
        for (const exercise of ROUTINE_EXERCISES) await tx.query("INSERT INTO training_exercise_library(id,family_id,exercise,creation_hash) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING", [exercise.id, family, exercise, hash(exercise)]);
        const config = strengthRoutine();
        await tx.query(`INSERT INTO ${libraryTable}(id,family_id,config,creation_hash) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`, [config.id, family, config, hash(config)]);
      } else if (action === "saveRoutine" || action === "saveExercise") {
        onlyKeys(body, ["action", "version", ...(action === "saveRoutine" ? ["config", "draftVersion", ...(unified ? ["visibility"] : [])] : ["exercise"])]);
        if (body.draftVersion !== undefined) {
          const draftVersion = integer(body.draftVersion, "Versión del borrador", 2147483646);
          const ownedDraft = (await tx.query(`SELECT version FROM ${draftTable} WHERE owner_member_id=$1 AND family_id=$2 AND cleared_at IS NULL`, [member, family])).rows[0];
          if (ownedDraft?.version !== draftVersion) fail(409, "DRAFT_CONFLICT", "El borrador cambió en otro dispositivo. Conservamos tu copia.");
        }
        const routine = action === "saveRoutine", value = routine ? parseConfig(body.config) : libraryExercise(body.exercise);
        const version = integer(body.version, "Versión", 2147483646, 0), table = routine ? libraryTable : "training_exercise_library", column = routine ? "config" : "exercise";
        const old = (await tx.query(`SELECT version,deleted_at,creation_hash FROM ${table} WHERE id=$1 AND family_id=$2`, [value.id, family])).rows[0];
        if (version === 0 && old?.creation_hash === hash(value)) { /* Idempotent retry never overwrites newer edits or restores deletion. */ }
        else {
          if (old && (old.version !== version || old.deleted_at)) fail(409, "VERSION_CONFLICT", "Cambió en otro dispositivo o fue eliminado. Conservamos tu copia.");
          if (!old && version !== 0) fail(404, "NOT_FOUND", "No encontramos el original.");
          if (!routine) {
            const exercise = libraryExercise(body.exercise);
            const alternatives = (await tx.query("SELECT id FROM training_exercise_library WHERE family_id=$1 AND id=ANY($2::text[]) AND deleted_at IS NULL", [family, exercise.alternativeIds])).rows;
            if (alternatives.length !== exercise.alternativeIds.length) throw new TrainingValidationError("Las alternativas deben existir en el catálogo familiar activo.");
          }
          if (old) await tx.query(`UPDATE ${table} SET ${column}=$3,version=version+1,updated_at=clock_timestamp() WHERE id=$1 AND family_id=$2`, [value.id, family, value]);
          else {
            const count = Number((await tx.query(`SELECT count(*) FROM ${table} WHERE family_id=$1`, [family])).rows[0].count);
            if (count >= (routine ? 100 : 500)) fail(409, "LIBRARY_LIMIT", "La biblioteca alcanzó su límite.");
            await tx.query(`INSERT INTO ${table}(id,family_id,${column},creation_hash) VALUES($1,$2,$3,$4)`, [value.id, family, value, hash(value)]);
          }
        }
        if (unified && routine) {
          const current = (await tx.query(`SELECT owner_member_id FROM ${libraryTable} WHERE id=$1 AND family_id=$2`,[value.id,family])).rows[0];
          if (old && (current.owner_member_id === null ? "family" : "personal") !== visibility) throw new TrainingValidationError("Guardá una copia para cambiar la visibilidad.");
          await tx.query(`UPDATE ${libraryTable} SET owner_member_id=$3,unified=true WHERE id=$1 AND family_id=$2`,[value.id,family,visibility === "family" ? null : member]);
        }
        if (body.draftVersion !== undefined) await tx.query(`UPDATE ${draftTable} SET cleared_at=clock_timestamp(),version=version+1 WHERE owner_member_id=$1 AND family_id=$2 AND version=$3 AND cleared_at IS NULL`, [member, family, body.draftVersion]);
      } else if (action === "copyRoutine") {
        onlyKeys(body, ["action", "sourceId", "id", "version"]);
        const id = libraryId(body.id), source = libraryId(body.sourceId), version = integer(body.version, "Versión", 2147483646);
        const old = (await tx.query(`SELECT config,version FROM ${libraryTable} WHERE id=$1 AND family_id=$2 AND deleted_at IS NULL`, [source, family])).rows[0];
        if (!old) fail(404, "NOT_FOUND", "No encontramos la rutina.");
        if (old.version !== version) fail(409, "VERSION_CONFLICT", "La rutina cambió. Revisala antes de copiar.");
        const config = { ...old.config, id, name: `Copia · ${old.config.name}`.slice(0, 120) };
        if (id === source) throw new TrainingValidationError("La copia necesita otra identidad.");
        const previous = (await tx.query(`SELECT creation_hash FROM ${libraryTable} WHERE id=$1 AND family_id=$2`, [id, family])).rows[0];
        if (previous && previous.creation_hash !== hash(config)) fail(409, "VERSION_CONFLICT", "La identidad de copia ya existe.");
        if (!previous) {
          if (Number((await tx.query(`SELECT count(*) FROM ${libraryTable} WHERE family_id=$1`, [family])).rows[0].count) >= 100) fail(409, "LIBRARY_LIMIT", "La biblioteca alcanzó su límite.");
          await tx.query(`INSERT INTO ${libraryTable}(id,family_id,config,creation_hash) VALUES($1,$2,$3,$4)`, [id, family, config, hash(config)]);
        }
        if (unified) await tx.query(`UPDATE ${libraryTable} SET owner_member_id=(SELECT owner_member_id FROM ${libraryTable} WHERE id=$3 AND family_id=$2),unified=true WHERE id=$1 AND family_id=$2`,[id,family,source]);
        // Never copy notes, even for the same owner. IDs for selections remain stable within the new routine.
      } else if (action === "delete" || action === "restore") {
        onlyKeys(body, ["action", "kind", "id", "version"]);
        if (body.kind !== "routine" && body.kind !== "exercise") throw new TrainingValidationError("Tipo inválido.");
        const table = body.kind === "routine" ? libraryTable : "training_exercise_library";
        const result = await tx.query(`UPDATE ${table} SET deleted_at=${action === "delete" ? "clock_timestamp()" : "NULL"},version=version+1,updated_at=clock_timestamp() WHERE id=$1 AND family_id=$2 AND version=$3 RETURNING id`, [libraryId(body.id), family, integer(body.version, "Versión", 2147483646)]);
        if (!result.rowCount) fail(409, "VERSION_CONFLICT", "El registro cambió. Actualizá la biblioteca.");
        if (unified && body.kind === "routine") await tx.query(`UPDATE ${libraryTable} SET unified=true WHERE id=$1 AND family_id=$2`,[body.id,family]);
      } else if (action === "notes") {
        onlyKeys(body, ["action", "routineId", "version", "notes"]);
        const id = libraryId(body.routineId), version = integer(body.version, "Versión", 2147483646, 0);
        const routine = (await tx.query(`SELECT config FROM ${libraryTable} WHERE id=$1 AND family_id=$2 AND deleted_at IS NULL`, [id, family])).rows[0];
        if (!routine) fail(404, "NOT_FOUND", "No encontramos la rutina.");
        const notes = personalNotes(body.notes, routine.config);
        const result = version === 0 ? await tx.query(`INSERT INTO ${notesTable}(owner_member_id,family_id,routine_id,notes) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT DO NOTHING RETURNING version`, [member, family, id, JSON.stringify(notes)]) : await tx.query(`UPDATE ${notesTable} SET notes=$4::jsonb,version=version+1 WHERE owner_member_id=$1 AND family_id=$2 AND routine_id=$3 AND version=$5 RETURNING version`, [member, family, id, JSON.stringify(notes), version]);
        if (!result.rowCount) fail(409, "VERSION_CONFLICT", "Tus notas cambiaron en otro dispositivo. Conservamos tu copia.");
        if (unified) await tx.query("UPDATE training_unified_timer_notes SET unified=true WHERE owner_member_id=$1 AND family_id=$2 AND routine_id=$3",[member,family,id]);
      } else if (action === "draft") {
        onlyKeys(body, ["action", "config", "sourceId", "sourceVersion", "version"]);
        const config = parseConfig(body.config, false), source = body.sourceId === null ? null : libraryId(body.sourceId), version = integer(body.version, "Versión", 2147483646, 0);
        const sourceVersion = body.sourceVersion == null ? null : integer(body.sourceVersion, "Versión del original", 2147483646);
        if (source === null && sourceVersion !== null) throw new TrainingValidationError("Un borrador nuevo no tiene versión de original.");
        const result = version === 0 ? await tx.query(`INSERT INTO ${draftTable}(owner_member_id,family_id,config,source_id,source_version) VALUES($1,$2,$3,$4,$5) ON CONFLICT(owner_member_id) DO UPDATE SET config=EXCLUDED.config,source_id=EXCLUDED.source_id,source_version=EXCLUDED.source_version,cleared_at=NULL,version=${draftTable}.version+1 WHERE ${draftTable}.family_id=$2 AND ${draftTable}.cleared_at IS NOT NULL RETURNING version`, [member, family, config, source, sourceVersion]) : await tx.query(`UPDATE ${draftTable} SET config=$3,source_id=$4,source_version=$6,version=version+1 WHERE owner_member_id=$1 AND family_id=$2 AND version=$5 AND cleared_at IS NULL RETURNING version`, [member, family, config, source, version, sourceVersion]);
        if (!result.rowCount) fail(409, "VERSION_CONFLICT", "Tu borrador cambió en otro dispositivo. Conservamos tu copia.");
      } else if (action === "clearDraft") {
        onlyKeys(body, ["action", "version"]);
        const version = integer(body.version, "Versión", 2147483646);
        const current = (await tx.query(`SELECT version,cleared_at FROM ${draftTable} WHERE owner_member_id=$1 AND family_id=$2`, [member, family])).rows[0];
        if (current && !current.cleared_at && current.version !== version) fail(409, "DRAFT_CONFLICT", "El borrador cambió en otro dispositivo.");
        await tx.query(`UPDATE ${draftTable} SET cleared_at=clock_timestamp(),version=version+1 WHERE owner_member_id=$1 AND family_id=$2 AND version=$3 AND cleared_at IS NULL`, [member, family, version]);
      } else if (action === "start") {
        onlyKeys(body, ["action", "sessionId", "config", "sourceId"]);
        const id = identifier(body.sessionId), config = parseConfig(body.config), source = body.sourceId === null ? null : libraryId(body.sourceId), creationHash = hash({ config, source });
        const previous = (await tx.query('SELECT config,notes,creation_hash,COALESCE(unified_source_id,source_id) AS "sourceId" FROM training_routine_sessions WHERE id=$1 AND owner_member_id=$2 AND family_id=$3', [id, member, family])).rows[0];
        if (previous && previous.creation_hash !== creationHash) fail(409, "OPERATION_CONFLICT", "Este inicio ya contiene otra rutina.");
        if (!previous) {
          if (source && !(await tx.query(`SELECT id FROM ${libraryTable} WHERE id=$1 AND family_id=$2 AND deleted_at IS NULL`, [source, family])).rowCount) fail(404, "NOT_FOUND", "La rutina original fue eliminada.");
          const storedNotes: PersonalRoutineNote[] = source ? (await tx.query(`SELECT notes FROM ${notesTable} WHERE routine_id=$1 AND owner_member_id=$2 AND family_id=$3`, [source, member, family])).rows[0]?.notes ?? [] : [];
          const allowed = new Set(routineSelections(config).map(selectionKey)), notes = storedNotes.filter(note => allowed.has(selectionKey(note)));
          await tx.query(`INSERT INTO training_routine_sessions(id,family_id,owner_member_id,${sessionSource},config,notes,creation_hash,unified_session) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8)`, [id, family, member, source, config, JSON.stringify(notes), creationHash, unified]);
          item = { id, config, notes, sourceId: source, entryId: null };
        } else item = { id, config: previous.config, notes: previous.notes, sourceId: previous.sourceId };
      } else if (action === "session") {
        onlyKeys(body, ["action", "sessionId"]);
        // POST is intentionally read-only semantically but shares origin/scope protection.
        item = (await tx.query('SELECT id,config,notes,COALESCE(unified_source_id,source_id) AS "sourceId",entry_id AS "entryId",registration FROM training_routine_sessions WHERE id=$1 AND owner_member_id=$2 AND family_id=$3', [identifier(body.sessionId), member, family])).rows[0];
        if (!item) fail(404, "NOT_FOUND", "No encontramos tu sesión.");
      } else if (action === "register") {
        onlyKeys(body, ["action", "sessionId", "date", "elapsedMs", "effort"]);
        const registration: RoutineRegistration = { sessionId: identifier(body.sessionId), date: diaryDate(body.date), elapsedMs: integer(body.elapsedMs, "Tiempo ejecutado", 14400000), effort: body.effort === null ? null : integer(body.effort, "Esfuerzo", 10) };
        const session = (await tx.query("SELECT config,registration,entry_id FROM training_routine_sessions WHERE id=$1 AND owner_member_id=$2 AND family_id=$3 FOR UPDATE", [registration.sessionId, member, family])).rows[0];
        if (!session) fail(404, "NOT_FOUND", "No encontramos tu sesión.");
        if (session.registration) {
          if (canonical(session.registration) !== canonical(registration)) fail(409, "OPERATION_CONFLICT", "La sesión ya fue registrada con otros datos.");
          item = { entryId: session.entry_id, replayed: true };
        } else {
          if (registration.date > todayInZone(actor.familyTimeZone)) throw new TrainingValidationError("La fecha no puede ser posterior a hoy.");
          if (!(await tx.query("SELECT transitioned_at FROM training_diary_state WHERE singleton=true")).rows[0]?.transitioned_at) fail(409, "DIARY_UNAVAILABLE", "El diario todavía no está habilitado.");
          const phases = generateRoutinePhases(session.config), total = phases.reduce((sum, phase) => sum + phase.durationMs, 0);
          if (registration.elapsedMs > total) throw new TrainingValidationError("El tiempo supera la rutina congelada.");
          // Executed time excludes clock pauses. Never invent a contiguous wall-clock interval.
          let executed = 0, cursor = 0;
          for (const phase of phases) { if (phase.kind !== "change") executed += Math.max(0, Math.min(phase.durationMs, registration.elapsedMs-cursor)); cursor += phase.durationMs; }
          const result = diaryContent({ title: session.config.name, text: registration.elapsedMs === total ? "Rutina completa." : "Rutina parcial.", durationSeconds: Math.max(1, Math.round(executed / 1000)), effort: registration.effort }, "training");
          await tx.query("INSERT INTO training_diary_revisions(owner_member_id,family_id) VALUES($1,$2) ON CONFLICT DO NOTHING", [member, family]);
          await tx.query("SELECT revision FROM training_diary_revisions WHERE owner_member_id=$1 FOR UPDATE", [member]);
          const entryId = (await tx.query("INSERT INTO training_entries(family_id,owner_member_id,date,kind,result) VALUES($1,$2,$3,'training',$4) RETURNING id", [family, member, registration.date, result])).rows[0].id;
          await tx.query("UPDATE training_routine_sessions SET registration=$4,entry_id=$5 WHERE id=$1 AND owner_member_id=$2 AND family_id=$3", [registration.sessionId, member, family, registration, entryId]);
          item = { entryId, replayed: false };
        }
      } else throw new TrainingValidationError("Acción inválida.");
      if (operation) await tx.query("INSERT INTO training_unified_timer_operations(owner_member_id,family_id,operation_id,fingerprint) VALUES($1,$2,$3,$4)",[member,family,operation,operationHash]);
      }
    }
    if (replayed && (body?.action === "start" || body?.action === "register")) {
      const session = (await tx.query('SELECT id,config,notes,COALESCE(unified_source_id,source_id) AS "sourceId",entry_id AS "entryId" FROM training_routine_sessions WHERE id=$1 AND owner_member_id=$2 AND family_id=$3',[body.sessionId,member,family])).rows[0];
      if (!session) fail(404,"NOT_FOUND","No encontramos tu sesión.");
      item = body.action === "register" ? { entryId: session.entryId, replayed:true } : session;
    }
    const result = await state(tx, member, family, unified); await tx.query("COMMIT");
    return response({ ...result, scope, writable: trainingDiaryEnabled(), editorEnabled: unified || trainingRoutineEditorEnabled(), item, replayed, routineLibrary: true, today: todayInZone(actor.familyTimeZone) });
  } catch (error) { if (tx) await tx.query("ROLLBACK"); return errorResponse(error); }
  finally { tx?.release(); }
}
