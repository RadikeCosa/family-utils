import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { trainingReadonlyFixture } from "../training-readonly-fixture.mjs";

let fixture: Awaited<ReturnType<typeof trainingReadonlyFixture>>;
test.beforeAll(async () => {
  fixture = await trainingReadonlyFixture({ timerStorage: true });
});
test.afterAll(async () => { await fixture?.close(); });
test.beforeEach(async ({ context, page }) => {
  await context.addCookies(fixture.cookies);
  await page.goto(fixture.server.origin + "/entrenamiento?seccion=temporizador");
});

test("save, rename, duplicate and load an immutable routine version", async ({ page }) => {
  await page.getByRole("button", { name: "Crear rutina", exact: true }).click();
  await page.getByText("Usar una plantilla o editar circuitos").click();
  page.once("dialog", dialog => void dialog.accept());
  await page.getByRole("button", { name: "Abrir editor de plantillas" }).click();
  await page.getByLabel("Nombre de la rutina").fill("Rutina de prueba");
  await page.getByRole("button", { name: "Guardar como nueva" }).click();
  await expect(page.getByText("Rutina guardada.")).toBeVisible();
  await page.getByRole("button", { name: "Inicio del temporizador" }).click();
  await page.getByRole("button", { name: "Mis rutinas" }).click();
  await page.getByText("Administrar biblioteca").click();
  await page.getByRole("combobox", { name: "Rutina guardada", exact: true }).selectOption({ label: "Rutina de prueba · v1" });
  await page.getByLabel("Nombre para renombrar o duplicar").fill("Nueva versión");
  await page.getByRole("button", { name: "Renombrar", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Rutina guardada", exact: true }).getByRole("option", { name: "Nueva versión · v2" })).toHaveCount(1);
  await page.getByRole("button", { name: "Duplicar", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Rutina guardada", exact: true }).getByRole("option", { name: "Nueva versión · v1" })).toHaveCount(1);
  await page.getByRole("combobox", { name: "Rutina guardada", exact: true }).selectOption({ label: "Nueva versión · v2" });
  await page.getByText("Historial de versiones").click();
  page.once("dialog", dialog => void dialog.accept());
  await page.getByRole("button", { name: "Cargar v1 · Rutina de prueba" }).click();
  await expect(page.getByLabel("Nombre de la rutina")).toHaveValue("Rutina de prueba");
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
});

test("reload offers recovery paused and preserves the adjusted position", async ({ page }) => {
  await page.getByRole("button", { name: "Temporizador rápido" }).click();
  await page.getByLabel("Preparación (segundos)").fill("0");
  await page.getByRole("button", { name: "Iniciar", exact: true }).click();
  await expect(page.getByText("Sesión protegida con checkpoints.")).toBeVisible();
  await page.getByRole("button", { name: "Ajustes", exact: true }).click();
  await page.getByRole("button", { name: "Omitir paso" }).click();
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  await expect.poll(async () => {
    const row = (await fixture.pool.query("SELECT checkpoint FROM training_timer_node_checkpoints WHERE family_id=$1", [fixture.profile.familyId])).rows[0];
    return row?.checkpoint.run.log.some((event: { type: string }) => event.type === "stepSkipped") &&
      row.checkpoint.run.status === "paused";
  }).toBe(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Sesión recuperable" })).toBeVisible();
  await fixture.pool.query("UPDATE training_timer_node_checkpoints SET lease_until=clock_timestamp()-interval '1 second' WHERE family_id=$1", [fixture.profile.familyId]);
  await page.getByRole("button", { name: "Recuperar en pausa" }).click();
  await expect(page.getByRole("button", { name: "Reanudar", exact: true })).toBeEnabled();
  await expect(page.getByText("DESCANSO · En pausa")).toBeVisible();
  await expect(page.getByRole("timer")).toHaveAttribute("aria-live", "off");
});
