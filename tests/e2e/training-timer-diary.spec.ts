import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { trainingReadonlyFixture } from "../training-readonly-fixture.mjs";

let fixture: Awaited<ReturnType<typeof trainingReadonlyFixture>>;
test.beforeAll(async () => {
  fixture = await trainingReadonlyFixture({ timerStorage: true, timerDiary: true });
});
test.afterAll(async () => { await fixture?.close(); });
test.beforeEach(async ({ context, page }) => {
  await context.addCookies(fixture.cookies);
  const ready = Promise.all(["routines", "checkpoint"].map(kind => page.waitForResponse(response =>
    response.url().includes("/api/training/timer/node/" + kind) && response.request().method() === "GET")));
  await page.goto(fixture.server.origin + "/entrenamiento?seccion=temporizador");
  await ready;
});
test("review a partial session, register and update next-day notes from diary", async ({ page }) => {
  await page.getByRole("button", { name: "Temporizador rápido" }).click();
  await page.getByLabel("Preparación (segundos)").fill("0");
  await page.getByRole("button", { name: "Iniciar", exact: true }).click();
  await expect(page.getByText("Sesión protegida con checkpoints.")).toBeVisible();
  await page.getByRole("button", { name: "Ajustes", exact: true }).click();
  await page.getByRole("button", { name: "Finalizar inmediatamente" }).click();
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Resumen de la sesión" })).toBeVisible();
  await expect(page.getByRole("timer")).toHaveAttribute("aria-live", "off");
  await page.getByLabel("Esfuerzo global (1 a 10)").fill("6");
  await page.getByLabel("Duración para Diario (segundos)").fill("12");
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Registrar en Diario" }).click();
  await expect(page.getByText("Sesión registrada en el Diario.")).toBeVisible();
  await page.getByRole("link", { name: "Ver en Diario" }).click();
  await page.getByText("Observaciones del día siguiente").click();
  await page.getByLabel("Rodillas", { exact: true }).fill("Sin novedades");
  await page.getByRole("button", { name: "Guardar observaciones" }).click();
  await expect(page.getByText("Observaciones actualizadas.")).toBeVisible();
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
});
