import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { civilWeekStart } from "../../src/lib/calendar/civil";
import { connectionString, diaryDatabase, diaryServer, diaryProfile, diaryCall } from "../training-diary-fixture.mjs";
let db: Awaited<ReturnType<typeof diaryDatabase>>, server: Awaited<ReturnType<typeof diaryServer>>, profile: Awaited<ReturnType<typeof diaryProfile>>;
test.skip(!connectionString, "requires explicit isolated PostgreSQL");
test.beforeAll(async () => { db = await diaryDatabase(); server = await diaryServer(db.url, true); });
test.afterAll(async () => { await server?.close(); await db?.close(); });
test.beforeEach(async ({ context }, testInfo) => {
  if (!testInfo.title.startsWith("legacy form") && !testInfo.title.startsWith("legacy session")) await db.pool.query("SELECT public.training_diary_transition()");
  profile = await diaryProfile(server, "Alex", db.pool);
  const cookies = profile.cookie.split("; ").map((item: string) => { const [name, ...rest] = item.split("="); return { name, value: rest.join("="), url: server.origin }; });
  await context.addCookies(cookies);
});
test("legacy form and API sessions survive the cutover with routine links intact", async ({ page }) => {
  const routine = await diaryCall(server, profile, "routines", "POST", { name: "Circuito previo", blocks: [{ name: "", rounds: 1, exercises: [{ name: "Plancha", mode: "time", seconds: 30 }] }], operationKey: randomUUID() }, "2");
  expect(routine.status).toBe(201);
  const today = (await diaryCall(server, profile, "routines")).body.today;
  const session = await diaryCall(server, profile, "sessions", "POST", { name: "Sesión heredada", blocks: routine.body.item.blocks, sourceRoutineId: routine.body.item.id, performedOn: today, durationSeconds: 900, effort: 5, note: "Antes del Diario", operationKey: randomUUID() }, "2");
  expect(session.status).toBe(201);
  await page.goto(`${server.origin}/entrenamiento`);
  await page.getByRole("button", { name: "Registrar entrenamiento", exact: true }).click();
  await page.getByLabel("Nota (opcional)").fill("Formulario conservado al actualizar");
  await db.pool.query("SELECT public.training_diary_transition()");
  await page.getByRole("button", { name: "Guardar entrenamiento", exact: true }).click();
  await expect(page.getByRole("button", { name: "Conservar y actualizar" }), "the old client should offer the handoff after cutover").toBeVisible();
  await page.getByRole("button", { name: "Conservar y actualizar" }).click();
  await page.getByRole("button", { name: "Recuperar formulario" }).click();
  await expect(page.getByLabel("¿Qué hiciste?")).toHaveValue("Formulario conservado al actualizar");
  await page.getByRole("button", { name: "Guardar anotación", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Circuito previo", exact: true }).first(), "the recovered legacy form should appear in the diary").toBeVisible();
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter(key => key.startsWith("family-training-handoff:")).length)).toBe(0);
  expect((await diaryCall(server, profile, "sessions", "GET", undefined, "2")).status).toBe(409);
  await page.goto(`${server.origin}/entrenamiento?seccion=plantillas&fecha=${today}`);
  const nav = page.getByRole("navigation", { name: "Entrenamiento", exact: true });
  await expect(nav.getByRole("button", { name: "Diario", exact: true })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Plantillas", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Sesión heredada", exact: true }).first(), "the API-created legacy session should appear in the diary").toBeVisible();
  await page.locator("article").filter({ has: page.getByRole("heading", { name: "Sesión heredada", exact: true }) }).getByRole("button", { name: "Ver anotación" }).click();
  const detail = page.locator('section[aria-labelledby="entry-detail-title"]');
  await expect(detail.getByRole("heading", { name: "Sesión heredada", exact: true }), "the legacy API session detail should open from the diary").toBeVisible();
  await expect(detail.getByText("Antes del Diario", { exact: true }), "the legacy session note should remain visible").toBeVisible();
  await page.getByRole("button", { name: "Corregir lo realizado", exact: true }).click();
  await expect(page.getByText(/Usar una plantilla|Usar una rutina guardada/)).toHaveCount(0);
  await page.getByLabel("¿Qué hiciste?").fill("Corregido desde el Diario");
  await page.getByRole("button", { name: "Guardar anotación", exact: true }).click();
  await expect(page.getByText("Corregido desde el Diario")).toBeVisible();
  const saved = await db.pool.query("SELECT source_routine_id, result->>'text' AS result_text FROM training_entries WHERE id=$1", [session.body.item.id]);
  expect(saved.rows[0], `saved legacy diary row: ${JSON.stringify(saved.rows[0])}`).toEqual({ source_routine_id: routine.body.item.id, result_text: "Corregido desde el Diario" });
});
test("diary mobile story: phrase, rest, planned versus actual, private search and archive", async ({ page }) => {
  page.on("dialog", dialog => dialog.accept());
  await page.goto(`${server.origin}/entrenamiento`);
  await expect(page.getByRole("navigation", { name: "Entrenamiento", exact: true }).getByRole("button", { name: "Diario", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Registrar lo realizado", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Registrar lo realizado", exact: true })).toBeFocused();
  await page.getByLabel("¿Qué hiciste?").fill("Caminé 40 minutos por el parque");
  await page.getByRole("button", { name: "Guardar anotación", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Caminé 40 minutos por el parque", exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Cerrar detalle", exact: true }).click();
  await page.getByRole("button", { name: "Anotar descanso", exact: true }).click();
  await page.getByRole("button", { name: "Guardar anotación", exact: true }).click();
  await expect(page.getByText("Descanso realizado", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Cerrar detalle", exact: true }).click();
  await page.getByRole("button", { name: "Planificar entrenamiento", exact: true }).click();
  await page.getByLabel("¿Qué tenés previsto?").fill("Correr cinco kilómetros");
  await page.getByRole("button", { name: "Guardar anotación", exact: true }).click();
  await expect(page.locator("#entry-detail-title")).toHaveText("Correr cinco kilómetros");
  await page.locator("section[aria-labelledby=entry-detail-title]").getByRole("button", { name: "Registrar lo realizado", exact: true }).click();
  await page.getByLabel("¿Qué hiciste?").fill("Corrí tres kilómetros");
  await page.getByRole("button", { name: "Guardar anotación", exact: true }).click();
  await expect(page.locator("#entry-detail-title")).toHaveText("Corrí tres kilómetros");
  await page.locator("summary").filter({ hasText: /^Lo planificado$/ }).click();
  await expect(page.getByText("Correr cinco kilómetros", { exact: true }).first()).toBeVisible();
  await page.getByLabel("Buscar en mi diario").fill("CORRI TRES");
  await expect(page).toHaveURL(/#q=CORRI%20TRES/);
  expect(new URL(page.url()).searchParams.has("q")).toBe(false);
  await expect(page.locator("article")).toHaveCount(1);
  await page.getByRole("button", { name: "Archivar anotación", exact: true }).click();
  await expect(page.locator("section[aria-labelledby=entry-detail-title]")).toContainText("Archivada");
  await page.getByRole("combobox", { name: /Archivo/ }).selectOption("true");
  await expect(page.locator("article")).toHaveCount(1);
  await page.getByRole("button", { name: "Restaurar anotación", exact: true }).click();
  await expect(page.getByRole("button", { name: "Archivar anotación", exact: true })).toBeVisible();
});
test("accessible week, keyboard dates, invalid URL, copy and response loss", async ({ page }, testInfo) => {
  await page.goto(`${server.origin}/entrenamiento?fecha=2026-02-30`);
  await expect(page).not.toHaveURL(/fecha=/);
  await expect(page.getByRole("list", { name: "Semana de entrenamiento" }).getByRole("button")).toHaveCount(7);
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Registrar lo realizado", exact: true }).click();
  await page.getByLabel("¿Qué hiciste?").fill("Caminé por el parque");
  let dropped = false;
  await page.route("**/api/training/entries", async route => {
    if (!dropped && route.request().method() === "POST") { dropped = true; await route.fetch(); await route.abort("failed"); } else await route.continue();
  });
  await page.getByRole("button", { name: "Guardar anotación", exact: true }).click();
  await page.getByRole("button", { name: "Reintentar guardado", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Caminé por el parque", exact: true }).first()).toBeVisible();
  const rows = await db.pool.query("SELECT count(*)::int AS n FROM training_entries WHERE owner_member_id=$1", [profile.id]); expect(rows.rows[0].n).toBe(1);
  await page.getByRole("button", { name: "Copiar a otra fecha", exact: true }).click();
  await expect(page.getByText("Se creará un plan nuevo. Vista previa:")).toBeVisible();
  await page.getByRole("button", { name: "Crear copia planificada", exact: true }).click();
  await expect(page.locator("article").getByText("Planificado", { exact: true }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath("diary.png"), fullPage: true });
});
test("family-day rollover keeps open form dates; rollback reader works in the previous presentation", async ({ page }) => {
  await page.goto(`${server.origin}/entrenamiento`);
  const today = (await diaryCall(server, profile, "entries")).body.today;
  const date = new Date(`${today}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + 1); const tomorrow = date.toISOString().slice(0, 10);
  await page.getByRole("button", { name: "Registrar lo realizado", exact: true }).click();
  await page.getByLabel("¿Qué hiciste?").fill("Borrador anterior a medianoche");
  const paths = new Set([today, tomorrow].flatMap(day => [
    `entries?date=${day}&archived=false`, `summary?weekStart=${civilWeekStart(day)}`,
  ]));
  const rolloverBodies = new Map(await Promise.all([...paths].map(async path => {
    const response = await diaryCall(server, profile, path);
    expect(response.status).toBe(200);
    return [`/api/training/${path}`, {
      ...response.body, today: tomorrow, serverNow: `${tomorrow}T03:00:00Z`, nextDayAt: `${tomorrow}T23:00:00Z`,
    }] as const;
  })));
  // Capture real payloads before intercepting: each route can then be fulfilled
  // once, without an in-flight upstream fetch racing navigation or unrouteAll.
  await page.route(/\/api\/training\/(summary|entries)\?/, route => {
    const url = new URL(route.request().url());
    const body = rolloverBodies.get(`${url.pathname}${url.search}`);
    expect(body, `rollover fixture for ${url.pathname}${url.search}`).toBeDefined();
    return route.fulfill({ json: body });
  });
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByLabel("Fecha", { exact: true })).toHaveValue(today);
  await expect(page.getByLabel("¿Qué hiciste?")).toHaveValue("Borrador anterior a medianoche");
  page.once("dialog", dialog => dialog.accept()); await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(page.getByLabel("Ir a una fecha", { exact: true })).toHaveValue(tomorrow);
  await page.unrouteAll({ behavior: "wait" });
  const created = await diaryCall(server, profile, "entries", "POST", { input: { date: today, kind: "rest", plan: null, result: { text: "Descanso de recuperación" }, disposition: "open", sourceRoutineId: null }, operationKey: randomUUID() }); expect(created.status).toBe(201);
  const reader = await diaryServer(db.url, false, false);
  try {
    await page.goto(`${reader.origin}/entrenamiento`);
    await expect(page.locator("[data-timer-readonly-notice]")).toBeVisible();
    await expect(page.getByRole("button", { name: "Registrar lo realizado", exact: true })).toHaveCount(0);
    await page.getByLabel("Buscar en mi diario").fill("recuperacion");
    await expect(page.locator("article")).toHaveCount(1);
    await page.getByRole("button", { name: "Ver anotación", exact: true }).click();
    await expect(page.locator("#entry-detail-title")).toHaveText("Descanso de recuperación");
    await expect(page.getByRole("button", { name: "Archivar anotación", exact: true })).toHaveCount(0);
    expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
  } finally { await reader.close(); }
});
test("conflict review preserves the draft and reapplies explicitly against the latest version", async ({ page }) => {
  const today = (await diaryCall(server, profile, "entries")).body.today;
  const input = { date: today, kind: "training", plan: null, result: { text: "Registro original" }, disposition: "open", sourceRoutineId: null };
  const created = await diaryCall(server, profile, "entries", "POST", { input, operationKey: randomUUID() });
  await page.goto(`${server.origin}/entrenamiento?detalle=${created.body.item.id}`);
  await page.getByRole("button", { name: "Corregir lo realizado", exact: true }).click();
  await page.getByLabel("¿Qué hiciste?").fill("Mi borrador conservado");
  const remote = await diaryCall(server, profile, `entries/${created.body.item.id}`, "PATCH", { action: "edit", input: { ...input, result: { text: "Cambio en otro dispositivo" } }, version: 1, operationKey: randomUUID() }); expect(remote.status).toBe(200);
  await page.getByRole("button", { name: "Guardar anotación", exact: true }).click();
  await page.getByRole("button", { name: "Revisar versión guardada", exact: true }).click();
  await expect(page.getByLabel("¿Qué hiciste?")).toHaveValue("Mi borrador conservado");
  await expect(page.getByText(/Fecha: .*Versión 2/)).toBeVisible();
  await page.getByRole("button", { name: "Usar esta versión como base y conservar mi borrador", exact: true }).click();
  await page.getByRole("button", { name: "Guardar anotación", exact: true }).click();
  await expect(page.locator("#entry-detail-title")).toHaveText("Mi borrador conservado");
  expect((await diaryCall(server, profile, `entries/${created.body.item.id}`)).body.item.version).toBe(3);
  const skipped = await diaryCall(server, profile, "entries", "POST", { input: { ...input, plan: { text: "Omisión manual" }, result: null, disposition: "skipped" }, operationKey: randomUUID() });
  await page.goto(`${server.origin}/entrenamiento?detalle=${skipped.body.item.id}`);
  await page.getByRole("button", { name: "Editar plan", exact: true }).click();
  await page.getByLabel("¿Qué tenés previsto?").fill("Plan corregido sin borrar la omisión");
  await page.getByRole("button", { name: "Guardar anotación", exact: true }).click();
  await expect(page.locator("section[aria-labelledby=entry-detail-title]")).toContainText("No realizado");
});
