import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { trainingReadonlyFixture } from "../training-readonly-fixture.mjs";

let fixture: Awaited<ReturnType<typeof trainingReadonlyFixture>>;
test.beforeAll(async () => { fixture = await trainingReadonlyFixture(); });
test.afterAll(async () => { await fixture?.close(); });
test.beforeEach(async ({ context, page }) => {
  await context.addCookies(fixture.cookies);
  await page.clock.install();
  await page.goto(fixture.server.origin + "/entrenamiento?seccion=temporizador");
});

test("quick rest extension works while paused and remains accessible", async ({ page }) => {
  await page.getByRole("button", { name: "Temporizador rápido" }).click();
  await page.getByLabel("Preparación (segundos)").fill("0");
  await page.getByRole("group", { name: "Trabajo" }).getByLabel("Minutos").fill("0");
  await page.getByRole("group", { name: "Trabajo" }).getByLabel("Segundos").fill("1");
  await page.getByRole("button", { name: "Iniciar", exact: true }).click();
  await page.clock.fastForward(1500);
  await expect(page.getByText("DESCANSO", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  await page.getByRole("button", { name: "+15 s descanso" }).click();
  await expect(page.getByText("Descanso ampliado 15 segundos.")).toBeVisible();
  await expect(page.getByRole("timer")).toHaveAttribute("aria-live", "off");
  await page.getByRole("button", { name: "Ajustes", exact: true }).click();
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
  await page.clock.fastForward(60000);
  await expect(page.getByRole("button", { name: "Reanudar", exact: true })).toBeEnabled();
});

test("finish current round then closure requires confirmation", async ({ page }) => {
  await page.getByRole("button", { name: "Crear rutina", exact: true }).click();
  await page.getByText("Usar una plantilla o editar circuitos").click();
  page.once("dialog", dialog => void dialog.accept());
  await page.getByRole("button", { name: "Abrir editor de plantillas" }).click();
  await page.getByLabel("Plantilla de rutina").selectOption("strength");
  await page.getByLabel("Calentamiento", { exact: true }).uncheck();
  await page.getByRole("button", { name: "Iniciar rutina" }).click();
  await page.getByRole("button", { name: "Ajustes", exact: true }).click();
  await page.getByRole("button", { name: "Terminar vuelta y pasar al cierre" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await expect(page.getByText(/Terminar la vuelta y pasar al cierre aplicado/)).toBeVisible();
  await page.clock.fastForward(810000);
  await expect(page.getByText(/Restante total:/)).toBeVisible();
  await expect(page.getByText(/Circuito 1\/1/)).toHaveCount(0);
});

test("immediate closure and early finish remain distinct and keyboard accessible", async ({ page }) => {
  await page.getByRole("button", { name: "Crear rutina", exact: true }).click();
  await page.getByText("Usar una plantilla o editar circuitos").click();
  page.once("dialog", dialog => void dialog.accept());
  await page.getByRole("button", { name: "Abrir editor de plantillas" }).click();
  await page.getByLabel("Calentamiento", { exact: true }).uncheck();
  await page.getByRole("button", { name: "Iniciar rutina" }).click();
  await page.getByRole("button", { name: "Ajustes", exact: true }).click();
  await page.getByRole("button", { name: "Pasar al cierre ahora" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Pasar al cierre ahora" })).toBeFocused();
  await page.getByRole("button", { name: "Pasar al cierre ahora" }).click();
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pasar al cierre ahora" })).toBeDisabled();
  await page.getByRole("button", { name: "Omitir cierre" }).click();
  await page.getByRole("button", { name: "Confirmar", exact: true }).click();
  await expect(page.getByText("FIN", { exact: true })).toBeVisible();
});
