import test from "node:test";
import assert from "node:assert/strict";
import { activityMonth, selectedMonthDay, activityDayLabel, activityLevel, durationLevel, compactDuration, activityYear, selectedDiaryDay } from "./activity-month.ts";
import { emptyCounts } from "./diary.ts";
import { dayInZone } from "../calendar/civil.ts";

test("calendar covers every day once, Monday to Sunday, for all month lengths and starts", () => {
  for (let year = 2024; year <= 2026; year++) for (let month = 1; month <= 12; month++) {
    const model = activityMonth(`${year}-${String(month).padStart(2, "0")}-15`);
    const dates = model.weeks.flatMap(week => week.days).filter((day): day is string => day !== null);
    assert.equal(dates.length, Number(model.end.slice(-2)));
    assert.equal(new Set(dates).size, dates.length);
    assert.ok(model.weeks.length >= 4 && model.weeks.length <= 6);
    for (const week of model.weeks) {
      assert.equal(week.days.length, 7);
      assert.equal(new Date(`${week.start}T12:00:00Z`).getUTCDay(), 1);
      week.days.forEach((day, i) => { if (day) assert.equal(new Date(`${day}T12:00:00Z`).getUTCDay(), (i + 1) % 7); });
    }
  }
  assert.equal(activityMonth("2024-02-20").end, "2024-02-29");
  assert.equal(activityMonth("2025-02-20").end, "2025-02-28");
});
test("selection and month rollover follow family civil dates rather than device UTC", () => {
  const before = dayInZone(new Date("2026-12-01T02:59:00Z")), after = dayInZone(new Date("2026-12-01T03:00:00Z"));
  assert.equal(activityMonth(before).key, "2026-11"); assert.equal(activityMonth(after).key, "2026-12");
  for (const value of ["2026-11-30", "2026-02-30", "invalid", "2201-01-01"]) assert.deepEqual(selectedMonthDay(value, after), { date: after, invalid: true });
  assert.deepEqual(selectedMonthDay("2026-12-31", after), { date: "2026-12-31", invalid: false });
});
test("intensity counts all completed activities and accessible labels keep distinct states", () => {
  const counts = { ...emptyCounts(), training_completed: 25, rest_completed: 1, training_planned: 2, rest_missed: 1 };
  assert.equal(activityLevel(counts.training_completed), 3);
  assert.deepEqual([0, 1, 2, 3, 100].map(activityLevel), [0, 1, 2, 3, 3]);
  assert.match(activityDayLabel("2026-12-17", "2026-12-17", counts), /25 actividades realizadas; 1 descanso realizado; 2 planes pendientes; 1 no realizados/);
  assert.match(activityDayLabel("2026-12-18", "2026-12-17", emptyCounts()), /futuro.*0 actividades realizadas/);
  assert.doesNotMatch(activityDayLabel("2026-12-17", "2026-12-17", null, true), /0 actividades/);
  assert.match(activityDayLabel("2026-12-17", "2026-12-17", null), /Cargando actividad/);
});

test("duration scale uses accumulated seconds and compact minutes", () => {
  assert.deepEqual([null, 1, 900, 901, 1800, 1801, 3600, 3601].map(durationLevel), [0, 1, 1, 2, 2, 3, 3, 4]);
  assert.equal(compactDuration(2700), "45m");
  assert.equal(compactDuration(4800), "1h20");
  assert.equal(compactDuration(1), "1m");
});

test("annual columns align weekdays, months and leap days", () => {
  for (const year of [1900, 2024, 2025, 2026, 2032]) {
    const weeks = activityYear(year);
    const dates = weeks.flatMap(week => week.days).filter((date): date is string => date !== null);
    assert.equal(dates[0], `${year}-01-01`);
    assert.equal(dates.at(-1), `${year}-12-31`);
    assert.equal(new Set(dates).size, dates.length);
    assert.equal(weeks.filter(week => week.monthLabel).length, 12);
    for (const week of weeks) {
      week.days.forEach((date, index) => {
        if (date) assert.equal(new Date(`${date}T12:00:00Z`).getUTCDay(), (index + 1) % 7);
      });
    }
  }
  assert.deepEqual(selectedDiaryDay("2024-02-29", "2026-12-20"), { date: "2024-02-29", invalid: false });
  assert.equal(selectedDiaryDay("2027-01-01", "2026-12-20").invalid, true);
});
