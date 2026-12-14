import { getPool } from "@/db";
import { addCivilDays, civilWeekStart, dayInZone, nextCivilDayAt } from "@/lib/calendar/civil";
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
async function allTimeHighlights(tx: PoolClient, args: unknown[], today: string) {
  const currentWeek = civilWeekStart(today), previousWeek = addCivilDays(currentWeek, -7);
  const { rows } = await tx.query(`
    WITH active_dates AS (
      SELECT DISTINCT date FROM training_entries WHERE ${activityWhere}
    ), weekly AS (
      SELECT date_trunc('week',date)::date AS week_start,count(*)::int AS active_days
      FROM active_dates GROUP BY 1
    ), numbered AS (
      SELECT week_start,active_days,
        week_start - (row_number() OVER (ORDER BY week_start))::int * 7 AS run_key
      FROM weekly
    ), runs AS (
      SELECT run_key,count(*)::int AS week_count,max(week_start) AS last_week
      FROM numbered GROUP BY run_key
    ), streaks AS (
      SELECT coalesce(max(week_count),0)::int AS longest_weeks,
        coalesce(max(week_count) FILTER (WHERE last_week BETWEEN $4::date AND $5::date),0)::int AS current_weeks
      FROM runs
    ), best_week AS (
      SELECT week_start,active_days FROM weekly ORDER BY active_days DESC,week_start DESC LIMIT 1
    )
    SELECT streaks.current_weeks,streaks.longest_weeks,best_week.week_start::text AS best_week_start,
      (best_week.week_start + 6)::text AS best_week_end,best_week.active_days AS best_week_active_days
    FROM streaks LEFT JOIN best_week ON true`, [...args,previousWeek,currentWeek]);
  const row = rows[0];
  return {
    streaks: { currentWeeks: row.current_weeks, longestWeeks: row.longest_weeks },
    bestWeek: row.best_week_start === null ? null : {
      start: row.best_week_start, end: row.best_week_end, activeDays: row.best_week_active_days,
    },
  };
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
    const highlights = await allTimeHighlights(tx,args,today);
    const { range, previous, comparisonOmitted } = analyticsRanges(period, today, firstActivity);
    const current = await metrics(tx, args, range, true);
    const comparison = previous ? { range: previous, metrics: activityMetrics(await metrics(tx, args, previous)), differentLength: dayCount(range) !== dayCount(previous) } : null;
    const spec = analyticsSeries(range,page), calendar = analyticsCalendar(range,month);
    const firstKey = spec.items[0]?.key ?? range.start, lastKey = spec.items.at(-1)?.key ?? range.end;
    const grouped = await tx.query(`
      WITH buckets AS (
        SELECT date_trunc($6::text,date)::date::text AS key,count(*)::int AS sessions,
          count(DISTINCT date)::int AS active_days,count(result->>'durationSeconds')::int AS duration_sessions,
          sum((result->>'durationSeconds')::bigint)::numeric AS duration_seconds
        FROM training_entries WHERE ${activityWhere} AND date BETWEEN $4::date AND $5::date GROUP BY 1
      ), scale AS (
        SELECT coalesce(max(active_days),0)::int AS max_active_days,
          coalesce(max(sessions),0)::int AS max_sessions,max(duration_seconds)::text AS max_duration_seconds
        FROM buckets
      ), page AS (
        SELECT * FROM buckets WHERE key BETWEEN $7::date::text AND $8::date::text
      )
      SELECT page.*,scale.max_active_days,scale.max_sessions,scale.max_duration_seconds
      FROM scale LEFT JOIN page ON true ORDER BY page.key`, [...args,range.start,range.end,spec.unit,firstKey,lastKey]);
    const byKey = new Map(grouped.rows.filter(row=>row.key !== null).map(row=>[row.key,row]));
    const scaleRow = grouped.rows[0];
    const series = {
      unit: spec.unit, page: spec.page, pageCount: spec.pageCount,
      scale: {
        maxActiveDays: scaleRow.max_active_days,
        maxSessions: scaleRow.max_sessions,
        maxDurationSeconds: scaleRow.max_duration_seconds === null ? null : Number(scaleRow.max_duration_seconds),
      },
      items: spec.items.map(item=>({...item,metrics:activityMetrics(byKey.get(item.key) ?? {})})),
    };
    const calendarRows = await tx.query(`SELECT date::text,count(*)::int AS sessions FROM training_entries WHERE ${activityWhere} AND date BETWEEN $4::date AND $5::date GROUP BY date`, [...args,calendar.days[0].date,calendar.days.at(-1)!.date]);
    const byDate = new Map(calendarRows.rows.map(row=>[row.date,row.sessions]));
    calendar.days.forEach(day=>{ if(day.inRange) day.sessions = byDate.get(day.date) ?? 0; });
    const effort = { soft: current.soft, moderate: current.moderate, hard: current.hard, recorded: current.soft+current.moderate+current.hard };
    const details = { longestSeconds: current.longest_seconds, lastActivity: current.last_activity, effort };
    await tx.query("COMMIT");
    return response({ period, range, firstActivity, metrics: activityMetrics(current), comparison, comparisonOmitted, ...highlights, details, series, calendar, today, timeZone: actor.familyTimeZone, serverNow: now.toISOString(), nextDayAt: nextCivilDayAt(now, actor.familyTimeZone).toISOString(), writable: trainingDiaryEnabled() });
  } catch (error) { if (tx) await tx.query("ROLLBACK").catch(() => {}); return errorResponse(error); }
  finally { tx?.release(); }
}
