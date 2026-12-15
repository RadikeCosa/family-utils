import test from "node:test";
import assert from "node:assert/strict";
import { analyticsRanges, analyticsPeriod, activityMetrics, dayCount, analyticsSeries, analyticsCalendar, requestedMonth, requestedSeriesPage } from "./analytics.ts";
test("28 days compare exactly the preceding 28", () => {
  const r = analyticsRanges("4-semanas", "2026-12-13", "2020-01-01");
  assert.deepEqual(r.range, { start: "2026-11-16", end: "2026-12-13" });
  assert.deepEqual(r.previous, { start: "2026-10-19", end: "2026-11-15" });
  assert.equal(dayCount(r.range), 28);
});
test("Monday compares one day; Sunday compares seven", () => {
  assert.deepEqual(analyticsRanges("semana", "2026-12-07", "2020-01-01").previous, { start: "2026-11-30", end: "2026-11-30" });
  assert.deepEqual(analyticsRanges("semana", "2026-12-13", "2020-01-01").previous, { start: "2026-11-30", end: "2026-12-06" });
});
test("first day and shorter previous months including leap February", () => {
  for (const [today, end] of [["2026-03-01", "2026-02-01"], ["2026-03-31", "2026-02-28"], ["2024-03-31", "2024-02-29"], ["2026-05-31", "2026-04-30"], ["2026-02-28", "2026-01-28"], ["2026-01-01", "2025-12-01"]]) {
    assert.equal(analyticsRanges("mes", today, "2020-01-01").previous?.end, end);
  }
});
test("no partial prehistory comparisons; exact first day is allowed", () => {
  for (const first of [null, "2026-11-01", "2026-11-16"]) assert.equal(analyticsRanges("4-semanas", "2026-12-13", first).previous, null);
  assert.ok(analyticsRanges("4-semanas", "2026-12-13", "2026-10-19").previous);
  assert.equal(analyticsRanges("todo", "2026-12-13", "2026-11-01").comparisonOmitted, "all");
});
test("coverage excludes missing duration from averages, preserves seconds", () => {
  assert.deepEqual(activityMetrics({ sessions: 3, active_days: 2, duration_sessions: 2, duration_seconds: "121" }), { sessions: 3, activeDays: 2, durationSessions: 2, durationSeconds: 121, averageSeconds: 60.5 });
  assert.equal(activityMetrics({}).averageSeconds, null);
  assert.equal(analyticsPeriod(null), "4-semanas"); assert.throws(() => analyticsPeriod("invalid"));
});

test("four weeks expose clipped calendar weeks, not extrapolated totals", () => {
 const s=analyticsSeries({start:"2026-11-17",end:"2026-12-14"});
 assert.equal(s.unit,"week"); assert.equal(s.items.length,5);
 assert.deepEqual(s.items[0],{key:"2026-11-16",start:"2026-11-17",end:"2026-11-22",partial:true});
 assert.deepEqual(s.items.at(-1),{key:"2026-12-14",start:"2026-12-14",end:"2026-12-14",partial:true});
 assert.equal(s.items.reduce((n,b)=>n+dayCount(b),0),28);
});
test("182-day boundary and monthly pages cover all history without overlap", () => {
 assert.equal(analyticsSeries({start:"2026-01-01",end:"2026-07-01"}).unit,"week");
 assert.equal(analyticsSeries({start:"2026-01-01",end:"2026-07-02"}).unit,"month");
 const range={start:"1900-01-17",end:"2026-12-14"}, first=analyticsSeries(range), keys=new Set<string>(); let total=0;
 assert.equal(first.page,0);assert.equal(first.items.length,6);assert.equal(first.items.at(-1)?.end,range.end);assert.equal(first.items[0].key,"2026-07-01");
 for(let page=0;page<first.pageCount;page++) { const s=analyticsSeries(range,page); assert.ok(s.items.length<=6); for(const bucket of s.items){assert.ok(!keys.has(bucket.key));keys.add(bucket.key);total+=dayCount(bucket);} }
 assert.equal(total,dayCount(range)); assert.equal(keys.size,127*12);
 assert.equal(analyticsSeries(range,300).page,first.pageCount-1);
});
test("weekly series paginate six bars from the most recent week backwards",()=>{
 const range={start:"2026-01-01",end:"2026-03-01"},latest=analyticsSeries(range),older=analyticsSeries(range,1);
 assert.equal(latest.unit,"week");assert.equal(latest.pageCount,2);assert.equal(latest.page,0);assert.equal(latest.items.length,6);assert.equal(latest.items.at(-1)?.end,range.end);
 assert.equal(older.items.length,3);assert.ok(older.items.at(-1)!.end<latest.items[0].start);
 assert.equal([...latest.items,...older.items].reduce((n,b)=>n+dayCount(b),0),dayCount(range));
});
test("calendar is bounded, clips outside dates and handles leap months",()=>{
 const range={start:"2024-02-10",end:"2024-03-05"}, c=analyticsCalendar(range,"2024-02");
 assert.ok(c.days.length<=42);assert.ok(c.days.find(d=>d.date==="2024-02-29")?.inRange);assert.equal(c.days.find(d=>d.date==="2024-02-09")?.inRange,false);assert.equal(c.previous,null);assert.equal(c.next,"2024-03");
 const m=analyticsCalendar(range,"2025-10"); assert.equal(m.month,"2024-03"); assert.equal(m.days.find(d=>d.date==="2024-03-06")?.inRange,false);
 const sixWeeks=analyticsCalendar({start:"2026-08-01",end:"2026-08-31"},"2026-08");assert.equal(sixWeeks.days.length,42);
 for(const invalid of ["2026-13","1899-12","x"])assert.throws(()=>requestedMonth(invalid));
 assert.equal(requestedSeriesPage("601"),601);
 for(const invalid of ["602","-1","1.5","01"])assert.throws(()=>requestedSeriesPage(invalid));
});
