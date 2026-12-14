import { getPool } from "@/db";
import { dayInZone, nextCivilDayAt } from "@/lib/calendar/civil";
import { actorFor, activeActor, response, errorResponse, fail, trainingUnavailable } from "./server";
import { trainingEnabled, trainingDiaryEnabled } from "./config";
import { onlyKeys } from "./rules";
import { analyticsPeriod, analyticsRanges, activityMetrics, dayCount, analyticsSeries, analyticsCalendar, requestedMonth, requestedSeriesPage, type DateRange } from "./analytics";
import type { PoolClient } from "pg";
export const activityWhere = "owner_member_id=$1 AND family_id=$2 AND kind='training' AND result IS NOT NULL AND archived_at IS NULL AND date <= $3::date";
export const metricColumns = "count(*)::int AS sessions,count(DISTINCT date)::int AS active_days,count(result->>'durationSeconds')::int AS duration_sessions,coalesce(sum((result->>'durationSeconds')::bigint),0)::text AS duration_seconds";
const detailColumns = ",max((result->>'durationSeconds')::int) AS longest_seconds,max(date)::text AS last_activity,count(*) FILTER(WHERE (result->>'effort')::int BETWEEN 1 AND 3)::int AS soft,count(*) FILTER(WHERE (result->>'effort')::int BETWEEN 4 AND 7)::int AS moderate,count(*) FILTER(WHERE (result->>'effort')::int BETWEEN 8 AND 10)::int AS hard";
async function metrics(tx: PoolClient, args: unknown[], range: DateRange, details = false) {
  const { rows } = await tx.query(`SELECT ${metricColumns}${details ? detailColumns : ""} FROM training_entries WHERE ${activityWhere} AND date BETWEEN $4::date AND $5::date`, [...args, range.start, range.end]);
  return rows[0];
}
export async function trainingAnalytics(request: Request) {
  if (!trainingEnabled()) return trainingUnavailable();
  let tx: PoolClient | undefined;
  try {
    const actor = await actorFor(request);
    if (request.headers.get("x-training-contract") !== "3") fail(409, "CLIENT_UPDATE_REQUIRED", "Actualizá la página para usar el diario.");
    const params = Object.fromEntries(new URL(request.url).searchParams); onlyKeys(params, ["period", "month", "seriesPage"]);
    const period = analyticsPeriod(params.period), month = requestedMonth(params.month), page = requestedSeriesPage(params.seriesPage);
    tx = await getPool().connect(); await tx.query("BEGIN ISOLATION LEVEL REPEATABLE READ"); await activeActor(tx, actor);
    const state = await tx.query("SELECT transitioned_at FROM training_diary_state WHERE singleton=true FOR SHARE");
    if (!state.rows[0]?.transitioned_at) fail(404, "NOT_FOUND", "El diario todavía no está habilitado.");
    const now = new Date(), today = dayInZone(now, actor.familyTimeZone), args = [actor.memberId, actor.familyId, today];
    const firstActivity = (await tx.query(`SELECT date::text FROM training_entries WHERE ${activityWhere} ORDER BY date LIMIT 1`, args)).rows[0]?.date ?? null;
    const { range, previous, comparisonOmitted } = analyticsRanges(period, today, firstActivity);
    const current = await metrics(tx, args, range, true);
    const comparison = previous ? { range: previous, metrics: activityMetrics(await metrics(tx, args, previous)), differentLength: dayCount(range) !== dayCount(previous) } : null;
    const spec = analyticsSeries(range,page), calendar = analyticsCalendar(range,month);
    const grouped = await tx.query(`SELECT date_trunc($6::text,date)::date::text AS key,${metricColumns} FROM training_entries WHERE ${activityWhere} AND date BETWEEN $4::date AND $5::date GROUP BY 1 ORDER BY 1`, [...args,spec.range.start,spec.range.end,spec.unit]);
    const byKey = new Map(grouped.rows.map(row=>[row.key,row]));
    const series = { unit: spec.unit, page: spec.page, pageCount: spec.pageCount, items: spec.items.map(item=>({...item,metrics:activityMetrics(byKey.get(item.key) ?? {})})) };
    const calendarRows = await tx.query(`SELECT date::text,count(*)::int AS sessions FROM training_entries WHERE ${activityWhere} AND date BETWEEN $4::date AND $5::date GROUP BY date`, [...args,calendar.days[0].date,calendar.days.at(-1)!.date]);
    const byDate = new Map(calendarRows.rows.map(row=>[row.date,row.sessions]));
    calendar.days.forEach(day=>{ if(day.inRange) day.sessions = byDate.get(day.date) ?? 0; });
    const effort = { soft: current.soft, moderate: current.moderate, hard: current.hard, recorded: current.soft+current.moderate+current.hard };
    const details = { longestSeconds: current.longest_seconds, lastActivity: current.last_activity, effort };
    await tx.query("COMMIT");
    return response({ period, range, firstActivity, metrics: activityMetrics(current), comparison, comparisonOmitted, details, series, calendar, today, timeZone: actor.familyTimeZone, serverNow: now.toISOString(), nextDayAt: nextCivilDayAt(now, actor.familyTimeZone).toISOString(), writable: trainingDiaryEnabled() });
  } catch (error) { if (tx) await tx.query("ROLLBACK").catch(() => {}); return errorResponse(error); }
  finally { tx?.release(); }
}
