import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { trainingReadonlyFixture } from "../training-readonly-fixture.mjs";

test("cronómetro recupera vueltas y conserva el diario de consulta", async ({ page, context }) => {
  test.setTimeout(60_000);
  const fixture = await trainingReadonlyFixture();
  try {
    await context.addCookies(fixture.cookies);
    const writes: string[] = [];
    context.on("request", request => {
      if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) writes.push(request.method());
    });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "wakeLock", { configurable: true, value: {
        request: async () => {
          const root = document.documentElement;
          root.dataset.wakeRequests = String(Number(root.dataset.wakeRequests ?? 0) + 1);
          return { released: false, release: async () => {
            root.dataset.wakeReleases = String(Number(root.dataset.wakeReleases ?? 0) + 1);
          }, addEventListener: () => {} };
        },
      } });
    });
    const before = await fixture.snapshot();
    await page.goto(fixture.server.origin + "/entrenamiento?seccion=cronometro");
    await expect(page.getByRole("heading", { name: "Cronómetro", exact: true })).toBeVisible();
    const tabs = page.getByRole("navigation", { name: "Entrenamiento", exact: true });
    await expect(tabs.getByRole("button", { name: "Cronómetro", exact: true })).toHaveAttribute("aria-current", "page");
    await tabs.getByRole("button", { name: "Diario", exact: true }).click();
    await tabs.getByRole("button", { name: "Cronómetro", exact: true }).click();
    await page.goBack();
    await expect(tabs.getByRole("button", { name: "Diario", exact: true })).toHaveAttribute("aria-current", "page");
    await page.goForward();
    await expect(page.getByRole("heading", { name: "Cronómetro", exact: true })).toBeVisible();
    const openMenu = page.getByRole("button", { name: "Abrir menú de aplicaciones" });
    if (await openMenu.isVisible()) await openMenu.click();
    const sidebar = page.getByRole("navigation", { name: /Aplicaciones en celular|Aplicaciones$/ });
    const expand = page.getByRole("button", { name: "Expandir secciones de Entrenamiento" });
    if (await expand.isVisible()) await expand.click();
    await sidebar.getByRole("link", { name: "Cronómetro", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Cronómetro", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Iniciar", exact: true }).click();
    await expect(page.getByText("Pantalla activa.", { exact: true })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-wake-requests", "1");
    await page.getByRole("button", { name: "Vuelta", exact: true }).click();
    const second = await context.newPage();
    await second.goto(fixture.server.origin + "/entrenamiento?seccion=cronometro");
    await expect(second.getByRole("button", { name: "Pausar", exact: true })).toBeVisible();
    await expect(second.getByRole("heading", { name: "Vueltas", exact: true })).toBeVisible();
    await second.getByRole("button", { name: "Pausar", exact: true }).click();
    await expect(page.getByRole("button", { name: "Continuar", exact: true })).toBeVisible();
    await second.getByRole("button", { name: "Continuar", exact: true }).click();
    await expect(page.getByRole("button", { name: "Pausar", exact: true })).toBeVisible();
    await second.close();
    await page.reload();
    await expect(page.getByRole("button", { name: "Pausar", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Pausar", exact: true }).click();
    await expect(page.getByText("Pantalla activa.", { exact: true })).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("data-wake-releases", "1");
    const time = page.locator('[aria-live="off"]');
    const pausedTime = await time.textContent();
    await page.waitForTimeout(150);
    await expect(time).toHaveText(pausedTime!);
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await page.getByRole("button", { name: "Pausar", exact: true }).click();
    await page.getByRole("button", { name: "Reiniciar", exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("button", { name: "Cancelar", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Reiniciar", exact: true })).toBeFocused();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "Reiniciar", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Reiniciar", exact: true }).click();
    await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toBeFocused();
    const viewport = page.viewportSize();
    if (viewport) {
      await page.setViewportSize({ width: viewport.height, height: viewport.width });
      await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toBeVisible();
      const button = await page.getByRole("button", { name: "Iniciar", exact: true }).boundingBox();
      expect(button!.height).toBeGreaterThanOrEqual(56);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.setViewportSize(viewport);
    }
    expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
    await page.getByRole("button", { name: "Diario", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Actividad ficticia", exact: true }).first()).toBeVisible();
    expect(writes).toEqual([]);
    expect(await fixture.snapshot()).toEqual(before);
  } finally { await fixture.close(); }
});
