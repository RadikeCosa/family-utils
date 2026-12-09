import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { diaryDatabase, diaryServer } from "../training-diary-fixture.mjs";
import { INITIAL_BLOCK_CONFIG } from "../../src/lib/training/block-timer";
import { editStep, finishTimer, freezeTimerClock, openTimer } from "../helpers/training-timer";

let db: Awaited<ReturnType<typeof diaryDatabase>>, server: Awaited<ReturnType<typeof diaryServer>>;
test.skip(!process.env.FAMILY_UTILS_TEST_DATABASE_URL, "requires explicit isolated PostgreSQL");
test.beforeAll(async () => { db = await diaryDatabase(); server = await diaryServer(db.url, true, true, true, true); });
test.afterAll(async () => { await server?.close(); await db?.close(); });

test("secuencia única: edición compacta, errores, teclado y accesibilidad móvil", async ({ page, context }, info) => {
  await openTimer(page, context, server, db);
  await expect(page.getByRole("heading", { name: "Temporizador", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Editar paso/ })).toHaveCount(1);
  await expect(page.getByText("1 min", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Fuerza|^Por bloques|^Intervalos/ })).toHaveCount(0);
  await page.getByRole("button", { name: /^Editar paso 1:/ }).click();
  await page.getByLabel("Minutos", { exact: true }).fill("60");
  await page.getByLabel("Segundos", { exact: true }).fill("1");
  await expect(page.getByText(/Con 60 minutos, los segundos deben ser 0/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Guardar temporizador", exact: true })).toBeDisabled();
  await page.screenshot({ path: info.outputPath("sequence-error.png"), fullPage: true });
  await page.getByLabel("Segundos", { exact: true }).fill("0");
  await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toBeEnabled();
  await page.getByLabel("Segundos", { exact: true }).press("Enter");
  await expect(page.getByRole("button", { name: /^Editar paso 1:/ })).toBeFocused();
  await page.getByRole("button", { name: "Agregar descanso", exact: true }).click();
  await page.getByRole("button", { name: "Subir paso 2" }).focus(); await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Editar paso 1", exact: true }).getByLabel("Nombre", { exact: true })).toHaveValue("Descanso");
  await page.getByRole("button", { name: "Bajar paso 1" }).click();
  await page.getByRole("button", { name: "Listo", exact: true }).click();
  await page.getByLabel("Repeticiones", { exact: true }).fill("5");
  await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toBeDisabled();
  await page.getByLabel("Repeticiones", { exact: true }).fill("1");
  expect((await new AxeBuilder({ page }).include('[data-testid="block-timer-screen"]').analyze()).violations).toEqual([]);
  await page.screenshot({ path: info.outputPath("sequence-editor.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("borrador antiguo se restaura íntegro con modo Fuerza y total 67:30", async ({ page, context }) => {
  const profile = await openTimer(page, context, server, db);
  await db.pool.query("INSERT INTO training_timer_drafts(owner_member_id,family_id,config,version) VALUES($1,$2,$3,7)", [profile.id, profile.familyId, INITIAL_BLOCK_CONFIG]);
  await db.pool.query("INSERT INTO training_timer_preferences(owner_member_id,family_id,mode) VALUES($1,$2,'strength')", [profile.id, profile.familyId]);
  await page.reload();
  await expect(page.getByRole("button", { name: /^Editar paso/ })).toHaveCount(7);
  await expect(page.getByText("1 h 7 min 30 s", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Repeticiones", { exact: true })).toHaveValue("6");
  await page.getByText("Más ajustes", { exact: true }).click();
  await expect(page.getByLabel("Tiempo entre pasos (segundos)")).toHaveValue("3");
  await expect(page.getByLabel("Omitir descanso final")).toBeChecked();
  await page.getByRole("button", { name: /^Editar paso 1:/ }).click();
  await expect(page.getByLabel("Minutos", { exact: true })).toHaveValue("05");
  await expect(page.getByLabel("Segundos", { exact: true })).toHaveValue("00");
});

test("biblioteca: crear, actualizar, guardar copia, renombrar, cargar y eliminar", async ({ page, context }) => {
  await openTimer(page, context, server, db);
  await page.getByRole("button", { name: "Mis temporizadores", exact: true }).click();
  await expect(page.getByText("Todavía no guardaste temporizadores.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Volver al temporizador", exact: true }).click();
  await page.getByRole("button", { name: "Guardar temporizador", exact: true }).click();
  await page.getByLabel("Nombre del temporizador").fill("Mi timer");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Actualizar", exact: true })).toBeVisible();
  await editStep(page, 1, 90);
  await page.getByRole("button", { name: "Actualizar", exact: true }).click();
  await expect(page.getByTestId("timer-save-status")).toContainText(/guardado|Borrador/);
  await page.getByRole("button", { name: "Guardar una copia", exact: true }).click();
  await page.getByLabel("Nombre del temporizador").fill("Otra copia");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await page.getByRole("button", { name: "Mis temporizadores", exact: true }).click();
  const item = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Mi timer", exact: true }) });
  await item.getByText("Más opciones", { exact: false }).click();
  await item.getByRole("button", { name: "Renombrar Mi timer", exact: true }).click();
  await page.getByLabel("Nombre del temporizador").fill("Renombrado");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await page.getByRole("button", { name: "Cargar Renombrado", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Temporizador", exact: true })).toBeFocused();
  await expect(page.getByRole("button", { name: /^Editar paso 1:/ })).toContainText("01:30");
  await page.getByRole("button", { name: "Mis temporizadores", exact: true }).click();
  const renamed = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Renombrado", exact: true }) });
  await renamed.getByText("Más opciones", { exact: false }).click();
  page.once("dialog", dialog => dialog.accept());
  await renamed.getByRole("button", { name: "Eliminar Renombrado", exact: true }).click();
  await expect(page.getByRole("button", { name: "Cargar Renombrado", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cargar Otra copia", exact: true })).toBeVisible();
});

test("Nuevo confirma cambios aun autoguardados y los incompletos se recuperan", async ({ page, context }) => {
  await openTimer(page, context, server, db);
  await editStep(page, 1, 90);
  await expect(page.getByTestId("timer-save-status")).toContainText("Borrador guardado");
  page.once("dialog", dialog => dialog.dismiss());
  await page.getByRole("button", { name: "Nuevo", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Editar paso 1:/ })).toContainText("01:30");
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Nuevo", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Editar paso 1:/ })).toContainText("01:00");
  await page.getByRole("button", { name: /^Editar paso 1:/ }).click();
  await page.getByLabel("Minutos", { exact: true }).fill("");
  await expect(page.getByTestId("timer-save-status")).toContainText("Borrador guardado");
  await page.reload();
  await expect(page.getByRole("button", { name: /^Editar paso 1:/ })).toContainText("Pendiente");
  await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toBeDisabled();
});

test("ejecución: pausa al ocultarse, cambio sin reloj, parcial y repetición", async ({ page, context }, info) => {
  await openTimer(page, context, server, db);
  await editStep(page, 1, 1, "Bici");
  await page.getByRole("button", { name: "Agregar ejercicio", exact: true }).click();
  await page.getByLabel("Minutos", { exact: true }).fill("0"); await page.getByLabel("Segundos", { exact: true }).fill("5");
  await page.getByRole("button", { name: "Listo", exact: true }).click();
  await page.getByText("Más ajustes", { exact: true }).click(); await page.getByLabel("Tiempo entre pasos (segundos)").fill("3");
  await freezeTimerClock(page);
  await page.getByRole("button", { name: "Iniciar", exact: true }).click();
  await page.clock.runFor(1500);
  await expect(page.getByTestId("timer-focus")).toHaveAttribute("data-stage", "change");
  await expect(page.locator('p[class*="hiitClock"]')).toHaveCount(0);
  await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
  await expect(page.getByRole("button", { name: "Reanudar", exact: true })).toBeVisible();
  await page.clock.runFor(1000);
  await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" }); document.dispatchEvent(new Event("visibilitychange")); });
  await page.getByRole("button", { name: "Reanudar", exact: true }).click();
  await page.clock.runFor(3000);
  await expect(page.getByText("Tiempo restante", { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("sequence-running.png") });
  await finishTimer(page);
  await expect(page.getByRole("heading", { name: "Sesión parcial", exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath("summary-partial.png"), fullPage: true });
  await expect(page.getByRole("button", { name: "Registrar en mi diario", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Repetir", exact: true }).click();
  await expect(page.getByTestId("focus-activity").getByRole("heading", { name: "Bici", exact: true })).toBeVisible();
});

test("presentación: controles móviles, horizontal, zoom 200% y biblioteca accesible", async ({ page, context }, info) => {
  await openTimer(page, context, server, db);
  for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 640 }, { width: 667, height: 375 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport); await page.evaluate(() => scrollTo(0, 0));
    await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`setup-${viewport.width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 360, height: 640 });
  await page.getByRole("button", { name: /^Editar paso 1:/ }).click();
  await page.evaluate(() => { document.documentElement.style.fontSize = "32px"; });
  await expect(page.getByLabel("Minutos", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("editor-200-percent.png"), fullPage: true });
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  await page.getByRole("button", { name: "Listo", exact: true }).click();
  await page.getByRole("button", { name: "Mis temporizadores", exact: true }).click();
  expect((await new AxeBuilder({ page }).include('[data-testid="block-timer-screen"]').analyze()).violations).toEqual([]);
  await page.screenshot({ path: info.outputPath("library-empty.png"), fullPage: true });
  await page.getByRole("button", { name: "Volver al temporizador", exact: true }).click();
  await freezeTimerClock(page); await page.getByRole("button", { name: "Iniciar", exact: true }).click();
  for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 640 }, { width: 667, height: 375 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    await expect(page.getByRole("button", { name: "Pausar", exact: true })).toBeInViewport();
    await expect(page.getByTestId("timer-focus").getByText("Repetición 1 de 1", { exact: true })).toBeInViewport();
    await expect(page.locator('p[class*="hiitClock"]')).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.getByRole("navigation", { name: "Navegación de la página" })).toBeHidden();
    await page.screenshot({ path: info.outputPath(`running-${viewport.width}.png`) });
  }
  await page.clock.resume();
  expect((await new AxeBuilder({ page }).include('[data-testid="timer-focus"]').analyze()).violations).toEqual([]);
});


test("conflicto de borrador conserva la edición y exige elegir la versión", async ({ page, context }, info) => {
  const profile = await openTimer(page, context, server, db);
  await editStep(page, 1, 90);
  await expect(page.getByTestId("timer-save-status")).toContainText("Borrador guardado");
  await db.pool.query("UPDATE training_timer_drafts SET config=$2,version=version+1 WHERE owner_member_id=$1", [profile.id, { blocks: [{ name: "Remoto", kind: "work", durationSeconds: 45 }], rounds: 1, changeSeconds: 0, omitFinalRest: false }]);
  await editStep(page, 1, 60);
  await expect(page.getByRole("region", { name: "Conflicto del temporizador", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Editar paso 1:/ })).toContainText("01:00");
  await page.screenshot({ path: info.outputPath("draft-conflict.png"), fullPage: true });
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Cargar versión remota", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Editar paso 1: Remoto/ })).toContainText("00:45");
  await expect(page.getByRole("region", { name: "Conflicto del temporizador", exact: true })).toHaveCount(0);
});
