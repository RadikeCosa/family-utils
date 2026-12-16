import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { diaryDatabase, diaryServer } from "../training-diary-fixture.mjs";
import { openTimer, freezeTimerClock, finishTimer, routineActions, exerciseDetails } from "../helpers/training-timer";

let db: Awaited<ReturnType<typeof diaryDatabase>>, server: Awaited<ReturnType<typeof diaryServer>>;
test.skip(!process.env.FAMILY_UTILS_TEST_DATABASE_URL, "requires explicit isolated PostgreSQL");
test.beforeAll(async () => { db = await diaryDatabase(); server = await diaryServer(db.url, true, true, true, true, true, true); });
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
  await page.getByRole("button", { name: "Ejercicios", exact: true }).click();
  await page.getByRole("button", { name: "Agregar ejercicio", exact: true }).click();
  await page.getByLabel("Nombre del ejercicio", { exact: true }).fill("Ejercicio ficticio");
  await page.getByLabel("Instrucciones del ejercicio", { exact: true }).fill("Descripción de prueba controlada.");
  await page.getByRole("button", { name: "Guardar ejercicio", exact: true }).click();
  await expect(page.getByRole("region", { name: "Ficha de ejercicio", exact: true }).getByText("Descripción de prueba controlada.", { exact: true })).toBeVisible();
  page.once("dialog", d => d.accept()); await page.getByRole("button", { name: "Eliminar ejercicio Ejercicio ficticio", exact: true }).click();
  await expect(page.getByRole("button", { name: "Editar Ejercicio ficticio", exact: true })).toHaveCount(0);
  await page.getByLabel("Mostrar eliminados", { exact: true }).check();
  await exerciseDetails(page, "Ejercicio ficticio");
  await page.getByRole("button", { name: "Restaurar ejercicio Ejercicio ficticio", exact: true }).click();
  await page.getByLabel("Mostrar eliminados", { exact: true }).uncheck();
  await exerciseDetails(page, "Ejercicio ficticio");
  await expect(page.getByRole("button", { name: "Editar Ejercicio ficticio", exact: true })).toBeVisible();
  await routineActions(page);
  await page.getByRole("button", { name: "Guardar una copia de Rutina de fuerza — 80 minutos", exact: true }).click();
  await expect(page.getByRole("button", { name: "Preparar rutina Copia · Rutina de fuerza — 80 minutos", exact: true })).toBeVisible();
  expect((await db.pool.query("SELECT count(*)::int n FROM training_routine_library WHERE family_id=$1", [owner.familyId])).rows[0].n).toBe(2);
  expect((await new AxeBuilder({ page }).include('[data-testid="routine-timer"]').analyze()).violations).toEqual([]);
  await page.reload(); await page.getByRole("button", { name: "Rutina de fuerza · 80 min", exact: true }).click();
  await page.getByRole("button", { name: "Ejercicios", exact: true }).click();
  await exerciseDetails(page, "Ejercicio ficticio");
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

test("initial errors never initialize data; retry and refresh preserve pending notes", async ({ page, context }) => {
  await openTimer(page, context, server, db);
  let fail = true;
  await page.route("**/api/training/timer/v2", route => fail && route.request().method() === "GET" ? route.fulfill({ status: 503, json: { error: "Carga ficticia no disponible" } }) : route.continue());
  await page.getByRole("button", { name: "Rutina de fuerza · 80 min", exact: true }).click();
  await expect(page.getByTestId("routine-timer").getByRole("alert")).toContainText("Carga ficticia no disponible");
  await expect(page.getByRole("button", { name: "Cargar rutina y ejercicios iniciales", exact: true })).toHaveCount(0);
  fail = false; await page.getByRole("button", { name: "Reintentar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sin rutina seleccionada", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Cargar rutina y ejercicios iniciales", exact: true }).focus(); await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Mi rutina", exact: true })).toBeFocused();
  await page.getByText("Mis notas para Rutina de fuerza — 80 minutos", { exact: true }).click();
  const note = page.getByLabel("Entrada en calor · vuelta 1 · Movilidad general · Movilidad general", { exact: true });
  await note.fill("Texto sintético pendiente");
  fail = true; await page.getByRole("button", { name: "Actualizar biblioteca", exact: true }).click();
  await expect(page.getByTestId("routine-timer").getByRole("alert")).toContainText("Se conserva");
  await expect(note).toHaveValue("Texto sintético pendiente");
  await page.getByRole("button", { name: "Rutinas", exact: true }).click();
  await expect(page.getByRole("button", { name: "Iniciar Rutina de fuerza — 80 minutos", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Ejercicios", exact: true }).click();
  await page.getByRole("button", { name: "Mi rutina", exact: true }).click();
  await expect(note).toHaveValue("Texto sintético pendiente");
  fail = false; await page.getByRole("button", { name: "Reintentar", exact: true }).click();
  await expect(note).toHaveValue("Texto sintético pendiente");
});

test("catalog search distinguishes ñ and accents, restores detail focus, and preserves a form across views", async ({ page, context }) => {
  await openTimer(page, context, server, db); await library(page);
  await page.getByRole("button", { name: "Ejercicios", exact: true }).click();
  await page.getByRole("button", { name: "Agregar ejercicio", exact: true }).click();
  await page.getByLabel("Nombre del ejercicio", { exact: true }).fill("Muñeca y bíceps ficticios");
  await page.getByLabel("Instrucciones del ejercicio", { exact: true }).fill("Movilidad sintética de prueba.");
  await page.getByRole("button", { name: "Mi rutina", exact: true }).click();
  await expect(page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Ejercicios", exact: true }).click();
  await expect(page.getByLabel("Nombre del ejercicio", { exact: true })).toHaveValue("Muñeca y bíceps ficticios");
  await page.getByRole("button", { name: "Guardar ejercicio", exact: true }).click();
  await page.getByRole("button", { name: "Volver a ejercicios", exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Buscar ejercicios", exact: true });
  await search.fill("  BICEPS FICTICIOS  ");
  const opener = page.getByRole("button", { name: "Ver ficha de Muñeca y bíceps ficticios", exact: true });
  await expect(opener).toBeVisible(); await opener.click();
  await expect(page.getByRole("heading", { name: "Muñeca y bíceps ficticios", exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Volver a ejercicios", exact: true }).click(); await expect(opener).toBeFocused();
  await search.fill("muneca"); await expect(opener).toHaveCount(0);
  await expect(page.getByText(/No encontramos ejercicios para/)).toBeVisible();
  await search.fill("MUN\u0303ECA"); await expect(opener).toBeVisible();
  await search.fill("movilidad sintética"); await expect(opener).toBeVisible();
  await page.getByRole("button", { name: "Limpiar búsqueda", exact: true }).click(); await expect(search).toHaveValue("");
});

test("one library-card activation starts the chosen configuration exactly once, including a recent copy", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page);
  await routineActions(page); await page.getByRole("button", { name: "Guardar una copia de Rutina de fuerza — 80 minutos", exact: true }).click();
  const name = "Copia · Rutina de fuerza — 80 minutos";
  let starts = 0;
  await page.route("**/api/training/timer/v2", route => { if (route.request().method() === "POST" && route.request().postDataJSON()?.action === "start") starts++; return route.continue(); });
  await page.getByRole("button", { name: `Iniciar ${name}`, exact: true }).evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await expect(page.getByTestId("timer-focus")).toBeVisible(); expect(starts).toBe(1);
  const sessions = (await db.pool.query("SELECT config FROM training_routine_sessions WHERE owner_member_id=$1", [owner.id])).rows;
  expect(sessions).toHaveLength(1); expect(sessions[0].config.name).toBe(name);
  await finishTimer(page); page.once("dialog", d => d.accept()); await page.getByRole("button", { name: "Descartar sesión", exact: true }).click();
  await page.getByRole("button", { name: "Rutinas", exact: true }).click(); await page.getByText("Mis sesiones recientes", { exact: true }).click();
  await page.getByRole("button", { name: `Usar copia de sesión ${name}`, exact: true }).click();
  await expect(page.getByText(/Copia de sesión · podés ejecutarla/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true }).click();
  await expect(page.getByTestId("timer-focus")).toBeVisible(); expect(starts).toBe(2);
});

test("deleting the selection is explicit; an empty catalog does not invalidate stored routine snapshots", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page);
  await db.pool.query("DELETE FROM training_exercise_library WHERE family_id=$1", [owner.familyId]);
  await page.getByRole("button", { name: "Actualizar biblioteca", exact: true }).click();
  await page.getByRole("button", { name: "Ejercicios", exact: true }).click(); await expect(page.getByText(/El catálogo está vacío/)).toBeVisible();
  await page.getByRole("button", { name: "Mi rutina", exact: true }).click(); await expect(page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true })).toBeEnabled();
  await routineActions(page); page.once("dialog", d => d.accept()); await page.getByRole("button", { name: "Eliminar rutina Rutina de fuerza — 80 minutos", exact: true }).click();
  await page.getByRole("button", { name: "Mi rutina", exact: true }).click(); await expect(page.getByRole("heading", { name: "Sin rutina seleccionada", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Elegir una rutina", exact: true }).click(); await page.getByLabel("Mostrar rutinas eliminadas", { exact: true }).check();
  await routineActions(page); await page.getByRole("button", { name: "Restaurar rutina Rutina de fuerza — 80 minutos", exact: true }).click();
  await page.getByRole("button", { name: "Mi rutina", exact: true }).click(); await expect(page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true })).toBeEnabled();
});

test("three strength views support keyboard, large text, touch targets and accessible mobile landscape and desktop layouts", async ({ page, context }, info) => {
  await openTimer(page, context, server, db); await library(page);
  for (const viewport of [{ width: 360, height: 640 }, { width: 667, height: 375 }, { width: 1440, height: 1000 }]) {
    await page.setViewportSize(viewport);
    for (const view of ["Mi rutina", "Rutinas", "Ejercicios"]) {
      const button = page.getByRole("button", { name: view, exact: true }); await button.focus(); await page.keyboard.press("Enter"); await expect(button).toHaveAttribute("aria-pressed", "true");
      if (view === "Ejercicios") { await expect(page.getByRole("searchbox", { name: "Buscar ejercicios", exact: true })).toBeInViewport({ ratio: 1 }); await page.getByRole("searchbox", { name: "Buscar ejercicios", exact: true }).fill("press"); }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (view === "Mi rutina" && viewport.width === 360) await expect(page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true })).toBeInViewport({ ratio: 1 });
      for (const control of await page.getByTestId("routine-timer").getByRole("button").all()) { const box = await control.boundingBox(); if (box) { expect(box.height).toBeGreaterThanOrEqual(44); expect(box.width).toBeGreaterThanOrEqual(44); } }
      expect((await new AxeBuilder({ page }).include('[data-testid="routine-timer"]').analyze()).violations).toEqual([]);
      await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); window.scrollTo(0, 0); });
      await page.screenshot({ path: info.outputPath(`strength-${view === "Mi rutina" ? "current" : view === "Rutinas" ? "routines" : "exercises"}-${viewport.width}.png`), fullPage: true });
    }
  }
  await page.setViewportSize({ width: 360, height: 640 }); await page.addStyleTag({ content: "html { font-size:200% !important; }" });
  for (const view of ["Mi rutina", "Rutinas", "Ejercicios"]) {
    await page.getByRole("button", { name: view, exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  expect((await new AxeBuilder({ page }).include('[data-testid="routine-timer"]').analyze()).violations).toEqual([]);
  await page.screenshot({ path: info.outputPath("strength-exercises-large-text.png"), fullPage: true });
  await exerciseDetails(page, "Press en media rodilla");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).include('[data-testid="routine-timer"]').analyze()).violations).toEqual([]);
  await page.screenshot({ path: info.outputPath("strength-detail-large-text.png"), fullPage: true });
  await page.getByRole("button", { name: "Editar Press en media rodilla", exact: true }).click();
  await page.getByLabel("Nombre del ejercicio", { exact: true }).focus(); await page.keyboard.press("Tab");
  await expect(page.getByLabel("Instrucciones del ejercicio", { exact: true })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).include('[data-testid="routine-timer"]').analyze()).violations).toEqual([]);
  await page.screenshot({ path: info.outputPath("strength-form-large-text.png"), fullPage: true });
});


test("a lost direct-start response retries the same session without duplicates", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page); await routineActions(page);
  const ids: string[] = [];
  await page.route("**/api/training/timer/v2", async route => {
    const body = route.request().method() === "POST" ? route.request().postDataJSON() : null;
    if (body?.action === "start") {
      ids.push(body.sessionId);
      if (ids.length === 1) { await route.fetch(); await route.abort("failed"); return; }
    }
    await route.continue();
  });
  const start = page.getByRole("button", { name: "Iniciar Rutina de fuerza — 80 minutos", exact: true });
  await start.click(); await expect(page.getByTestId("routine-timer").getByRole("alert")).toBeVisible(); await expect(start).toBeEnabled();
  await start.click(); await expect(page.getByTestId("timer-focus")).toBeVisible();
  expect(ids).toHaveLength(2); expect(ids[0]).toBe(ids[1]);
  expect((await db.pool.query("SELECT count(*)::int n FROM training_routine_sessions WHERE owner_member_id=$1", [owner.id])).rows[0].n).toBe(1);
});
