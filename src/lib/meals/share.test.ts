import assert from "node:assert/strict";
import test from "node:test";
import { menuDayMessage } from "./share.ts";
import { MEAL_TYPES, type MealType } from "./rules.ts";
const date = "2026-12-31";
const meal = (titles: (string | null)[], mealType: MealType = "lunch", readOnly = false, day = date) => ({
  date: day, mealType, readOnly, plan: { menus: titles.map(title => ({ selection: title === null ? null : { title } })) },
});
test("selected day, meal order, confirmed selections only, no people or proposals", () => {
  const meals = MEAL_TYPES.map((type, i) => ({ ...meal([`Plato ${i}`], type), suggestions: [{ title: "Propuesta privada" }], people: [{ name: "Persona privada" }] })).reverse();
  const result = menuDayMessage(date, [...meals, meal(["Otro día"], "lunch", false, "2027-01-01")])!;
  assert.equal(result.text, "Menú del jueves, 31 de diciembre de 2026\nDesayuno: Plato 0\nAlmuerzo: Plato 1\nMerienda: Plato 2\nCena: Plato 3");
  assert.equal(result.text.split("\n")[0], result.title);
});
test("one, two and three or more dishes, numbered after removing blank names", () => {
  assert.match(menuDayMessage(date, [meal([" ", " Sopa "])])!.text, /Almuerzo: Sopa$/);
  assert.match(menuDayMessage(date, [meal(["A", null, "B"])])!.text, /Almuerzo:\nMenú 1: A\nMenú 2: B$/);
  assert.match(menuDayMessage(date, [meal(["A", " ", "B", "C"])])!.text, /Menú 1: A\nMenú 2: B\nMenú 3: C$/);
});
test("ambiguous meals omitted, empty and entirely ambiguous or unconfirmed days are empty", () => {
  assert.equal(menuDayMessage(date, []), null);
  assert.equal(menuDayMessage(date, [meal(["A"], "lunch", true), meal([null], "dinner")]), null);
  assert.equal(menuDayMessage(date, [meal(["", " ", null])]), null);
  const result = menuDayMessage(date, [meal(["Anterior"], "lunch", true), meal(["Cena"], "dinner")])!;
  assert.equal(result.text.includes("Anterior"), false);
  assert.equal(result.text.includes("revisión"), false);
});
test("literal WhatsApp formatting characters", () => {
  assert.match(menuDayMessage(date, [meal(["*Sopa* _casera_ ~fría~"])])!.text, /\*Sopa\* _casera_ ~fría~$/);
});
test("selected civil date remains stable near midnight across month and year boundaries", t => {
  for (const now of ["2026-12-31T21:00:00-03:00", "2026-12-31T23:59:00-03:00", "2027-01-01T00:00:00-03:00", "2027-01-31T23:59:00-03:00", "2027-02-01T00:00:00-03:00"]) {
    t.mock.timers.enable({ apis: ["Date"], now: new Date(now) });
    assert.match(menuDayMessage(date, [meal(["Sopa"])])!.text, /^Menú del jueves, 31 de diciembre de 2026\n/);
    t.mock.timers.reset();
  }
});
