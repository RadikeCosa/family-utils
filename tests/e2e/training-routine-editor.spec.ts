import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { diaryDatabase, diaryServer } from "../training-diary-fixture.mjs";
import { openTimer, freezeTimerClock, routineActions, exerciseDetails } from "../helpers/training-timer";
import { strengthRoutine } from "../../src/lib/training/routine-template";
let db: Awaited<ReturnType<typeof diaryDatabase>>, server: Awaited<ReturnType<typeof diaryServer>>;
test.skip(!process.env.FAMILY_UTILS_TEST_DATABASE_URL, "requires explicit isolated PostgreSQL");
test.beforeAll(async () => { db = await diaryDatabase(); server = await diaryServer(db.url, true, true, true, true, true, true); });
test.afterAll(async () => { await server?.close(); await db?.close(); });
async function library(page: Page) {
  await page.getByRole("button", { name: "Rutina de fuerza · 80 min", exact: true }).click();
  await page.getByRole("button", { name: "Cargar rutina y ejercicios iniciales", exact: true }).click();
  await page.getByRole("button", { name: "Rutinas", exact: true }).click();
  await expect(page.getByRole("button", { name: "Crear rutina", exact: true })).toBeEnabled();
}
async function openOriginal(page: Page) { await routineActions(page); await page.getByRole("button", { name: "Editar rutina Rutina de fuerza — 80 minutos", exact: true }).click(); return page.getByTestId("routine-editor"); }
async function addExercise(page: Page, seconds: number, exercise: string, name: string) {
  const editor = page.getByTestId("routine-editor");
  await editor.getByRole("button", { name: "Agregar bloque de ejercicio", exact: true }).click();
  await editor.getByRole("button", { name: /^Editar bloque 1:/ }).click();
  await editor.getByLabel("Nombre del bloque", { exact: true }).fill(name);
  await editor.getByLabel("Duración del bloque en segundos", { exact: true }).fill(String(seconds));
  await editor.getByLabel("Elegir ejercicio", { exact: true }).selectOption(exercise);
}

test("edited single circuit, once-only bookends and rounds execute and register in the actual Diary exactly once after response loss", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page);
  await page.getByRole("button", { name: "Crear rutina", exact: true }).click(); const editor = page.getByTestId("routine-editor");
  await editor.getByLabel("Nombre de la rutina", { exact: true }).fill("Circuito editado prueba");
  await addExercise(page, 2, "mobility", "Movimiento A");
  await editor.getByRole("button", { name: "Agregar bloque de descanso", exact: true }).click();
  await editor.getByRole("button", { name: /^Editar bloque 2:/ }).click(); await editor.getByLabel("Duración del bloque en segundos", { exact: true }).fill("1");
  await editor.getByLabel("Cantidad de vueltas", { exact: true }).selectOption("2");
  await editor.getByRole("button", { name: "Agregar entrada en calor", exact: true }).click(); await addExercise(page, 1, "march", "Calentar");
  await expect(editor.getByText("Esta parte se ejecuta una sola vez.", { exact: true })).toBeVisible();
  await editor.getByRole("button", { name: "Agregar cierre", exact: true }).click(); await addExercise(page, 1, "bike-easy", "Cerrar");
  await expect(editor.getByText("Duración total: 8 segundos, incluidos descansos y cambios de lado.", { exact: true })).toBeVisible();
  await editor.getByRole("button", { name: "Guardar rutina", exact: true }).click(); await expect(editor).toHaveCount(0);
  await freezeTimerClock(page); await page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true }).click();
  await expect(page.getByTestId("timer-focus")).toContainText("Marchas"); await page.clock.runFor(8000); await page.clock.resume();
  await expect(page.getByRole("heading", { name: "Rutina completa", exact: true })).toBeVisible();
  const date = await page.getByLabel("Fecha del entrenamiento", { exact: true }).inputValue(); await page.getByLabel("Esfuerzo (opcional)", { exact: true }).selectOption("5");
  let dropped = false;
  await page.route("**/api/training/timer/v2", async route => { if (route.request().postDataJSON()?.action === "register" && !dropped) { dropped = true; await route.fetch(); await route.abort("failed"); } else await route.continue(); });
  await page.getByRole("button", { name: "Registrar en mi diario", exact: true }).click(); await expect(page.getByRole("button", { name: "Reintentar registro", exact: true })).toBeEnabled();
  await page.reload(); await page.getByRole("button", { name: "Recuperar en pausa", exact: true }).click();
  await page.getByRole("button", { name: "Reintentar registro", exact: true }).click(); await expect(page.getByText("Registrada en tu diario.", { exact: true })).toBeVisible();
  const entries = (await db.pool.query("SELECT id,date::text,result FROM training_entries WHERE owner_member_id=$1", [owner.id])).rows;
  expect(entries).toHaveLength(1); expect(entries[0].date).toBe(date); expect(entries[0].result).toMatchObject({ title: "Circuito editado prueba", durationSeconds: 8, effort: 5, text: "Rutina completa." });
  const session = (await db.pool.query("SELECT config,entry_id FROM training_routine_sessions WHERE owner_member_id=$1", [owner.id])).rows[0];
  expect(session.entry_id).toBe(entries[0].id); expect(session.config.circuits[0].rounds).toHaveLength(2); expect(session.config.warmup.rounds).toHaveLength(1); expect(session.config.cooldown.rounds).toHaveLength(1);
  await page.goto(`${server.origin}/entrenamiento?fecha=${date}`); await expect(page.getByText("Circuito editado prueba", { exact: true }).first()).toBeVisible();
});

test("round-specific alternatives and incomplete stages recover as a private draft and validate every split without editing catalog", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page); const editor = await openOriginal(page);
  await editor.getByRole("button", { name: /^Editar bloque 6:/ }).click();
  await editor.getByLabel("Vuelta para este bloque", { exact: true }).selectOption({ label: "Vuelta 3" });
  expect(await editor.getByLabel("Alternativa para esta vuelta", { exact: true }).locator("option").allTextContents()).toEqual(["Conservar ejercicio actual", "Press sentado"]);
  await editor.getByLabel("Alternativa para esta vuelta", { exact: true }).selectOption("press-seated");
  await editor.getByLabel("Segundos de etapa 1", { exact: true }).fill(""); await editor.getByLabel("Indicación de etapa 1", { exact: true }).fill("");
  await expect(editor.getByRole("button", { name: "Guardar original", exact: true })).toBeDisabled();
  await editor.getByRole("button", { name: "Guardar borrador", exact: true }).click(); await expect(editor.getByText("Borrador privado guardado.", { exact: true })).toBeVisible();
  await page.reload(); await page.getByRole("button", { name: "Rutina de fuerza · 80 min", exact: true }).click(); await page.getByRole("button", { name: "Continuar mi borrador", exact: true }).click();
  await editor.getByRole("button", { name: /^Editar bloque 6:/ }).click(); await editor.getByLabel("Vuelta para este bloque", { exact: true }).selectOption({ label: "Vuelta 3" });
  await expect(editor.getByLabel("Segundos de etapa 1", { exact: true })).toHaveValue("");
  await editor.getByLabel("Segundos de etapa 1", { exact: true }).fill("40"); await editor.getByLabel("Indicación de etapa 1", { exact: true }).fill("Acomodarse y trabajar con control, con descanso si hace falta."); await editor.getByLabel("Segundos de etapa 2", { exact: true }).fill("50");
  await editor.getByLabel("Duración del bloque en segundos", { exact: true }).fill("80");
  await expect(editor.getByRole("region", { name: "Errores de la rutina", exact: true })).toContainText("Circuito de fuerza · vuelta 3 · Pecho/espalda/hombros · Press sentado");
  await editor.getByLabel("Duración del bloque en segundos", { exact: true }).fill("90");
  await editor.getByRole("button", { name: "Guardar original", exact: true }).click(); await expect(editor).toHaveCount(0);
  const stored = (await db.pool.query("SELECT config FROM training_routine_library WHERE family_id=$1 AND id='strength-80-v1'", [owner.familyId])).rows[0].config;
  expect(stored.circuits[0].rounds[2].selections.upper.exercise.id).toBe("press-seated"); expect(stored.circuits[0].rounds[5].selections.upper.exercise.id).toBe("press-kneeling");
  expect(stored.circuits[0].rounds[2].selections.upper.stages.map((s: { durationSeconds: number }) => s.durationSeconds)).toEqual([40,50]);
  expect((await db.pool.query("SELECT exercise FROM training_exercise_library WHERE family_id=$1 AND id='press-seated'", [owner.familyId])).rows[0].exercise.stages.map((s: { durationSeconds: number }) => s.durationSeconds)).toEqual([45,45]);
});

test("shared conflict after draft reload preserves edits and permits a new copy; reducing rounds confirms and multicircuit routines stay intact", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page); const editor = await openOriginal(page);
  await editor.getByLabel("Nombre de la rutina", { exact: true }).fill("Mis cambios privados"); await editor.getByRole("button", { name: "Guardar borrador", exact: true }).click(); await expect(editor.getByText("Borrador privado guardado.", { exact: true })).toBeVisible();
  const config = { ...strengthRoutine(), name: "Cambio en otro dispositivo" };
  await db.pool.query("UPDATE training_routine_library SET version=version+1,config=$2 WHERE family_id=$1 AND id='strength-80-v1'", [owner.familyId, config]);
  await page.reload(); await page.getByRole("button", { name: "Rutina de fuerza · 80 min", exact: true }).click(); await expect(page.getByRole("region", { name: "Mi rutina", exact: true })).toContainText("Cambio en otro dispositivo"); await page.getByRole("button", { name: "Continuar mi borrador", exact: true }).click();
  await editor.getByRole("button", { name: "Guardar original", exact: true }).click(); await expect(editor.getByRole("alert")).toContainText("Cambió en otro dispositivo");
  await expect(editor.getByLabel("Nombre de la rutina", { exact: true })).toHaveValue("Mis cambios privados");
  page.once("dialog", dialog => dialog.dismiss()); await editor.getByLabel("Cantidad de vueltas", { exact: true }).selectOption("2"); await expect(editor.getByLabel("Cantidad de vueltas", { exact: true })).toHaveValue("6");
  await editor.getByRole("button", { name: "Guardar como nueva rutina", exact: true }).click(); await expect(editor).toHaveCount(0);
  const multi = strengthRoutine(); multi.id = randomUUID(); multi.name = "Varios circuitos ficticios"; multi.circuits.push({ ...structuredClone(multi.circuits[0]), id: "second" });
  await db.pool.query("INSERT INTO training_routine_library(id,family_id,config,creation_hash) VALUES($1,$2,$3,$4)", [multi.id, owner.familyId, multi, "a".repeat(64)]);
  await page.getByRole("button", { name: "Actualizar biblioteca", exact: true }).click(); await routineActions(page, "Varios circuitos ficticios"); await expect(page.getByRole("button", { name: "Editar rutina Varios circuitos ficticios", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Preparar rutina Varios circuitos ficticios", exact: true }).click(); await expect(page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true })).toBeEnabled();
  expect((await db.pool.query("SELECT config FROM training_routine_library WHERE family_id=$1 AND id=$2", [owner.familyId, multi.id])).rows[0].config.circuits).toHaveLength(2);
});

test("editor remains usable on small screens with keyboard, large text and no accessibility violations", async ({ page, context }, info) => {
  await openTimer(page, context, server, db); await library(page); const editor = await openOriginal(page);
  await editor.getByRole("button", { name: /^Editar bloque 1:/ }).click();
  await expect(editor.getByRole("heading", { name: "Editar rutina", exact: true })).toHaveCount(1);
  for (const viewport of [{ width: 360, height: 640 }, { width: 667, height: 375 }, { width: 1440, height: 1000 }]) { await page.setViewportSize(viewport); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); }
  await page.setViewportSize({ width: 360, height: 640 });
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await editor.getByLabel("Nombre del bloque", { exact: true }).focus(); await page.keyboard.press("Tab"); await expect(editor.getByLabel("Duración del bloque en segundos", { exact: true })).toBeFocused();
  expect((await new AxeBuilder({ page }).include('[data-testid="routine-editor"]').analyze()).violations).toEqual([]);
  await page.screenshot({ path: info.outputPath("routine-editor-large-text.png"), fullPage: true });
});

test("catalog-linked bilateral replacement clears sides; a lost family-save response preserves a newer private draft", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page);
  await page.getByRole("button", { name: "Ejercicios", exact: true }).click();
  await page.getByRole("button", { name: "Agregar ejercicio", exact: true }).click();
  await page.getByLabel("Nombre del ejercicio", { exact: true }).fill("Press bilateral ficticio");
  await page.getByLabel("Instrucciones del ejercicio", { exact: true }).fill("Movimiento bilateral de prueba, sin avisos por lado.");
  await page.getByRole("button", { name: "Guardar ejercicio", exact: true }).click();
  await exerciseDetails(page, "Press en media rodilla");
  await page.getByRole("button", { name: "Editar Press en media rodilla", exact: true }).click();
  await page.getByLabel("Press bilateral ficticio", { exact: true }).check();
  expect((await new AxeBuilder({ page }).include('[data-testid="routine-timer"]').analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Guardar ejercicio", exact: true }).click();
  const editor = await openOriginal(page); await editor.getByRole("button", { name: /^Editar bloque 6:/ }).click();
  await editor.getByLabel("Vuelta para este bloque", { exact: true }).selectOption({ label: "Vuelta 3" });
  expect(await editor.getByLabel("Alternativa para esta vuelta", { exact: true }).locator("option").allTextContents()).toEqual(["Conservar ejercicio actual", "Press sentado"]);
  page.once("dialog", d => d.accept()); await editor.getByRole("button", { name: "Actualizar esta ficha desde el catálogo", exact: true }).click();
  await editor.getByLabel("Alternativa para esta vuelta", { exact: true }).selectOption({ label: "Press bilateral ficticio" });
  await expect(editor.getByLabel("Segundos de etapa 1", { exact: true })).toHaveCount(0); await expect(editor.getByLabel("Duración del bloque en segundos", { exact: true })).toHaveValue("90");
  let lost = false;
  await page.route("**/api/training/timer/v2", async route => {
    if (route.request().postDataJSON()?.action === "saveRoutine" && !lost) {
      lost = true; await route.fetch();
      await db.pool.query("UPDATE training_routine_drafts SET config=$3,version=version+1,source_id=NULL,source_version=NULL,cleared_at=NULL WHERE owner_member_id=$1 AND family_id=$2", [owner.id, owner.familyId, { ...strengthRoutine(), name: "Otro borrador privado" }]);
      await route.abort("failed");
    } else await route.continue();
  });
  await editor.getByRole("button", { name: "Guardar original", exact: true }).click(); await expect(editor).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Mi borrador de rutina", exact: true }).getByText(/Otro borrador privado/)).toBeVisible();
  const stored = (await db.pool.query("SELECT config,version FROM training_routine_library WHERE family_id=$1 AND id='strength-80-v1'", [owner.familyId])).rows[0];
  expect(stored.version).toBe(2); expect(stored.config.circuits[0].rounds[2].selections.upper.stages).toEqual([]);
});

test("apply stages to every matching selection and recover a lost draft response without changing the catalog", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page); const editor = await openOriginal(page);
  let lost = false;
  await page.route("**/api/training/timer/v2", async route => { if (route.request().postDataJSON()?.action === "draft" && !lost) { lost = true; await route.fetch(); await route.abort("failed"); } else await route.continue(); });
  await editor.getByRole("button", { name: /^Editar bloque 1:/ }).click();
  await editor.getByLabel("Segundos de etapa 1", { exact: true }).fill("40"); await editor.getByLabel("Segundos de etapa 2", { exact: true }).fill("50");
  page.once("dialog", d => d.accept()); await editor.getByRole("button", { name: "Aplicar a todas las vueltas con este ejercicio", exact: true }).click();
  await editor.getByRole("button", { name: "Guardar borrador", exact: true }).click(); await expect(editor.getByText("Borrador privado guardado.", { exact: true })).toBeVisible();
  const draft = (await db.pool.query("SELECT config FROM training_routine_drafts WHERE owner_member_id=$1", [owner.id])).rows[0].config;
  for (const round of draft.circuits[0].rounds) for (const block of ["bike-a", "bike-b"]) expect(round.selections[block].stages.map((s: { durationSeconds: number }) => s.durationSeconds)).toEqual([40,50,30]);
  expect(draft.cooldown.rounds[0].selections["cooldown-0"].stages).toEqual([]);
  expect((await db.pool.query("SELECT exercise FROM training_exercise_library WHERE family_id=$1 AND id='bike'", [owner.familyId])).rows[0].exercise.stages[0].durationSeconds).toBe(45);
});
