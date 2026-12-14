import { getPool } from "@/db";
import { dayInZone, nextCivilDayAt } from "@/lib/calendar/civil";
import { actorFor, activeActor, response, errorResponse, fail, trainingUnavailable } from "./server";
import { trainingEnabled, trainingDiaryEnabled } from "./config";
import { onlyKeys } from "./rules";
import { analyticsPeriod, analyticsRanges, activityMetrics, dayCount, type DateRange } from "./analytics";
import type { PoolClient } from "pg";
export const activityWhere = "owner_member_id=$1 AND family_id=$2 AND kind='training' AND result IS NOT NULL AND archived_at IS NULL AND date <= $3::date";
export const metricColumns = "count(*)::int AS sessions,count(DISTINCT date)::int AS active_days,count(result->>'durationSeconds')::int AS duration_sessions,coalesce(sum((result->>'durationSeconds')::bigint),0)::text AS duration_seconds";
async function metrics(tx: PoolClient, args: unknown[], range: DateRange) {
  const { rows } = await tx.query(`SELECT ${metricColumns} FROM training_entries WHERE ${activityWhere} AND date BETWEEN $4::date AND $5::date`, [...args, range.start, range.end]);
  return activityMetrics(rows[0]);
}
export async function trainingAnalytics(request: Request) {
  if (!trainingEnabled()) return trainingUnavailable();
  let tx: PoolClient | undefined;
  try {
    const actor = await actorFor(request);
    if (request.headers.get("x-training-contract") !== "3") fail(409, "CLIENT_UPDATE_REQUIRED", "Actualizá la página para usar el diario.");
    const params = Object.fromEntries(new URL(request.url).searchParams); onlyKeys(params, ["period"]);
    const period = analyticsPeriod(params.period);
    tx = await getPool().connect(); await tx.query("BEGIN ISOLATION LEVEL REPEATABLE READ"); await activeActor(tx, actor);
    const state = await tx.query("SELECT transitioned_at FROM training_diary_state WHERE singleton=true FOR SHARE");
    if (!state.rows[0]?.transitioned_at) fail(404, "NOT_FOUND", "El diario todavía no está habilitado.");
    const now = new Date(), today = dayInZone(now, actor.familyTimeZone), args = [actor.memberId, actor.familyId, today];
    const firstActivity = (await tx.query(`SELECT date::text FROM training_entries WHERE ${activityWhere} ORDER BY date LIMIT 1`, args)).rows[0]?.date ?? null;
    const { range, previous, comparisonOmitted } = analyticsRanges(period, today, firstActivity);
    const current = await metrics(tx, args, range);
    const comparison = previous ? { range: previous, metrics: await metrics(tx, args, previous), differentLength: dayCount(range) !== dayCount(previous) } : null;
    await tx.query("COMMIT");
    return response({ period, range, firstActivity, metrics: current, comparison, comparisonOmitted, today, timeZone: actor.familyTimeZone, serverNow: now.toISOString(), nextDayAt: nextCivilDayAt(now, actor.familyTimeZone).toISOString(), writable: trainingDiaryEnabled() });
  } catch (error) { if (tx) await tx.query("ROLLBACK").catch(() => {}); return errorResponse(error); }
  finally { tx?.release(); }
}
