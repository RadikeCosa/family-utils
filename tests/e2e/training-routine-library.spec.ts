import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { diaryDatabase, diaryServer } from "../training-diary-fixture.mjs";
import { openTimer, freezeTimerClock, finishTimer } from "../helpers/training-timer";

let db: Awaited<ReturnType<typeof diaryDatabase>>, server: Awaited<ReturnType<typeof diaryServer>>;
test.skip(!process.env.FAMILY_UTILS_TEST_DATABASE_URL, "requires explicit isolated PostgreSQL");
test.beforeAll(async () => { db = await diaryDatabase(); server = await diaryServer(db.url, true, true, true, true, true); });
test.afterAll(async () => { await server?.close(); await db?.close(); });
async function library(page: Page) {
  await page.getByRole("button", { name: "Rutina de fuerza · 80 min", exact: true }).click();
  await page.getByRole("button", { name: "Cargar rutina y ejercicios iniciales", exact: true }).click();
  await expect(page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true })).toBeEnabled();
}

test("private selection notes freeze into execution and lost diary response retries after reload once", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page);
  await page.getByText("Mis notas para Rutina de fuerza — 80 minutos", { exact: true }).click();
  const note = page.getByLabel("Entrada en calor · vuelta 1 · Movilidad general · Movilidad general", { exact: true });
  await note.fill("Mi adaptación ficticia");
  await expect(page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Guardar mis notas", exact: true }).click();
  await expect(page.getByRole("button", { name: "Guardar mis notas", exact: true })).toBeDisabled();
  await freezeTimerClock(page); await page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true }).click();
  await expect(page.getByTestId("timer-focus")).toContainText("Mi adaptación ficticia");
  await page.clock.runFor(12345); await finishTimer(page); await page.clock.resume();
  let lost = false;
  await page.route("**/api/training/timer/v2", async route => {
    const body = route.request().postDataJSON();
    if (body?.action === "register" && !lost) { lost = true; await route.fetch(); await route.abort("failed"); } else await route.continue();
  });
  await page.getByRole("button", { name: "Registrar en mi diario", exact: true }).click();
  await expect(page.getByRole("button", { name: "Reintentar registro", exact: true })).toBeEnabled();
  await page.reload();
  await page.getByRole("button", { name: "Recuperar en pausa", exact: true }).click();
  await expect(page.getByRole("button", { name: "Reintentar registro", exact: true })).toBeVisible();
  await expect(page.getByLabel("Fecha del entrenamiento", { exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Reintentar registro", exact: true }).click();
  await expect(page.getByText("Registrada en tu diario.", { exact: true })).toBeVisible();
  const entries = (await db.pool.query("SELECT id FROM training_entries WHERE owner_member_id=$1", [owner.id])).rows; expect(entries).toHaveLength(1);
  expect((await db.pool.query("SELECT notes FROM training_routine_sessions WHERE owner_member_id=$1", [owner.id])).rows[0].notes[0].text).toBe("Mi adaptación ficticia");
  expect((await new AxeBuilder({ page }).include('[data-testid="routine-timer"]').analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Repetir rutina", exact: true }).click();
  await expect(page.getByTestId("timer-focus")).toContainText("Mi adaptación ficticia");
  expect((await db.pool.query("SELECT count(*)::int n FROM training_entries WHERE owner_member_id=$1", [owner.id])).rows[0].n).toBe(1);
});

test("catalog instructions persist, deleted exercises restore, and a family copy excludes notes", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page);
  await page.getByText("Ejercicios del catálogo", { exact: true }).click();
  await page.getByRole("button", { name: "Agregar ejercicio", exact: true }).click();
  await page.getByLabel("Nombre del ejercicio", { exact: true }).fill("Ejercicio ficticio");
  await page.getByLabel("Instrucciones del ejercicio", { exact: true }).fill("Descripción de prueba controlada.");
  await page.getByRole("button", { name: "Guardar ejercicio", exact: true }).click();
  await expect(page.getByText("Descripción de prueba controlada.", { exact: true })).toBeVisible();
  page.once("dialog", d => d.accept()); await page.getByRole("button", { name: "Eliminar ejercicio Ejercicio ficticio", exact: true }).click();
  await expect(page.getByRole("button", { name: "Editar Ejercicio ficticio", exact: true })).toHaveCount(0);
  await page.getByLabel("Mostrar eliminados", { exact: true }).check();
  await page.getByRole("button", { name: "Restaurar ejercicio Ejercicio ficticio", exact: true }).click();
  await expect(page.getByRole("button", { name: "Editar Ejercicio ficticio", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Guardar una copia de Rutina de fuerza — 80 minutos", exact: true }).click();
  await expect(page.getByRole("button", { name: "Usar rutina Copia · Rutina de fuerza — 80 minutos", exact: true })).toBeVisible();
  expect((await db.pool.query("SELECT count(*)::int n FROM training_routine_library WHERE family_id=$1", [owner.familyId])).rows[0].n).toBe(2);
  expect((await new AxeBuilder({ page }).include('[data-testid="routine-timer"]').analyze()).violations).toEqual([]);
  await page.reload(); await page.getByRole("button", { name: "Rutina de fuerza · 80 min", exact: true }).click();
  await page.getByText("Ejercicios del catálogo", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Editar Ejercicio ficticio", exact: true })).toBeVisible();
});

test("read-only execution keeps personal notes locally and does not attempt a persistent session", async ({ page, context }) => {
  await openTimer(page, context, server, db); await library(page);
  await page.getByText("Mis notas para Rutina de fuerza — 80 minutos", { exact: true }).click();
  await page.getByLabel("Entrada en calor · vuelta 1 · Movilidad general · Movilidad general", { exact: true }).fill("Adaptación local ficticia");
  await page.getByRole("button", { name: "Guardar mis notas", exact: true }).click();
  await expect(page.getByRole("button", { name: "Guardar mis notas", exact: true })).toBeDisabled();
  const reader = await diaryServer(db.url, false, true, true, true, true);
  try {
    await page.goto(`${reader.origin}/entrenamiento?seccion=temporizador`);
    await page.getByRole("button", { name: "Rutina de fuerza · 80 min", exact: true }).click();
    await expect(page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true })).toBeEnabled();
    await page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true }).click();
    await expect(page.getByTestId("timer-focus")).toContainText("Adaptación local ficticia");
    await finishTimer(page);
    await expect(page.getByText("Esta sesión se inició sin persistencia. El registro en el diario no está disponible.", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Registrar en mi diario", exact: true })).toHaveCount(0);
  } finally { await reader.close(); }
});

test("storage failure before sending leaves the summary editable and sends no diary operation", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page); await freezeTimerClock(page);
  await page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true }).click();
  await expect(page.getByTestId("timer-focus")).toBeVisible(); await page.clock.runFor(1500); await finishTimer(page); await page.clock.resume();
  await page.evaluate(() => { const original = Storage.prototype.setItem; Storage.prototype.setItem = function(key, value) { if (key === "family-training-routine:v2:session") throw new DOMException("Quota", "QuotaExceededError"); return original.call(this, key, value); }; });
  let sent = 0;
  await page.route("**/api/training/timer/v2", async route => { if (route.request().postDataJSON()?.action === "register") sent++; await route.continue(); });
  await page.getByRole("button", { name: "Registrar en mi diario", exact: true }).click();
  await expect(page.getByTestId("routine-timer").getByRole("alert")).toContainText("No se pudo conservar el envío pendiente");
  await expect(page.getByLabel("Fecha del entrenamiento", { exact: true })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Descartar sesión", exact: true })).toBeEnabled();
  expect(sent).toBe(0); expect((await db.pool.query("SELECT count(*)::int n FROM training_entries WHERE owner_member_id=$1", [owner.id])).rows[0].n).toBe(0);
});
