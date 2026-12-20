import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { diaryDatabase, diaryServer, diaryProfile, diaryCall } from "../training-diary-fixture.mjs";
import { trainingReadonlyFixture } from "../training-readonly-fixture.mjs";

function observe(page: Page) {
  const writes: string[] = [];
  page.on("request", request => { if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) writes.push(`${request.method()} ${new URL(request.url()).pathname}`); });
  return writes;
}
test("legacy presentation remains available before the explicit diary transition", async ({ page, context }) => {
  const db = await diaryDatabase(); let server: Awaited<ReturnType<typeof diaryServer>> | undefined;
  try {
    server = await diaryServer(db.url, true);
    const profile = await diaryProfile(server, "Integrante ficticio", db.pool);
    const routine = await diaryCall(server, profile, "routines", "POST", { name: "Rutina anterior ficticia", blocks: [{ name: "Bloque", rounds: 1, exercises: [{ name: "Plancha", mode: "time", seconds: 30 }] }], operationKey: randomUUID() }, "2");
    expect(routine.status).toBe(201);
    await context.addCookies(profile.cookie.split("; ").map((item: string) => { const [name, ...value] = item.split("="); return { name, value: value.join("="), url: server!.origin }; }));
    const writes = observe(page);
    await page.goto(`${server.origin}/entrenamiento`);
    await expect(page.getByRole("heading", { name: "Rutina anterior ficticia", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Nueva rutina", exact: true })).toBeVisible();
    expect((await db.pool.query("SELECT transitioned_at FROM training_diary_state WHERE singleton=true")).rows[0].transitioned_at).toBeNull();
    expect(writes).toEqual([]);
  } finally { await server?.close(); await db.close(); }
});
test("legacy sessions survive the transition with identity, content and routine links intact", async ({ page, context }) => {
  const db = await diaryDatabase(); let server: Awaited<ReturnType<typeof diaryServer>> | undefined;
  try {
    server = await diaryServer(db.url, true);
    const profile = await diaryProfile(server, "Integrante ficticio", db.pool);
    const blocks = [{ name: "Circuito", rounds: 2, exercises: [{ name: "Plancha", mode: "time", seconds: 30 }] }];
    const routine = await diaryCall(server, profile, "routines", "POST", { name: "Circuito anterior ficticio", blocks, operationKey: randomUUID() }, "2");
    expect(routine.status).toBe(201); const today = routine.body.today;
    const session = await diaryCall(server, profile, "sessions", "POST", { name: "Sesión anterior ficticia", blocks, sourceRoutineId: routine.body.item.id, performedOn: today, durationSeconds: 900, effort: 5, note: "Registro ficticio anterior a la transición", operationKey: randomUUID() }, "2");
    expect(session.status).toBe(201);
    await db.pool.query("SELECT public.training_diary_transition()");
    const before = (await db.pool.query("SELECT source_routine_id,result,version FROM training_entries WHERE id=$1", [session.body.item.id])).rows[0];
    await context.addCookies(profile.cookie.split("; ").map((item: string) => { const [name, ...value] = item.split("="); return { name, value: value.join("="), url: server!.origin }; }));
    const writes = observe(page);
    await page.goto(`${server.origin}/entrenamiento?seccion=plantillas&detalle=${session.body.item.id}`);
    await expect(page.locator("#entry-detail-title")).toHaveText("Sesión anterior ficticia");
    const detail = page.locator('section[aria-labelledby="entry-detail-title"]');
    await expect(detail).toContainText("Registro ficticio anterior a la transición");
    await expect(detail).toContainText("Plancha: 30 segundos");
    await expect(detail).toContainText("15 min");
    await expect(page.getByRole("button", { name: /Corregir|Editar plan|Guardar anotación|Archivar|Reprogramar|Recuperar formulario/ })).toHaveCount(0);
    expect((await diaryCall(server, profile, "sessions", "GET", undefined, "2")).status).toBe(409);
    expect((await db.pool.query("SELECT source_routine_id,result,version FROM training_entries WHERE id=$1", [session.body.item.id])).rows[0]).toEqual(before);
    expect(before.source_routine_id).toBe(routine.body.item.id); expect(writes).toEqual([]);
  } finally { await server?.close(); await db.close(); }
});
test("transitioned diary stays readable with writing disabled and the previous platform presentation", async ({ page, context }, info) => {
  const fixture = await trainingReadonlyFixture(); let reader: Awaited<ReturnType<typeof diaryServer>> | undefined;
  try {
    reader = await diaryServer(fixture.pool.options.connectionString, false, false);
    await context.addCookies(fixture.cookies.map((cookie: { name: string; value: string }) => ({ ...cookie, url: reader!.origin })));
    const before = await fixture.snapshot(), writes = observe(page);
    await page.goto(`${reader.origin}/entrenamiento?detalle=${fixture.entryId}`);
    await expect(page.locator("#entry-detail-title")).toHaveText("Actividad ficticia");
    await expect(page.getByText("Modo de consulta. Tus registros se conservan.", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Cerrar detalle", exact: true }).click();
    await expect(page.getByRole("button", { name: "Registrar actividad", exact: true })).toHaveCount(0);
    expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
    expect(await fixture.snapshot()).toEqual(before); expect(writes).toEqual([]);
    await page.screenshot({ path: info.outputPath("diario-consulta.png"), fullPage: true });
  } finally { await reader?.close(); await fixture.close(); }
});

test("registro diario de descanso y reemplazo confirmado", async ({ page, context }) => {
  const db = await diaryDatabase();
  let server: Awaited<ReturnType<typeof diaryServer>> | undefined;
  try {
    await db.pool.query("SELECT public.training_diary_transition()");
    server = await diaryServer(db.url, true, true, true);
    const profile = await diaryProfile(server, "Integrante ficticio", db.pool);
    await context.addCookies(profile.cookie.split("; ").map((item: string) => {
      const [name, ...value] = item.split("=");
      return { name, value: value.join("="), url: server!.origin };
    }));
    await page.goto(`${server.origin}/entrenamiento`);
    await page.getByRole("button", { name: "Anotar descanso", exact: true }).click();
    await expect(page.getByRole("button", { name: "Anotar descanso", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Registrar actividad", exact: true }).click();
    await page.getByLabel("Tipo de ejercicio").fill("Caminar");
    await page.getByLabel("Duración en minutos").fill("45");
    await page.getByLabel("Intensidad percibida").selectOption("4");
    await page.getByRole("button", { name: "Guardar actividad" }).click();
    await page.getByRole("button", { name: "Confirmar reemplazo" }).click();
    await expect(page.getByRole("heading", { name: "Caminar", exact: true })).toBeVisible();
    await expect(page.locator('button[data-date][aria-pressed="true"]')).toHaveAttribute("aria-label", /Tiempo acumulado 45 min/);
    await expect(page.getByRole("button", { name: "Anotar descanso", exact: true })).toBeDisabled();
  } finally { await server?.close(); await db.close(); }
});
