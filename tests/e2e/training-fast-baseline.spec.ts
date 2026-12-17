import { test, expect } from "@playwright/test";
import { trainingReadonlyFixture } from "../training-readonly-fixture.mjs";

let fixture: Awaited<ReturnType<typeof trainingReadonlyFixture>>;
test.beforeAll(async () => { fixture = await trainingReadonlyFixture(); });
test.afterAll(async () => { await fixture?.close(); });
test("preparatory package uses the real server, authenticated member and diary reads", async ({ page, context }) => {
  await context.addCookies(fixture.cookies);
  await page.goto(`${fixture.server.origin}/entrenamiento`);
  await expect(page.getByRole("heading", { name: "Entrenamiento", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Actividad ficticia", exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Ver anotación", exact: true }).click();
  await expect(page.locator("#entry-detail-title")).toHaveText("Actividad ficticia");
  await expect(page.getByText("Caminata de prueba", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Cerrar detalle", exact: true }).click();
  await expect(page.getByRole("navigation", { name: "Entrenamiento", exact: true })).toBeVisible();
});
