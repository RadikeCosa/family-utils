import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { trainingReadonlyFixture } from "../training-readonly-fixture.mjs";

test("cronómetro recupera vueltas y conserva el diario de consulta", async ({ page, context }) => {
  const fixture = await trainingReadonlyFixture();
  try {
    await context.addCookies(fixture.cookies);
    const writes: string[] = [];
    page.on("request", request => {
      if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) writes.push(request.method());
    });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "wakeLock", { configurable: true, value: {
        request: async () => ({ released: false, release: async () => {}, addEventListener: () => {} }),
      } });
    });
    const before = await fixture.snapshot();
    await page.goto(fixture.server.origin + "/entrenamiento?seccion=cronometro");
    await expect(page.getByRole("heading", { name: "Cronómetro", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Iniciar", exact: true }).click();
    await expect(page.getByText("Pantalla activa.", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Vuelta", exact: true }).click();
    await page.reload();
    await expect(page.getByRole("button", { name: "Pausar", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Pausar", exact: true }).click();
    await expect(page.getByText("Pantalla activa.", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await page.getByRole("button", { name: "Pausar", exact: true }).click();
    await page.getByRole("button", { name: "Reiniciar", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "Reiniciar", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Reiniciar", exact: true }).click();
    await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toBeVisible();
    expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: "Diario", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Actividad ficticia", exact: true }).first()).toBeVisible();
    expect(writes).toEqual([]);
    expect(await fixture.snapshot()).toEqual(before);
  } finally { await fixture.close(); }
});
