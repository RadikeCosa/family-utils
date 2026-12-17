// Legacy mode preferences remain compatible, but no longer select a separate UI.
import { expect, test } from "@playwright/test";
import { diaryCall, diaryDatabase, diaryServer } from "../training-diary-fixture.mjs";
import { openTimer, freezeTimerClock, finishTimer } from "../helpers/training-timer";
let db: Awaited<ReturnType<typeof diaryDatabase>>, server: Awaited<ReturnType<typeof diaryServer>>;
test.skip(!process.env.FAMILY_UTILS_TEST_DATABASE_URL, "requires explicit isolated PostgreSQL");
test.beforeAll(async () => { db = await diaryDatabase(); server = await diaryServer(db.url, true, true, true, true); });
test.afterAll(async () => { await server?.close(); await db?.close(); });

test("preferencias antiguas no recrean Fuerza; su historial permanece consultable", async ({ page, context }) => {
  const profile = await openTimer(page, context, server, db);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
  const saved = await diaryCall(server, profile, "entries", "POST", { input: { date: today, kind: "training", plan: null, result: { title: "Entrenamiento de fuerza", text: "Sesión histórica", durationSeconds: 3000 }, disposition: "open", sourceRoutineId: null }, operationKey: crypto.randomUUID() });
  expect(saved.status).toBe(201);
  for (const mode of ["strength", "hiit", "blocks"]) {
    await db.pool.query("INSERT INTO training_timer_preferences(owner_member_id,family_id,mode) VALUES($1,$2,$3) ON CONFLICT(owner_member_id) DO UPDATE SET mode=EXCLUDED.mode", [profile.id, profile.familyId, mode]);
    await page.reload();
    await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toBeEnabled();
    await expect(page.getByRole("button", { name: /^Fuerza|^Intervalos|^Por bloques/ })).toHaveCount(0);
  }
  await page.goto(`${server.origin}/entrenamiento?fecha=${today}&detalle=${saved.body.item.id}`);
  await expect(page.locator("section[aria-labelledby=entry-detail-title]").getByText("Sesión histórica", { exact: true })).toBeVisible();
});

test("consulta ejecuta el temporizador sin persistir cambios, recientes ni diario", async ({ page, context }) => {
  const reader = await diaryServer(db.url, false, true, true, true);
  try {
    const profile = await openTimer(page, context, reader, db);
    await expect(page.getByText("Modo de consulta: los cambios son temporales y se pierden al recargar.", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Guardar temporizador", exact: true })).toBeDisabled();
    await freezeTimerClock(page); await page.getByRole("button", { name: "Iniciar", exact: true }).click();
    await page.clock.runFor(1500); await finishTimer(page);
    await expect(page.getByRole("button", { name: "Registrar en mi diario", exact: true })).toBeDisabled();
    const result = await db.pool.query("SELECT (SELECT count(*) FROM training_timer_recent WHERE owner_member_id=$1) AS recent, (SELECT count(*) FROM training_entries WHERE owner_member_id=$1) AS entries", [profile.id]);
    expect(Number(result.rows[0].recent)).toBe(0); expect(Number(result.rows[0].entries)).toBe(0);
  } finally { await reader.close(); }
});
