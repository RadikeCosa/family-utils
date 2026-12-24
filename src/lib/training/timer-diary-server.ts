import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { PoolClient } from "pg";
import { getPool } from "@/db";
import { dayInZone } from "@/lib/calendar/civil";
import { navigationKey } from "@/lib/navigation/storage";
import { trainingTimerDiaryEnabled } from "./config";
import { actorFor, activeActor, errorResponse, fail, readTrainingBody, response, trainingUnavailable } from "./server";
import { object, onlyKeys, integer, TrainingValidationError } from "./rules";
import { storageId, parseCheckpoint } from "./timer-storage-contract";
import { summarizeTimer } from "./timer-diary-summary";
import { diaryObservations, timerDiaryReview } from "./timer-diary-contract";
import { validateDiary } from "./diary";

function id(value: unknown) {
  try { return storageId(value); } catch { throw new TrainingValidationError("Identificador inválido."); }
}
async function link(tx: PoolClient, sessionId: string, member: string, family: string) {
  return (await tx.query(`SELECT session_id,entry_id,review,summary,version,source_id,source_version
    FROM training_timer_diary_links WHERE session_id=$1 AND owner_member_id=$2 AND family_id=$3`, [sessionId, member, family])).rows[0];
}
export async function timerDiaryRequest(request: Request) {
  if (!trainingTimerDiaryEnabled()) return trainingUnavailable();
  let tx: PoolClient | undefined;
  try {
    const actor = await actorFor(request);
    if (request.headers.get("x-timer-scope") !== navigationKey(actor.familyId, actor.memberId))
      fail(403, "NO_ACCESS", "El perfil cambió. Volvé a abrir el temporizador.");
    const write = request.method !== "GET";
    if (write && request.headers.get("origin") && request.headers.get("origin") !== new URL(request.url).origin)
      fail(403, "NO_ACCESS", "Origen no permitido.");
    const input = write ? await readTrainingBody(request) : null;
    const query = new URL(request.url).searchParams;
    let sessionId = input ? id(input.sessionId) : query.has("sessionId") ? id(query.get("sessionId")) : null;
    const entryId = !write && query.has("entryId") ? id(query.get("entryId")) : null;
    tx = await getPool().connect(); await tx.query("BEGIN"); await activeActor(tx, actor);
    const state = (await tx.query("SELECT transitioned_at FROM training_diary_state WHERE singleton=true FOR SHARE")).rows[0];
    if (!state?.transitioned_at) fail(404, "NOT_FOUND", "El Diario todavía no está habilitado.");
    const today = dayInZone(new Date(), actor.familyTimeZone);
    if (write) {
      await tx.query("INSERT INTO training_diary_revisions(owner_member_id,family_id) VALUES($1,$2) ON CONFLICT DO NOTHING", [actor.memberId, actor.familyId]);
      await tx.query("SELECT revision FROM training_diary_revisions WHERE owner_member_id=$1 FOR UPDATE", [actor.memberId]);
    }
    if (!sessionId && entryId) {
      const found = (await tx.query("SELECT session_id FROM training_timer_diary_links WHERE entry_id=$1 AND owner_member_id=$2 AND family_id=$3",
        [entryId, actor.memberId, actor.familyId])).rows[0];
      if (!found) { await tx.query("COMMIT"); return response({ linked: false }); }
      sessionId = found.session_id;
    }
    if (!sessionId) throw new TrainingValidationError("Falta la sesión.");
    const archive = (await tx.query(`SELECT checkpoint FROM training_timer_node_sessions
      WHERE id=$1 AND owner_member_id=$2 AND family_id=$3 FOR SHARE`, [sessionId, actor.memberId, actor.familyId])).rows[0];
    if (!archive) fail(404, "NOT_FOUND", "La sesión finalizada no está disponible.");
    const checkpoint = parseCheckpoint(archive.checkpoint);
    if (checkpoint.run.status !== "finished") fail(409, "NOT_FINISHED", "La sesión todavía no terminó.");
    let saved = await link(tx, sessionId, actor.memberId, actor.familyId);
    const summary = summarizeTimer(checkpoint.run);
    const source = checkpoint.source;
    const finished = [...checkpoint.run.log].reverse().find(e => e.type === "finished" || e.type === "finishedEarly");
    const date = dayInZone(new Date(finished?.timestamp ?? Date.now()), actor.familyTimeZone);
    if (!write) {
      const comparable = source ? (await tx.query(`SELECT l.entry_id,l.summary,l.review,e.date::text AS date
        FROM training_timer_diary_links l JOIN training_entries e ON e.id=l.entry_id
        WHERE l.owner_member_id=$1 AND l.family_id=$2 AND l.source_id=$3 AND l.source_version=$4
        AND l.session_id<>$5 AND e.archived_at IS NULL ORDER BY l.created_at DESC LIMIT 1`,
        [actor.memberId, actor.familyId, source.id, source.version, sessionId])).rows[0] ?? null : null;
      await tx.query("COMMIT");
      return response({ sessionId, date, summary, saved: saved ?? null, comparable });
    }
    const action = input!.action;
    if (action === "register") {
      onlyKeys(input!, ["action","sessionId","operationId","review"]);
      const operationId = id(input!.operationId), review = timerDiaryReview(input!.review, today);
      if (review.confirmedBikeSeconds !== null && review.confirmedBikeSeconds * 1000 > summary.times.activeMs + 1000)
        throw new TrainingValidationError("La bici confirmada supera el tiempo activo de la sesión.");
      if (saved) {
        if (!isDeepStrictEqual(saved.review, review)) fail(409, "SESSION_REGISTERED", "La sesión ya está registrada. Revisá su anotación.");
      } else {
        const name = checkpoint.run.nodes?.[0]?.name || "Entrenamiento con temporizador";
        const diary = validateDiary({ date: review.date, kind: "training", plan: null, disposition: "open", sourceRoutineId: null,
          result: { title: name.slice(0, 120), text: review.observations.notes ?? "", effort: review.effort,
            durationSeconds: review.durationSeconds || null } }, today);
        const rest = (await tx.query(`SELECT id FROM training_entries WHERE owner_member_id=$1 AND family_id=$2
          AND date=$3 AND kind='rest' AND archived_at IS NULL`, [actor.memberId, actor.familyId, review.date])).rows[0];
        // Replacing a rest requires the existing diary confirmation workflow.
        if (rest) fail(409, "REST_PRESENT", "Hay un descanso registrado ese día. Elegí otra fecha o resolvelo desde el Diario.");
        const entry = (await tx.query(`INSERT INTO training_entries(family_id,owner_member_id,date,kind,result,disposition)
          VALUES($1,$2,$3,'training',$4::jsonb,'open') RETURNING id,version`,
          [actor.familyId, actor.memberId, review.date, JSON.stringify(diary.result)])).rows[0];
        const hash = createHash("sha256").update(JSON.stringify({ sessionId, review })).digest("hex");
        await tx.query(`INSERT INTO training_diary_operations(family_id,owner_member_id,operation_key,hash,entry_id,action,confirmed_version)
          VALUES($1,$2,$3,$4,$5,'timer-register',$6)`, [actor.familyId, actor.memberId, operationId, hash, entry.id, entry.version]);
        await tx.query(`INSERT INTO training_timer_diary_links(session_id,family_id,owner_member_id,entry_id,source_id,source_version,review,summary)
          VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb)`,
          [sessionId, actor.familyId, actor.memberId, entry.id, source?.id ?? null, source?.version ?? null, JSON.stringify(review), JSON.stringify(summary)]);
        await tx.query(`INSERT INTO audit_events(family_id,actor_member_id,entity_type,entity_id,action,"after")
          VALUES($1,$2,'training_entry',$3,'timer-register',$4::jsonb)`,
          [actor.familyId, actor.memberId, entry.id, JSON.stringify({ version: entry.version, date: review.date })]);
        saved = await link(tx, sessionId, actor.memberId, actor.familyId);
      }
    } else if (action === "observations") {
      onlyKeys(input!, ["action","sessionId","version","observations"]);
      if (!saved) fail(404, "NOT_FOUND", "Primero registrá la sesión.");
      const version = integer(input!.version, "Versión", 2147483646);
      const raw = object(input!.observations);
      onlyKeys(raw, ["nextDayKnees","nextDayShoulders","nextDayEnergy"]);
      const observations = { ...saved.review.observations };
      for (const key of ["nextDayKnees","nextDayShoulders","nextDayEnergy"] as const) delete observations[key];
      Object.assign(observations, diaryObservations(raw));
      if (!isDeepStrictEqual(saved.review.observations, observations)) {
        if (saved.version !== version) fail(409, "VERSION_CONFLICT", "Las observaciones cambiaron en otro dispositivo.");
        const review = { ...saved.review, observations };
        await tx.query(`UPDATE training_timer_diary_links SET review=$4::jsonb,version=version+1,updated_at=now()
          WHERE session_id=$1 AND owner_member_id=$2 AND family_id=$3`, [sessionId, actor.memberId, actor.familyId, JSON.stringify(review)]);
        saved = await link(tx, sessionId, actor.memberId, actor.familyId);
      }
    } else throw new TrainingValidationError("Operación inválida.");
    await tx.query("COMMIT"); return response({ saved });
  } catch (error) {
    if (tx) await tx.query("ROLLBACK");
    return errorResponse(error);
  } finally { tx?.release(); }
}
