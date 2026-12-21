import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { trainingReadonlyFixture } from "../training-readonly-fixture.mjs";
import { diaryCall } from "../training-diary-fixture.mjs";

const scenario = JSON.parse(readFileSync(new URL("../fixtures/training-readonly/month.json", import.meta.url), "utf8"));
let fixture: Awaited<ReturnType<typeof trainingReadonlyFixture>>, archivedId: string;
let writes: string[], before: Record<string, string>;
async function open(page: Page, suffix = "") { await page.goto(`${fixture.server.origin}/entrenamiento${suffix}`); }
const cell = (page: Page, date: string) => page.locator(`button[data-date="${date}"]`);
test.beforeAll(async () => {
  fixture = await trainingReadonlyFixture();
  for (let i = 1; i < scenario.completedActivities; i++) {
    const response = await diaryCall(fixture.server, fixture.profile, "entries", "POST", { input: { date: fixture.today, kind: "training", plan: null, result: { title: `${scenario.activityTitle} ${i}`, text: scenario.detailText, durationSeconds: 900 }, disposition: "open", sourceRoutineId: null }, operationKey: randomUUID() });
    expect(response.status).toBe(201);
  }
  for (const input of [
    { date: fixture.today, kind: "rest", plan: null, result: {}, disposition: "open", sourceRoutineId: null },
    { date: fixture.today, kind: "training", plan: { title: scenario.pendingTitle }, result: null, disposition: "open", sourceRoutineId: null },
  ]) expect((await diaryCall(fixture.server, fixture.profile, "entries", "POST", { input, operationKey: randomUUID() })).status).toBe(201);
  const archived = await diaryCall(fixture.server, fixture.profile, "entries", "POST", { input: { date: fixture.today, kind: "training", plan: null, result: { title: scenario.archivedTitle }, disposition: "open", sourceRoutineId: null }, operationKey: randomUUID() });
  expect(archived.status).toBe(201); archivedId = archived.body.item.id;
  expect((await diaryCall(fixture.server, fixture.profile, `entries/${archivedId}`, "PATCH", { action: "archive", version: archived.body.item.version, operationKey: randomUUID() })).status).toBe(200);
});
test.afterAll(async () => { await fixture?.close(); });
test.beforeEach(async ({ page, context }) => {
  await context.addCookies(fixture.cookies);
  writes = []; before = await fixture.snapshot();
  page.on("request", request => { if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) writes.push(`${request.method()} ${new URL(request.url()).pathname}`); });
  await context.route("**/*", route => ["POST", "PUT", "PATCH", "DELETE"].includes(route.request().method()) ? route.abort() : route.continue());
});
test.afterEach(async () => { expect(writes).toEqual([]); expect(await fixture.snapshot()).toEqual(before); });

test("annual heatmap switches years and selects historical dates with the keyboard", async ({ page }) => {
  await open(page);
  const year = Number(fixture.today.slice(0, 4));
  await page.getByLabel("Año", { exact: true }).selectOption(String(year - 1));
  const first = cell(page, `${year - 1}-01-01`);
  await expect(first).toHaveAttribute("title", /actividad/);
  await first.focus();
  await page.keyboard.press("ArrowDown");
  await expect(cell(page, `${year - 1}-01-02`)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`fecha=${year - 1}-01-02`));
  await expect(cell(page, `${year - 1}-01-02`)).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Año", { exact: true }).selectOption(String(year));
  await expect(cell(page, fixture.today)).toHaveAttribute("aria-pressed", "true");
});

test("month displays duration, paginates and respects disabled registration", async ({ page }, info) => {
  await open(page);
  await expect(cell(page, fixture.today)).toHaveAttribute("aria-label", /25 actividades realizadas; 1 descanso realizado; 1 planes pendientes/);
  await expect(cell(page, fixture.today)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("article")).toHaveCount(20);
  await page.getByRole("button", { name: "Cargar más registros", exact: true }).click();
  await expect(page.getByRole("article")).toHaveCount(27);
  await expect(page.getByRole("heading", { name: scenario.pendingTitle, exact: true })).toBeVisible();
  await expect(page.getByText(scenario.archivedTitle, { exact: true })).toHaveCount(0);
  await page.getByRole("article").filter({ has: page.getByRole("heading", { name: `${scenario.activityTitle} 1`, exact: true }) }).getByRole("button", { name: "Ver anotación" }).click();
  await expect(page.locator("#entry-detail-title")).toHaveText(`${scenario.activityTitle} 1`);
  await expect(page.locator('section[aria-labelledby="entry-detail-title"]')).toContainText(scenario.detailText);
  await expect(page.getByRole("button", { name: /Corregir|Archivar|Reprogramar|Guardar anotación|Copiar/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Cerrar detalle", exact: true }).click();
  await expect(page.getByRole("button", { name: /Registrar actividad|Anotar descanso|Planificar entrenamiento/ })).toHaveCount(0);
  const nav = page.getByRole("navigation", { name: "Entrenamiento", exact: true });
  await nav.getByRole("button", { name: "Temporizador", exact: true }).click();
  await expect(page.locator("#construction-title")).toHaveText("Temporizador");
  await expect(page.getByText("EN CONSTRUCCIÓN", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toHaveCount(0);
  for (const name of ["Resumen"]) {
    await nav.getByRole("button", { name, exact: true }).click();
    await expect(page.locator("#construction-title")).toHaveText(name);
    await expect(page.getByRole("region", { name: "Mapa anual de actividad" })).toHaveCount(0);
    await page.getByRole("button", { name: "Volver al Diario", exact: true }).click();
  }
  await expect(cell(page, fixture.today)).toHaveAttribute("aria-pressed", "true");
  for (const button of await page.locator("button[data-date]").all()) {
    const box = await button.boundingBox(); expect(box!.width).toBeGreaterThanOrEqual(13); expect(box!.height).toBeGreaterThanOrEqual(13);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
  await page.screenshot({ path: info.outputPath("diario-mensual.png"), fullPage: true });
});

test("loading, week and detail errors, retries and late responses remain visible and ordered", async ({ page }) => {
  let release!: () => void, first = true;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/training/summary?*", async route => {
    if (new URL(route.request().url()).searchParams.get("year") === fixture.today.slice(0, 4) && first) {
      first = false; await gate; await route.fulfill({ status: 503, json: { error: "Semana ficticia no disponible" } });
    } else await route.continue();
  });
  await open(page);
  await expect(page.getByText("Cargando actividad anual…", { exact: true })).toBeVisible();
  await expect(cell(page, fixture.today)).toHaveAttribute("aria-label", /Cargando actividad/);
  release();
  await expect(cell(page, fixture.today)).toHaveAttribute("aria-label", /Datos no disponibles/);
  await expect(cell(page, fixture.today)).not.toHaveAttribute("aria-label", /0 actividades realizadas/);
  await page.getByRole("button", { name: "Reintentar", exact: true }).click();
  await expect(cell(page, fixture.today)).toHaveAttribute("aria-label", /25 actividades realizadas/);
  let failDetail = true;
  await page.route(`**/api/training/entries/${fixture.entryId}`, route => {
    if (failDetail) { failDetail = false; return route.fulfill({ status: 503, json: { error: "Detalle ficticio no disponible" } }); }
    return route.continue();
  });
  await open(page, `?detalle=${fixture.entryId}`);
  await page.getByRole("button", { name: "Reintentar detalle", exact: true }).click();
  await expect(page.locator("#entry-detail-title")).toHaveText("Actividad ficticia");
  await page.getByRole("button", { name: "Cerrar detalle", exact: true }).click();
  const [firstDay, secondDay] = ["01", "02", "03"].map(day => `${fixture.today.slice(0, 7)}-${day}`).filter(date => date !== fixture.today);
  let releaseDay!: () => void, captured!: () => void, delivered!: () => void, delayed = true;
  const capturedResponse = new Promise<void>(resolve => { captured = resolve; });
  const deliveredResponse = new Promise<void>(resolve => { delivered = resolve; });
  const dayGate = new Promise<void>(resolve => { releaseDay = resolve; });
  await page.route("**/api/training/entries?*", async route => {
    if (new URL(route.request().url()).searchParams.get("date") === firstDay && delayed) {
      delayed = false; const response = await route.fetch(); captured(); await dayGate;
      try { await route.fulfill({ response }); } catch { /* The read was intentionally aborted when selecting another day. */ } finally { delivered(); }
    } else await route.continue();
  });
  await cell(page, firstDay).click();
  await expect(page.getByText("Cargando registros del día…", { exact: true })).toBeVisible();
  await capturedResponse;
  await cell(page, secondDay).click();
  await expect(page).toHaveURL(new RegExp(`fecha=${secondDay}`));
  await expect(page.getByText("Cargando registros del día…", { exact: true })).toHaveCount(0);
  const latestHeading = await page.locator("#activity-day-title").textContent();
  releaseDay(); await deliveredResponse;
  await expect(page.locator("#activity-day-title")).toHaveText(latestHeading!);
  await expect(page.locator("button[data-date][aria-pressed=true]")).toHaveAttribute("data-date", secondDay);
});

test("legacy links, keyboard dates, future days and archived details never expose editing", async ({ page }) => {
  await open(page, `?seccion=plantillas&fecha=2026-02-30&archived=true&mes=2020-01#q=privado`);
  await expect(page).not.toHaveURL(/plantillas|archived|mes=|#q=/);
  await expect(page.locator("button[data-date][aria-pressed=true]")).toHaveAttribute("data-date", fixture.today);
  await open(page, `?detalle=${archivedId}`);
  await expect(page.getByText("Este enlace no está disponible. Tus registros se conservan.", { exact: true })).toBeVisible();
  await expect(page).not.toHaveURL(/detalle=/);
  await expect(page.getByText(scenario.archivedTitle, { exact: true })).toHaveCount(0);
  const dates = page.locator("button[data-date]");
  await dates.first().focus(); await page.keyboard.press("Enter");
  await expect(dates.first()).toHaveAttribute("aria-pressed", "true");
  await dates.nth(1).focus(); await page.keyboard.press("Enter");
  await expect(dates.nth(1)).toHaveAttribute("aria-pressed", "true");
  await page.goBack(); await expect(dates.first()).toHaveAttribute("aria-pressed", "true");
  await page.goForward(); await expect(dates.nth(1)).toHaveAttribute("aria-pressed", "true");
  const future = page.locator("button[data-future=true]");
  if (await future.count()) { await expect(future.first()).toHaveAttribute("aria-label", /futuro/); await future.first().click(); await expect(future.first()).toHaveAttribute("aria-pressed", "true"); }
  await open(page, "?seccion=temporizador&detalle=00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("heading", { name: "Temporizador", exact: true })).toBeVisible();
  await expect(page).not.toHaveURL(/detalle=/);
  await expect(page.locator("#construction-title")).toHaveText("Temporizador");
  await expect(page.getByText("EN CONSTRUCCIÓN", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Guardar|Editar/ })).toHaveCount(0);
});
