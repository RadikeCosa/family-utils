import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { diaryDatabase, diaryServer } from "../training-diary-fixture.mjs";
import { editStep, finishTimer, freezeTimerClock, openTimer } from "../helpers/training-timer";
let db: Awaited<ReturnType<typeof diaryDatabase>>, server: Awaited<ReturnType<typeof diaryServer>>;
test.skip(!process.env.FAMILY_UTILS_TEST_DATABASE_URL, "requires explicit isolated PostgreSQL");
test.beforeAll(async () => { db = await diaryDatabase(); server = await diaryServer(db.url, true, true, true, true); });
test.afterAll(async () => { await server?.close(); await db?.close(); });

test("intervalos se preparan en la secuencia sin HIIT ni preparación independiente", async ({ page, context }) => {
  await openTimer(page, context, server, db);
  await editStep(page, 1, 40);
  await page.getByRole("button", { name: "Agregar descanso", exact: true }).click();
  await page.getByLabel("Minutos", { exact: true }).fill("0"); await page.getByLabel("Segundos", { exact: true }).fill("20");
  await page.getByRole("button", { name: "Listo", exact: true }).click();
  await page.getByLabel("Repeticiones", { exact: true }).fill("8");
  await page.getByText("Más ajustes", { exact: true }).click(); await page.getByLabel("Omitir descanso final").check();
  await expect(page.getByText("7 min 40 s", { exact: true })).toBeVisible();
  await expect(page.getByLabel(/Preparación/)).toHaveCount(0);
  await page.getByLabel("Tiempo entre pasos (segundos)").fill("3");
  await expect(page.getByText("8 min 22 s", { exact: true })).toBeVisible();
});

test("cerrar una fila no roba el foco al editar repeticiones aunque se demore un fotograma", async ({ page, context }) => {
  await openTimer(page, context, server, db);
  await page.getByRole("button", { name: /^Editar paso 1:/ }).click();
  await page.evaluate(() => {
    const original = window.requestAnimationFrame;
    const callbacks: FrameRequestCallback[] = [];
    window.requestAnimationFrame = callback => callbacks.push(callback);
    (window as unknown as { finishQueuedFrames: () => void }).finishQueuedFrames = () => {
      window.requestAnimationFrame = original;
      callbacks.forEach(callback => callback(performance.now()));
    };
  });
  await page.getByRole("button", { name: "Listo", exact: true }).click();
  const repetitions = page.getByLabel("Repeticiones", { exact: true });
  await repetitions.fill("8");
  await page.evaluate(() => (window as unknown as { finishQueuedFrames: () => void }).finishQueuedFrames());
  await expect(repetitions).toBeFocused();
  await expect(repetitions).toHaveValue("8");
  await expect(page.getByText("8 min", { exact: true })).toBeVisible();
});

test("sesión completa: doble envío y respuesta perdida registran una sola actividad y conservan segundos", async ({ page, context }) => {
  const profile = await openTimer(page, context, server, db);
  await editStep(page, 1, 2);
  await freezeTimerClock(page);
  await page.getByRole("button", { name: "Iniciar", exact: true }).click(); await page.clock.runFor(2200);
  await expect(page.getByRole("heading", { name: "Sesión completa", exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("summary-complete.png"), fullPage: true });
  await page.getByRole("button", { name: "Registrar en mi diario", exact: true }).click();
  await expect(page.getByLabel("¿Qué hiciste?")).toHaveValue(/Entrenamiento con temporizador/);
  await page.clock.resume();
  expect((await new AxeBuilder({ page }).include('[data-testid="timer-diary"]').analyze()).violations).toEqual([]);
  const bodies: {operationKey: string}[] = [];
  await page.route("**/api/training/entries", async route => {
    if (route.request().method() !== "POST") return route.continue();
    bodies.push(route.request().postDataJSON());
    const response = await route.fetch();
    if (bodies.length === 1) await route.abort("failed"); else await route.fulfill({ response });
  });
  await page.getByRole("button", { name: "Guardar actividad", exact: true }).evaluate(button => { const form = button.closest("form")!; form.requestSubmit(); form.requestSubmit(); });
  await expect(page.getByRole("button", { name: "Reintentar guardado", exact: true })).toBeEnabled();
  expect(bodies).toHaveLength(1);
  await page.getByRole("button", { name: "Reintentar guardado", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sesión registrada", exact: true })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("summary-registered.png"), fullPage: true });
  expect(bodies).toHaveLength(2); expect(bodies[1].operationKey).toEqual(bodies[0].operationKey);
  await expect(page.getByRole("button", { name: "Registrar en mi diario", exact: true })).toHaveCount(0);
  const entries = await db.pool.query("SELECT result FROM training_entries WHERE owner_member_id=$1", [profile.id]);
  expect(entries.rows).toHaveLength(1); expect(entries.rows[0].result.durationSeconds).toBe(2);
});

for (const milliseconds of [0, 999, 1000]) test(`finalización parcial con ${milliseconds} ms de ejercicio`, async ({ page, context }) => {
  await openTimer(page, context, server, db);
  await freezeTimerClock(page);
  await page.getByRole("button", { name: "Iniciar", exact: true }).click();
  await page.clock.runFor(milliseconds);
  await finishTimer(page);
  const register = page.getByRole("button", { name: "Registrar en mi diario", exact: true });
  if (milliseconds < 1000) {
    await expect(register).toBeDisabled();
    await page.getByText("Ver tiempos ejecutados", { exact: true }).click();
    await expect(page.getByText(milliseconds ? "Ejercicio: menos de 1 s" : "Ejercicio: 0 s", { exact: true })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("summary-short.png"), fullPage: true });
    await expect(page.getByText("No se puede registrar esta sesión: completá al menos 1 segundo de ejercicio.", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Volver al temporizador", exact: true }).click();
    await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toBeEnabled();
  } else {
    await expect(register).toBeEnabled();
    await register.click(); await page.getByRole("button", { name: "Cancelar", exact: true }).click();
    await register.click(); await expect(page.getByLabel("¿Qué hiciste?")).toHaveValue(/Entrenamiento con temporizador/);
    await page.getByLabel("Duración (minutos, opcional)").fill("2");
    await page.getByRole("button", { name: "Guardar actividad", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Sesión registrada", exact: true })).toBeVisible();
    await expect(page.getByText("2 min", { exact: true })).toBeVisible();
  }
});
