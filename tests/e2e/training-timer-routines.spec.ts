import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { trainingReadonlyFixture } from "../training-readonly-fixture.mjs";

let fixture: Awaited<ReturnType<typeof trainingReadonlyFixture>>;
test.beforeAll(async () => { fixture = await trainingReadonlyFixture(); });
test.afterAll(async () => { await fixture?.close(); });
test.beforeEach(async ({ context, page }) => {
  await context.addCookies(fixture.cookies);
  await page.goto(fixture.server.origin + "/entrenamiento?seccion=temporizador");
  await page.getByRole("button", { name: "Crear rutina", exact: true }).click();
  await page.getByText("Usar una plantilla o editar circuitos").click();
  page.once("dialog", dialog => void dialog.accept());
  await page.getByRole("button", { name: "Abrir editor de plantillas" }).click();
});

test("Thursday preview, final rest and execution context", async ({ page }) => {
  await expect(page.getByText("Duración total: 1:35:00")).toBeVisible();
  await page.getByLabel("Incluir descanso final").uncheck();
  await expect(page.getByText("Duración total: 1:34:15")).toBeVisible();
  await page.getByLabel("Calentamiento", { exact: true }).uncheck();
  await page.getByRole("button", { name: "Iniciar rutina" }).click();
  await expect(page.getByText(/Circuito 1\/1.*Vuelta 1\/6/)).toBeVisible();
  await expect(page.getByText(/Estación 1\/8/)).toBeVisible();
  await expect(page.getByText(/Restante total:/)).toBeVisible();
  await expect(page.getByRole("timer")).toHaveAttribute("aria-live", "off");
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
});

test("Strength A round selection is reversible and preserves the template", async ({ page }) => {
  await page.getByLabel("Plantilla de rutina").selectOption("strength");
  await expect(page.getByText("Duración total: 1:15:30")).toBeVisible();
  await page.getByLabel("Vueltas al iniciar").fill("2");
  await expect(page.getByText("Duración total: 35:00")).toBeVisible();
  await page.getByRole("button", { name: "Restaurar vueltas originales" }).click();
  await expect(page.getByText("Duración total: 1:15:30")).toBeVisible();
});

test("station patches, alternatives and preview update independently", async ({ page }) => {
  await page.getByLabel("Plantilla de rutina").selectOption("strength");
  if ((page.viewportSize()?.width ?? 0) >= 900) {
    await expect(page.getByRole("table", { name: "Ejercicios por estación y vuelta" })).toBeVisible();
    await page.getByRole("button", { name: "Editar estación 2, vuelta 2", exact: true }).click();
    await expect(page.getByLabel("Vuelta para editar")).toHaveValue("2");
  } else {
    await expect(page.getByRole("table", { name: "Ejercicios por estación y vuelta" })).toHaveCount(0);
  }
  await page.getByLabel("Vuelta para editar").selectOption("2");
  await page.getByRole("button", { name: "Editar estación 2", exact: true }).click();
  await page.getByLabel("Ejercicio", { exact: true }).fill("Core alternativo");
  await page.getByLabel("Duración (segundos)").fill("100");
  await page.getByRole("button", { name: "Aplicar edición" }).click();
  await expect(page.getByText("Duración total: 1:15:40")).toBeVisible();
  await page.getByLabel("Aplicar a").selectOption("all");
  await page.getByRole("button", { name: "Editar estación 3", exact: true }).click();
  await page.getByLabel("Ejercicio", { exact: true }).fill("Piernas");
  await page.getByRole("button", { name: "Aplicar edición" }).click();
  await expect(page.locator("li > span").filter({ hasText: "Core alternativo" })).toBeVisible();
  await page.getByLabel("Vuelta para editar").selectOption("1");
  await page.getByRole("button", { name: "Editar estación 2", exact: true }).click();
  await page.getByText("Opciones del ejercicio").click();
  await page.getByLabel("Objetivo").selectOption("Core");
  await page.getByLabel("Equipamiento disponible").selectOption("Colchoneta");
  await page.getByLabel("Alternativa").selectOption("0");
  await expect(page.getByText(/Duración sin cambios.*Lado/)).toBeVisible();
  await page.getByRole("button", { name: "Aplicar edición" }).click();
  await expect(page.locator("li > span").filter({ hasText: "Dead bug" })).toBeVisible();
});

test("standalone templates and routine editor accessibility", async ({ page }) => {
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
  await page.getByLabel("Plantilla de rutina").selectOption("bike");
  await expect(page.getByText("Duración total: 3:00")).toBeVisible();
  await page.getByLabel("Plantilla de rutina").selectOption("short");
  await expect(page.getByText("Duración total: 9:30")).toBeVisible();
  await page.getByRole("button", { name: "Iniciar rutina" }).click();
  await expect(page.getByText(/Restante total:/)).toBeVisible();
});

test("execution tracks the current station, round and circuit after time advances", async ({ page }) => {
  await page.clock.install();
  await page.getByLabel("Plantilla de rutina").selectOption("strength");
  await page.getByLabel("Vueltas al iniciar").fill("2");
  await page.getByRole("button", { name: "Agregar circuito" }).click();
  await page.getByLabel("Calentamiento", { exact: true }).uncheck();
  await page.getByRole("button", { name: "Iniciar rutina" }).click();
  await page.clock.fastForward(1020000);
  await expect(page.getByText(/Circuito 1\/2.*Vuelta 2\/2/)).toBeVisible();
  await expect(page.getByText(/Estación 3\/8/)).toBeVisible();
  await page.clock.fastForward(600000);
  await expect(page.getByText(/Circuito 2\/2.*Vuelta 1\/5/)).toBeVisible();
  await expect(page.getByText(/Estación 1\/8/)).toBeVisible();
  await expect(page.getByText(/Restante total:/)).toBeVisible();
});

test("reset retains the draft and transitions count only once", async ({ page }) => {
  await page.getByLabel("Plantilla de rutina").selectOption("strength");
  await page.getByLabel("Vueltas al iniciar").fill("2");
  await page.getByRole("button", { name: "Agregar transición después de la estación" }).click();
  await expect(page.getByText("Duración total: 35:10")).toBeVisible();
  await page.getByRole("button", { name: "Iniciar rutina" }).click();
  page.once("dialog", dialog => void dialog.accept());
  await page.getByRole("button", { name: "Reiniciar" }).click();
  await expect(page.getByText("Duración total: 35:10")).toBeVisible();
  await expect(page.getByLabel("Vueltas al iniciar")).toHaveValue("2");
  await page.getByRole("button", { name: "Restaurar vueltas originales" }).click();
  await expect(page.getByText("Duración total: 1:15:55")).toBeVisible();
});
