import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { diaryDatabase, diaryProfile, diaryServer } from "../training-diary-fixture.mjs";
import { openTimer, freezeTimerClock } from "../helpers/training-timer";
import { strengthRoutine } from "../../src/lib/training/routine-template";
import { createRoutineRun, generateRoutinePhases } from "../../src/lib/training/routine-timer";
import { checkpointRoutine, ROUTINE_RECOVERY_KEY } from "../../src/lib/training/routine-recovery";

let db: Awaited<ReturnType<typeof diaryDatabase>>, server: Awaited<ReturnType<typeof diaryServer>>;
test.skip(!process.env.FAMILY_UTILS_TEST_DATABASE_URL, "requires explicit isolated PostgreSQL");
test.beforeAll(async () => { db = await diaryDatabase(); server = await diaryServer(db.url, true, true, true, true); });
test.afterAll(async () => { await server?.close(); await db?.close(); });

async function openRoutine(page: Page) {
  await page.getByRole("button", { name: "Rutina de fuerza · 80 min", exact: true }).click();
  await expect(page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true })).toBeEnabled();
}
async function seedRecovery(page: Page, profile: { id: string; familyId: string }, elapsedMs: number) {
  if (await page.getByTestId("timer-focus").count()) {
    await page.getByRole("button", { name: "Más opciones", exact: true }).click();
    page.once("dialog", dialog => dialog.accept());
    await page.getByRole("button", { name: "Descartar sesión", exact: true }).click();
    await expect(page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true })).toBeVisible();
  }
  const config = strengthRoutine(), clock = createRoutineRun(config, 0);
  clock.elapsedMs = elapsedMs; clock.firstWorkAt = Date.now() - elapsedMs;
  const value = checkpointRoutine(`family-navigation:v1:${profile.familyId}:${profile.id}`, "f0000000-0000-4000-8000-000000000001", config, clock, "run");
  await page.evaluate(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), { key: ROUTINE_RECOVERY_KEY, value });
  await page.reload();
  await expect(page.getByRole("button", { name: "Recuperar en pausa", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Recuperar en pausa", exact: true }).click();
  await expect(page.getByRole("button", { name: "Reanudar", exact: true })).toBeVisible();
}

test("fixed routine does not overwrite the old draft; setup and execution are accessible", async ({ page, context }, info) => {
  const profile = await openTimer(page, context, server, db);
  const before = await db.pool.query("SELECT config FROM training_timer_drafts WHERE owner_member_id=$1", [profile.id]);
  await openRoutine(page);
  await expect(page.getByRole("heading", { name: "Rutina de fuerza — 80 minutos", exact: true })).toBeVisible();
  await freezeTimerClock(page);
  await page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Movilidad general", exact: true })).toBeVisible();
  await expect(page.getByTestId("timer-focus")).toContainText("Tiempo restante");
  await page.clock.runFor(1500);
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  await page.clock.resume();
  expect((await new AxeBuilder({ page }).include('[data-testid="routine-timer"]').analyze()).violations).toEqual([]);
  for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 640 }, { width: 667, height: 375 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    await expect(page.getByRole("button", { name: "Reanudar", exact: true })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`routine-${viewport.width}.png`), fullPage: true });
  }
  expect((await db.pool.query("SELECT config FROM training_timer_drafts WHERE owner_member_id=$1", [profile.id])).rows).toEqual(before.rows);
});

test("reload offers recovery, returns paused at saved position and does not write the diary", async ({ page, context }) => {
  const profile = await openTimer(page, context, server, db); await openRoutine(page);
  await freezeTimerClock(page);
  await page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pausar", exact: true })).toBeVisible();
  await page.clock.runFor(3500);
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  await page.clock.runFor(5000);
  await page.evaluate(() => { window.dispatchEvent(new Event("pagehide")); });
  const before = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), ROUTINE_RECOVERY_KEY);
  expect(before.pausedMs).toBeGreaterThanOrEqual(5000);
  await page.clock.resume();
  await page.reload();
  await page.getByRole("button", { name: "Recuperar en pausa", exact: true }).click();
  await expect(page.getByTestId("timer-focus")).toHaveAttribute("data-paused", "true");
  const after = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), ROUTINE_RECOVERY_KEY);
  expect(after.sessionId).toBe(before.sessionId); expect(after.elapsedMs).toBe(before.elapsedMs); expect(after.pausedMs).toBeGreaterThanOrEqual(before.pausedMs);
  await expect(page.getByRole("button", { name: "Registrar en mi diario", exact: true })).toHaveCount(0);
  expect((await db.pool.query("SELECT count(*)::int AS count FROM training_entries WHERE owner_member_id=$1", [profile.id])).rows[0].count).toBe(0);
});

test("side change preserves block time and shows safe press transition; cooldown has no pace stages", async ({ page, context }, info) => {
  const profile = await openTimer(page, context, server, db);
  const phases = generateRoutinePhases(strengthRoutine()), press = phases.find(phase => phase.exerciseId === "press-kneeling")!;
  await seedRecovery(page, profile, press.blockStartMs + 44_000);
  await expect(page.getByTestId("focus-activity")).toContainText("DERECHO");
  await expect(page.getByTestId("focus-activity")).toContainText("Dejá la pesa en un lugar estable");
  await freezeTimerClock(page);
  await page.getByRole("button", { name: "Reanudar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pausar", exact: true })).toBeVisible();
  await page.clock.runFor(1200);
  await expect(page.getByTestId("focus-activity")).toContainText("IZQUIERDO");
  await expect(page.getByTestId("focus-activity").locator('p[class*="hiitClock"]')).toHaveText("00:45");
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  await page.clock.resume();
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "32px"; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.getByRole("button", { name: "Reanudar", exact: true })).toBeInViewport();
  await page.screenshot({ path: info.outputPath("press-200-percent.png"), fullPage: true });
  await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  await seedRecovery(page, profile, 4_620_000);
  await expect(page.getByRole("heading", { name: "Bici suave", exact: true })).toBeVisible();
  await expect(page.getByTestId("timer-focus")).toContainText("Cierre");
  await expect(page.getByTestId("timer-focus")).not.toContainText("Aumentá gradualmente");
});

test("wake/audio failures warn separately and hiding always pauses", async ({ page, context }) => {
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: () => Promise.reject(new Error("Denied")) } });
    Object.defineProperty(window, "AudioContext", { configurable: true, value: undefined });
  });
  await openTimer(page, context, server, db); await openRoutine(page);
  await page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true }).click();
  await expect(page.getByTestId("timer-focus")).toContainText("No se pudo mantener la pantalla encendida");
  await expect(page.getByTestId("timer-focus")).toContainText("El sonido no está disponible");
  await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
  await expect(page.getByRole("button", { name: "Reanudar", exact: true })).toBeVisible();
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), ROUTINE_RECOVERY_KEY);
  expect(saved.elapsedMs).toBeGreaterThanOrEqual(0);
});

test("a second tab cannot recover a session still owned by the first", async ({ page, context }) => {
  await openTimer(page, context, server, db); await openRoutine(page);
  await page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pausar", exact: true })).toBeVisible();
  const other = await context.newPage();
  await other.goto(`${server.origin}/entrenamiento?seccion=temporizador`);
  await other.getByRole("button", { name: "Recuperar en pausa", exact: true }).click();
  await expect(other.getByTestId("routine-timer").getByRole("alert")).toContainText("otra pestaña");
  await expect(other.getByTestId("timer-focus")).toHaveCount(0);
  const before = await page.evaluate(key => localStorage.getItem(key), ROUTINE_RECOVERY_KEY);
  await other.getByRole("button", { name: "Descartar sesión", exact: true }).click();
  await expect(other.getByTestId("routine-timer").getByRole("alert")).toContainText("otra pestaña");
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).sessionId, ROUTINE_RECOVERY_KEY)).toBe(JSON.parse(before!).sessionId);
  await other.close();
});

test("changing profile removes the old recovery and never shows another member's session", async ({ page, context }) => {
  await openTimer(page, context, server, db); await openRoutine(page);
  await page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pausar", exact: true })).toBeVisible();
  const other = await diaryProfile(server, "Sam", db.pool);
  await context.clearCookies();
  await context.addCookies(other.cookie.split("; ").map((item: string) => { const [name, ...rest] = item.split("="); return { name, value: rest.join("="), url: server.origin }; }));
  await page.reload();
  await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Recuperar en pausa", exact: true })).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), ROUTINE_RECOVERY_KEY)).toBeNull();
});

test("quota failure warns and partial summary survives reload", async ({ page, context }) => {
  await openTimer(page, context, server, db); await openRoutine(page);
  await page.evaluate(key => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) { if (name === key) throw new DOMException("Quota exceeded", "QuotaExceededError"); original.call(this, name, value); };
  }, ROUTINE_RECOVERY_KEY);
  await page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true }).click();
  await expect(page.getByTestId("timer-focus")).toContainText("No se pudo guardar la recuperación local");
  await page.reload(); await openRoutine(page);
  await page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pausar", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Más opciones", exact: true }).click();
  await page.getByRole("button", { name: "Terminar y revisar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Rutina parcial", exact: true })).toBeVisible();
  await page.reload(); await page.getByRole("button", { name: "Recuperar en pausa", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Rutina parcial", exact: true })).toBeVisible();
});


test("a late identity response cannot resurrect recovery after sign out", async ({ page, context }) => {
  await openTimer(page, context, server, db); await openRoutine(page);
  await page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pausar", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  let release!: () => void, started!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const intercepted = new Promise<void>(resolve => { started = resolve; });
  await page.route("**/api/training/timer", async route => { started(); await held; await route.continue(); });
  await page.getByRole("button", { name: "Reanudar", exact: true }).click();
  await intercepted;
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("family-training-identity", { detail: { scope: null } })));
  await expect(page.getByTestId("routine-timer")).toContainText("El perfil cambió");
  const response = page.waitForResponse(url => url.url().endsWith("/api/training/timer"));
  release(); await response;
  await expect(page.getByTestId("timer-focus")).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), ROUTINE_RECOVERY_KEY)).toBeNull();
});


test("recovery coexists with the new dashboard and retired template navigation", async ({ page, context }) => {
  const profile = await openTimer(page, context, server, db);
  await seedRecovery(page, profile, 35_000);
  const before = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), ROUTINE_RECOVERY_KEY);
  await page.goto(`${server.origin}/entrenamiento?seccion=resumen&periodo=todo&medidaSerie=tiempo`);
  await expect(page.getByRole("heading", { name: "Tus días en movimiento", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tiempo", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Plantillas", exact: true })).toHaveCount(0);
  await page.goto(`${server.origin}/entrenamiento?seccion=plantillas`);
  await expect(page).not.toHaveURL(/seccion=plantillas/);
  await expect(page.getByRole("button", { name: "Registrar actividad", exact: true })).toBeVisible();
  await page.goto(`${server.origin}/entrenamiento?seccion=temporizador`);
  await page.getByRole("button", { name: "Recuperar en pausa", exact: true }).click();
  await expect(page.getByRole("button", { name: "Reanudar", exact: true })).toBeVisible();
  const after = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), ROUTINE_RECOVERY_KEY);
  expect(after.sessionId).toBe(before.sessionId); expect(after.elapsedMs).toBe(before.elapsedMs);
  expect((await db.pool.query("SELECT count(*)::int AS count FROM training_entries WHERE owner_member_id=$1", [profile.id])).rows[0].count).toBe(0);
});
