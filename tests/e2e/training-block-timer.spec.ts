import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { diaryDatabase, diaryServer, diaryProfile } from "../training-diary-fixture.mjs";

let db: Awaited<ReturnType<typeof diaryDatabase>>, server: Awaited<ReturnType<typeof diaryServer>>;
test.skip(!process.env.FAMILY_UTILS_TEST_DATABASE_URL, "requires explicit isolated PostgreSQL");
test.beforeAll(async () => { db = await diaryDatabase(); server = await diaryServer(db.url, true, true, true, true); });
test.afterAll(async () => { await server?.close(); await db?.close(); });

async function openTimer(page: import("@playwright/test").Page, context: import("@playwright/test").BrowserContext, targetServer = server) {
  await db.pool.query("SELECT public.training_diary_transition()");
  const profile = await diaryProfile(targetServer, "Alex", db.pool);
  const cookies = profile.cookie.split("; ").map(item => { const [name, ...rest] = item.split("="); return { name, value: rest.join("="), url: targetServer.origin }; });
  await context.addCookies(cookies);
  await page.goto(`${targetServer.origin}/entrenamiento?seccion=temporizador`);
  await expect(page.getByRole("heading", { name: "Temporizador" })).toBeVisible();
}

async function openBlockTimer(page: import("@playwright/test").Page, context: import("@playwright/test").BrowserContext, targetServer = server) {
  await openTimer(page, context, targetServer);
  await page.getByRole("button", { name: "Por bloques" }).click();
  await expect(page.getByRole("heading", { name: "Temporizador por bloques" })).toBeVisible();
}

test("Por bloques muestra circuito inicial, accesibilidad y duración predeterminada de bloques nuevos", async ({ page, context }) => {
  await openTimer(page, context);
  await expect(page.getByRole("region", { name: "Programas de intervalos" }).getByRole("button")).toHaveCount(3);
  await expect(page.getByRole("button", { name: /Por bloques.*Circuito editable.*67:30 iniciales/ })).toBeVisible();
  await page.getByRole("button", { name: "Por bloques" }).click();
  await expect(page.getByRole("heading", { name: "Temporizador por bloques" })).toBeVisible();
  await page.getByRole("button", { name: "Volver a HIIT" }).click();
  await expect(page.getByRole("button", { name: "Iniciar entrenamiento" })).toBeVisible();
  await page.getByRole("button", { name: "Por bloques" }).click();
  await expect(page.getByText("Duración prevista: 67:30")).toBeVisible();
  await expect(page.getByLabel("Cambio (segundos)")).toHaveValue("3");
  await expect(page.getByLabel("Duración del bloque 1 (segundos)")).toHaveValue("300");
  await expect(page.getByLabel("Omitir el último descanso al finalizar el circuito")).toBeChecked();
  const results = await new AxeBuilder({ page }).include('[data-testid="block-timer-screen"]').analyze();
  expect(results.violations).toEqual([]);
  await page.getByRole("button", { name: "Agregar bloque" }).click();
  await expect(page.getByLabel("Duración del bloque 8 (segundos)")).toHaveValue("300");
});

test("Por bloques permite ordenar, pausar, reanudar y revisar una sesión parcial", async ({ page, context }) => {
  await openBlockTimer(page, context);
  await page.getByRole("button", { name: "Subir bloque 2" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Nombre", { exact: false }).first()).toHaveValue("Descanso");
  await page.getByRole("button", { name: "Bajar bloque 1" }).focus();
  await page.keyboard.press("Enter");
  for (let index = 0; index < 6; index++) await page.getByRole("button", { name: "Eliminar" }).last().click();
  await page.getByLabel("Duración del bloque 1 (segundos)").fill("5");
  await page.getByLabel("Vueltas").fill("1");
  await page.getByLabel("Cambio (segundos)").fill("0");
  await page.getByLabel("Duración del bloque 1 (segundos)").fill("0");
  await expect(page.getByRole("button", { name: "Iniciar circuito" })).toBeDisabled();
  await page.getByLabel("Duración del bloque 1 (segundos)").fill("5");
  await page.getByRole("button", { name: "Volver a HIIT" }).click();
  await page.getByRole("button", { name: "Por bloques" }).click();
  await expect(page.getByLabel("Duración del bloque 1 (segundos)")).toHaveValue("5");
  await page.getByRole("button", { name: "Iniciar circuito" }).click();
  await page.waitForTimeout(1100);
  await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
  await expect(page.getByRole("button", { name: "Reanudar" })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Sesión pausada");
  await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" }); document.dispatchEvent(new Event("visibilitychange")); });
  await page.getByRole("button", { name: "Reanudar" }).click();
  await page.waitForTimeout(1100);
  await page.getByRole("button", { name: "Más opciones", exact: true }).click();
  await page.getByRole("button", { name: "Terminar y revisar" }).click();
  await expect(page.getByRole("heading", { name: "Circuito parcial" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Registrar en mi diario" })).toBeEnabled();
  await page.getByRole("button", { name: "Registrar en mi diario" }).click();
  await expect(page.getByLabel("¿Qué hiciste?")).toHaveValue(/Entrenamiento por bloques/);
  await expect(page.getByLabel("Duración (minutos, opcional)")).toHaveValue("1");
  await page.getByRole("button", { name: "Guardar actividad" }).click();
  await expect(page.getByText("Sesión registrada en el diario.")).toBeVisible();
  await page.getByRole("button", { name: "Cambiar a HIIT" }).click();
  await expect(page.getByRole("button", { name: "Iniciar entrenamiento" })).toBeVisible();
  await page.getByRole("button", { name: "Por bloques" }).click();
  await expect(page.getByRole("heading", { name: "Temporizador por bloques" })).toBeVisible();
});

test("Por bloques permite pausar durante Cambio y retoma el tiempo restante", async ({ page, context }) => {
  await openBlockTimer(page, context);
  await page.getByLabel("Duración del bloque 1 (segundos)").fill("2");
  await page.getByLabel("Vueltas").fill("1");
  await page.getByRole("button", { name: "Iniciar circuito" }).click();
  await expect(page.getByText("CAMBIO", { exact: true })).toBeVisible({ timeout: 5000 });
  await expect(page.locator("p[class*=hiitClock]")).toHaveCount(0);
  await page.getByRole("button", { name: "Pausar" }).click();
  await expect(page.getByRole("status")).toContainText("Sesión pausada. Cambio.");
  await page.waitForTimeout(1100);
  await expect(page.locator("p[class*=hiitStage]")).toHaveText("PAUSADO · CAMBIO");
  await expect(page.locator("p[class*=hiitClock]")).toHaveCount(0);
  await page.getByRole("button", { name: "Reanudar" }).click();
  await expect(page.getByRole("status")).toContainText("Descanso", { timeout: 5000 });
  await page.getByRole("button", { name: "Más opciones", exact: true }).click();
  await page.getByRole("button", { name: "Terminar y revisar" }).click();
});

test("Por bloques resume el circuito largo sin truncar los tiempos ejecutados", async ({ page, context }) => {
  await openBlockTimer(page, context);
  const longName = `Ejercicio ${"ficticio ".repeat(8)}`.slice(0, 80);
  await page.locator('input[maxlength="80"]').first().fill(longName);
  for (let count = 7; count < 50; count++) {
    await page.getByRole("button", { name: "Agregar bloque" }).click();
    await page.locator('input[maxlength="80"]').last().fill(longName);
  }
  await page.getByLabel("Duración del bloque 1 (segundos)", { exact: true }).fill("3");
  await page.getByLabel("Vueltas").fill("1");
  await page.getByRole("button", { name: "Iniciar circuito" }).click();
  await page.waitForTimeout(1100);
  await page.getByRole("button", { name: "Más opciones", exact: true }).click();
  await page.getByRole("button", { name: "Terminar y revisar" }).click();
  await page.getByRole("button", { name: "Registrar en mi diario" }).click();
  const diaryText = page.getByLabel("¿Qué hiciste?");
  await expect(diaryText).toHaveValue(/Circuito \(50 bloques\).*nombres resumidos/s);
  await expect(diaryText).toHaveValue(/Ejecutado: trabajo .*; descansos .*; cambios .*; pausas/s);
});

test("Por bloques permite revisar el resumen pero bloquea el registro en modo de consulta", async ({ page, context }) => {
  const readOnlyServer = await diaryServer(db.url, false, true, true, true);
  try {
    await openBlockTimer(page, context, readOnlyServer);
    await expect(page.getByText("Modo de consulta: los cambios son temporales y se pierden al recargar.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Guardar como nuevo", exact: true })).toBeDisabled();
    await page.getByLabel("Vueltas", { exact: true }).fill("2");
    await page.reload();
    await page.getByRole("button", { name: "Por bloques" }).click();
    await expect(page.getByLabel("Vueltas", { exact: true })).toHaveValue("6");
    await page.getByLabel("Duración del bloque 1 (segundos)").fill("3");
    await page.getByLabel("Vueltas").fill("1");
    await page.getByRole("button", { name: "Iniciar circuito" }).click();
    await page.waitForTimeout(1100);
    await page.getByRole("button", { name: "Más opciones", exact: true }).click();
    await page.getByRole("button", { name: "Terminar y revisar" }).click();
    await expect(page.getByRole("button", { name: "Registrar en mi diario" })).toBeDisabled();
    await expect(page.getByText("Modo de consulta: podés revisar el resumen, pero no registrar en el diario.")).toBeVisible();
  } finally {
    await readOnlyServer.close();
  }
});

test("Bloques recupera borradores y modo, guarda variantes y confirma cargar sobre cambios", async ({ page, context }) => {
  await openBlockTimer(page, context);
  await page.getByLabel("Vueltas", { exact: true }).fill("2");
  await expect(page.getByTestId("timer-save-status")).toHaveText("Borrador guardado");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Temporizador por bloques" })).toBeVisible();
  await expect(page.getByLabel("Vueltas", { exact: true })).toHaveValue("2");
  page.once("dialog", dialog => dialog.accept("  Circuito   diario  "));
  await page.getByRole("button", { name: "Guardar como nuevo" }).click();
  await expect(page.getByRole("button", { name: "Actualizar guardado" })).toBeVisible();
  await page.getByText("Guardados (1)", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Cargar Circuito diario", exact: true })).toBeVisible();
  await page.getByLabel("Vueltas", { exact: true }).fill("3");
  page.once("dialog", dialog => dialog.dismiss());
  await page.getByRole("button", { name: "Cargar Circuito diario", exact: true }).click();
  await expect(page.getByLabel("Vueltas", { exact: true })).toHaveValue("3");
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Cargar Circuito diario", exact: true }).click();
  await expect(page.getByLabel("Vueltas", { exact: true })).toHaveValue("2");
  await expect(page.getByRole("heading", { name: "Por bloques", exact: true })).toBeFocused();
  // Own renames must renew the origin version before the next update.
  page.once("dialog", dialog => dialog.accept("Circuito renombrado"));
  await page.getByRole("button", { name: "Renombrar Circuito diario", exact: true }).click();
  await page.getByLabel("Vueltas", { exact: true }).fill("3");
  await page.getByRole("button", { name: "Actualizar guardado" }).click();
  await expect(page.getByRole("button", { name: "Cargar Circuito renombrado", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cargar versión remota", exact: true })).toHaveCount(0);
  await expect(page.getByTestId("timer-save-status")).toHaveText("Borrador guardado");
  // Reload restores the current draft as the new baseline, so loading needs no confirmation.
  await page.reload();
  await expect(page.getByLabel("Vueltas", { exact: true })).toHaveValue("3");
  await page.getByText("Guardados (1)", { exact: true }).click();
  let confirmed = false;
  const unexpected = async (dialog: import("@playwright/test").Dialog) => { confirmed = true; await dialog.dismiss(); };
  page.on("dialog", unexpected);
  await page.getByRole("button", { name: "Cargar Circuito renombrado", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Por bloques", exact: true })).toBeFocused();
  expect(confirmed).toBe(false); page.off("dialog", unexpected);
  const results = await new AxeBuilder({ page }).include('[data-testid="block-timer-screen"]').analyze(); expect(results.violations).toEqual([]);
});

test("Bloques autoguarda más de cuatro horas y números vacíos sin habilitar inicio ni guardado permanente", async ({ page, context }) => {
  await openBlockTimer(page, context);
  await page.getByLabel("Vueltas", { exact: true }).fill("100");
  await expect(page.getByTestId("timer-save-status")).toHaveText("Borrador guardado");
  await expect(page.getByRole("button", { name: "Iniciar circuito", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Guardar como nuevo", exact: true })).toBeDisabled();
  await page.reload();
  await expect(page.getByLabel("Vueltas", { exact: true })).toHaveValue("100");
  await page.getByLabel("Duración del bloque 1 (segundos)").fill("");
  await expect(page.getByTestId("timer-save-status")).toHaveText("Borrador guardado");
  await page.reload();
  await expect(page.getByLabel("Duración del bloque 1 (segundos)")).toHaveValue("");
});

test("Bloques registra recientes al iniciar y permite recuperar su copia", async ({ page, context }) => {
  await openBlockTimer(page, context);
  for (let index = 0; index < 6; index++) await page.getByRole("button", { name: "Eliminar", exact: true }).last().click();
  await page.getByLabel("Duración del bloque 1 (segundos)").fill("1");
  await page.getByLabel("Vueltas", { exact: true }).fill("1");
  await page.getByRole("button", { name: "Iniciar circuito", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Circuito completo", exact: true })).toBeVisible();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  await page.getByText("Recientes (1)", { exact: true }).click();
  await expect(page.getByRole("region", { name: "Mis circuitos", exact: true }).getByText("1 bloque · 1 vuelta · 0:01", { exact: true })).toBeVisible();
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Cargar reciente 1", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Por bloques", exact: true })).toBeFocused();
  await expect(page.getByRole("button", { name: "Actualizar guardado", exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Duración del bloque 1 (segundos)")).toHaveValue("1");
});
