import { strengthRoutine } from "../../src/lib/training/routine-template";
import { ROUTINE_RECOVERY_KEY } from "../../src/lib/training/routine-recovery";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Locator } from "@playwright/test";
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
  await page.getByRole("button", { name: "Instrucciones", exact: true }).click();
  await expect(page.getByRole("region", { name: "Instrucciones de Fuerza", exact: true }).getByText("Mi adaptación ficticia", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cerrar instrucciones", exact: true }).click();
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
  await page.getByRole("button", { name: "Instrucciones", exact: true }).click();
  await expect(page.getByRole("region", { name: "Instrucciones de Fuerza", exact: true }).getByText("Mi adaptación ficticia", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cerrar instrucciones", exact: true }).click();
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

async function shortSession(page: Page, owner: { familyId: string }) {
  const config = strengthRoutine(); config.name = "Fuerza de ejemplo"; config.warmup = null; config.cooldown = null;
  config.circuits = [{ id: "example", name: "Circuito de ejemplo", blocks: [
    { id: "work", name: "Movilidad", kind: "work", durationSeconds: 5 }, { id: "rest", name: "Descanso", kind: "rest", durationSeconds: 3 },
  ], rounds: [{ id: "round", selections: { work: { exercise: { id: "mobility", name: "Movilidad suave", description: "Indicaciones ficticias para una práctica cómoda. ".repeat(20), stages: [], alternativeIds: [] }, stages: [] } } }] }];
  await db.pool.query("UPDATE training_routine_library SET config=$2,version=version+1 WHERE family_id=$1 AND id='strength-80-v1'", [owner.familyId, config]);
  await page.getByRole("button", { name: "Actualizar biblioteca", exact: true }).click();
  await expect(page.getByRole("region", { name: "Mi rutina", exact: true })).toContainText("Fuerza de ejemplo");
  await freezeTimerClock(page); await page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pausar", exact: true })).toBeVisible();
}
async function checkpoint(page: Page) { return page.evaluate(key => JSON.parse(localStorage.getItem(key)!), ROUTINE_RECOVERY_KEY); }
async function presentationCheck(page: Page, root: Locator, scale: number) {
  let fonts: { selector: string; size: number }[] = [];
  if (scale === 200) {
    const before = await root.getByRole("button").first().evaluate(node => parseFloat(getComputedStyle(node).fontSize));
    fonts = await root.evaluate(element => {
      const nodes = [element, ...element.querySelectorAll<HTMLElement>("*")], values = nodes.map(node => ({ node, size: parseFloat(getComputedStyle(node).fontSize) }));
      values.forEach(({ node, size }, index) => { node.dataset.textTestId = String(index); node.dataset.oldFont = node.style.getPropertyValue("font-size"); node.dataset.oldFontPriority = node.style.getPropertyPriority("font-size"); node.style.setProperty("font-size", `${size * 2}px`, "important"); });
      return values.map(({ size }, index) => ({ selector: `[data-text-test-id="${index}"]`, size }));
    });
    expect(await root.getByRole("button").first().evaluate(node => parseFloat(getComputedStyle(node).fontSize))).toBeCloseTo(before * 2, 1);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const small = await root.locator('button:visible, input:visible, select:visible').evaluateAll(nodes => nodes.filter(node => node.getBoundingClientRect().width < 44 || node.getBoundingClientRect().height < 44).map(node => node.textContent));
  expect(small).toEqual([]);
  expect((await new AxeBuilder({ page }).include('[data-testid="routine-timer"]').analyze()).violations).toEqual([]);
  return async () => {
    if (!fonts.length) return;
    await root.evaluate(element => {
      for (const node of [element, ...element.querySelectorAll<HTMLElement>("*")]) {
        if (node.dataset.oldFont === undefined) continue;
        if (node.dataset.oldFont) node.style.setProperty("font-size", node.dataset.oldFont, node.dataset.oldFontPriority); else node.style.removeProperty("font-size");
        delete node.dataset.textTestId; delete node.dataset.oldFont; delete node.dataset.oldFontPriority;
      }
    });
  };
}

test("instructions are read-only during work and pause, preserve frozen notes and keep the clock and registration exact", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page); await shortSession(page, owner);
  const focus = page.getByTestId("timer-focus"), before = await checkpoint(page);
  await focus.getByRole("button", { name: "Instrucciones", exact: true }).focus(); await page.keyboard.press("Enter");
  await expect(focus.getByRole("heading", { name: "Instrucciones y notas", exact: true })).toBeFocused();
  const panel = focus.getByRole("region", { name: "Instrucciones de Fuerza", exact: true });
  await expect(panel).toContainText("El reloj sigue en marcha."); await expect(focus).toHaveAttribute("data-paused", "false");
  await page.clock.runFor(1200); const after = await checkpoint(page);
  expect(after.config).toEqual(before.config); expect(after.library).toEqual(before.library); expect(after.sessionId).toBe(before.sessionId); expect(after.elapsedMs).toBeGreaterThan(before.elapsedMs); expect(after.pausedMs).toBe(before.pausedMs);
  await page.keyboard.press("Escape"); await expect(focus.getByRole("button", { name: "Instrucciones", exact: true })).toBeFocused();
  await focus.getByRole("button", { name: "Pausar", exact: true }).click();
  const paused = await checkpoint(page); await focus.getByRole("button", { name: "Instrucciones", exact: true }).click();
  await expect(panel).toContainText("La sesión está en pausa."); await page.clock.runFor(2000);
  await focus.getByRole("button", { name: "Cerrar instrucciones", exact: true }).click();
  await focus.getByRole("button", { name: "Reanudar", exact: true }).click(); await expect(focus.getByRole("button", { name: "Pausar", exact: true })).toBeVisible(); await page.clock.runFor(1000);
  await finishTimer(page); const summary = page.getByRole("region", { name: "Resumen de rutina", exact: true });
  await expect(summary.getByRole("heading", { name: "Rutina parcial", exact: true })).toBeFocused();
  const finished = await checkpoint(page); expect(finished.elapsedMs).toBe(paused.elapsedMs + 1000); expect(finished.pausedMs).toBeGreaterThanOrEqual(2000);
  await expect(summary).toContainText("Tiempo ejecutado: 0:03"); await expect(summary).toContainText("Las pausas del reloj no forman parte del tiempo ejecutado.");
  await page.clock.resume(); await summary.getByRole("button", { name: "Registrar en mi diario", exact: true }).click();
  await expect(summary.getByRole("status")).toHaveText("Registrada en tu diario.");
  const entries = (await db.pool.query("SELECT result FROM training_entries WHERE owner_member_id=$1", [owner.id])).rows;
  expect(entries).toHaveLength(1); expect(entries[0].result.durationSeconds).toBe(Math.max(1, Math.round(finished.elapsedMs / 1000)));
});

test("strength execution and partial complete pending and registered summaries are accessible across viewports and actual 200 percent text", async ({ page, context }, info) => {
  test.setTimeout(180_000);
  const owner = await openTimer(page, context, server, db); await library(page); await shortSession(page, owner); await page.clock.runFor(2000);
  const focus = page.getByTestId("timer-focus");
  await page.setViewportSize({ width: 360, height: 640 }); await expect(focus.locator("header")).toBeInViewport({ ratio: 1 }); await page.screenshot({ path: info.outputPath("session-work-mobile.png") });
  await focus.getByRole("button", { name: "Pausar", exact: true }).click(); await page.clock.resume();
  const viewports = { mobile: { width: 360, height: 640 }, landscape: { width: 667, height: 375 }, desktop: { width: 1440, height: 1000 } };
  for (const [name, viewport] of Object.entries(viewports)) {
    await page.setViewportSize(viewport);
    for (const scale of [100, 200]) {
      const restore = await presentationCheck(page, focus, scale);
      await expect(focus.getByRole("button", { name: "Reanudar", exact: true })).toBeInViewport();
      if (scale === 100) await expect(focus.locator('p[class*="hiitClock"]')).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: info.outputPath(`session-paused-${name}-${scale}.png`) });
      await focus.getByRole("button", { name: "Instrucciones", exact: true }).click(); await expect(focus.getByRole("region", { name: "Instrucciones de Fuerza", exact: true })).toBeVisible();
      expect((await new AxeBuilder({ page }).include('[data-testid="timer-focus"]').analyze()).violations).toEqual([]);
      await page.screenshot({ path: info.outputPath(`session-instructions-${name}-${scale}.png`) });
      await page.keyboard.press("Escape"); await expect(focus.getByRole("button", { name: "Instrucciones", exact: true })).toBeFocused(); await restore();
    }
  }
  await finishTimer(page); const summary = page.getByRole("region", { name: "Resumen de rutina", exact: true });
  for (const [name, viewport] of Object.entries(viewports)) {
    await page.setViewportSize(viewport);
    for (const scale of [100, 200]) {
      const restore = await presentationCheck(page, summary, scale); await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); window.scrollTo(0, 0); });
      await page.screenshot({ path: info.outputPath(`session-partial-${name}-${scale}.png`), fullPage: true }); await restore();
    }
  }
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
  await summary.getByRole("button", { name: "Repetir rutina", exact: true }).click(); await expect(focus.getByRole("button", { name: "Pausar", exact: true })).toBeVisible(); await page.clock.runFor(5500);
  await expect(focus).toHaveAttribute("data-stage", "rest"); await page.setViewportSize(viewports.mobile); await page.screenshot({ path: info.outputPath("session-rest-mobile.png") });
  await page.clock.runFor(2500); await expect(summary.getByRole("heading", { name: "Rutina completa", exact: true })).toBeVisible(); await expect(summary).toContainText("Tiempo ejecutado: 0:08");
  await page.clock.resume(); let lost = false;
  await page.route("**/api/training/timer/v2", async route => { if (route.request().postDataJSON()?.action === "register" && !lost) { lost = true; await route.fetch(); await route.abort("failed"); } else await route.continue(); });
  await summary.getByRole("button", { name: "Registrar en mi diario", exact: true }).click(); await expect(summary.getByRole("button", { name: "Reintentar registro", exact: true })).toBeEnabled();
  await expect(summary.getByLabel("Fecha del entrenamiento", { exact: true })).toBeDisabled(); await expect(summary.getByRole("button", { name: "Repetir rutina", exact: true })).toBeDisabled();
  await page.screenshot({ path: info.outputPath("session-pending-mobile.png"), fullPage: true });
  await summary.getByRole("button", { name: "Reintentar registro", exact: true }).click(); await expect(summary.getByRole("status")).toHaveText("Registrada en tu diario.");
  for (const [name, viewport] of Object.entries(viewports)) { await page.setViewportSize(viewport); const restore = await presentationCheck(page, summary, 200); await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); window.scrollTo(0, 0); }); await page.screenshot({ path: info.outputPath(`session-registered-${name}-200.png`), fullPage: true }); await restore(); }
  expect((await db.pool.query("SELECT count(*)::int AS count FROM training_entries WHERE owner_member_id=$1", [owner.id])).rows[0].count).toBe(1);
});
