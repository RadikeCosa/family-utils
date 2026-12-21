import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { trainingReadonlyFixture } from "../training-readonly-fixture.mjs";

let fixture: Awaited<ReturnType<typeof trainingReadonlyFixture>>;
test.beforeAll(async () => { fixture = await trainingReadonlyFixture(); });
test.afterAll(async () => { await fixture?.close(); });
test.beforeEach(async ({ context, page }) => {
  await context.addCookies(fixture.cookies);
  await page.goto(fixture.server.origin + "/entrenamiento?seccion=temporizador");
});

test("basic routine can be created and started without advanced settings", async ({ page }) => {
  await page.getByRole("button", { name: "Crear rutina" }).click();
  await page.getByRole("button", { name: "Agregar ejercicio" }).click();
  await page.getByLabel("Nombre", { exact: true }).last().fill("Remo");
  await page.getByRole("button", { name: "Listo" }).click();
  await page.getByRole("button", { name: "Agregar descanso" }).click();
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page.getByText(/Duración total/)).toBeVisible();
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Iniciar", exact: true }).click();
  await expect(page.getByRole("timer")).toHaveAttribute("aria-live", "off");
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Reanudar", exact: true })).toBeVisible();
});

test("example starts directly from home", async ({ page }) => {
  await page.getByRole("button", { name: "Iniciar Bici sola" }).click();
  await expect(page.getByRole("timer")).toBeVisible();
});
