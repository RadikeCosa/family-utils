import { expect, type Page, type BrowserContext } from "@playwright/test";
import { diaryProfile } from "../training-diary-fixture.mjs";

export async function openTimer(page: Page, context: BrowserContext, server: { origin: string }, db: { pool: { query: (...args: unknown[]) => Promise<unknown> } }) {
  await db.pool.query("SELECT public.training_diary_transition()");
  const profile = await diaryProfile(server, "Alex", db.pool);
  await context.addCookies(profile.cookie.split("; ").map((item: string) => { const [name, ...rest] = item.split("="); return { name, value: rest.join("="), url: server.origin }; }));
  await page.goto(`${server.origin}/entrenamiento?seccion=temporizador`);
  await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toBeEnabled();
  return profile;
}
export async function editStep(page: Page, index: number, seconds: number, name?: string) {
  await page.getByRole("button", { name: new RegExp(`^Editar paso ${index}:`) }).click();
  if (name !== undefined) await page.getByLabel("Nombre", { exact: true }).fill(name);
  await page.getByLabel("Minutos", { exact: true }).fill(String(Math.floor(seconds / 60)));
  await page.getByLabel("Segundos", { exact: true }).fill(String(seconds % 60));
  await page.getByRole("button", { name: "Listo", exact: true }).click();
}
export async function freezeTimerClock(page: Page) {
  const now = new Date(); await page.clock.install({ time: now }); await page.clock.pauseAt(new Date(now.getTime() + 1000));
}
export async function finishTimer(page: Page) {
  await page.getByRole("button", { name: "Más opciones", exact: true }).click();
  await page.getByRole("button", { name: "Terminar y revisar", exact: true }).click();
}

export async function routineCard(page: Page, name = "Rutina de fuerza — 80 minutos") {
  await page.getByRole("button", { name: "Rutinas", exact: true }).click();
  return page.getByRole("region", { name: "Rutinas familiares", exact: true }).getByRole("listitem").filter({ has: page.getByRole("heading", { name, exact: true }) });
}

export async function routineActions(page: Page, name = "Rutina de fuerza — 80 minutos") {
  const card = await routineCard(page, name);
  const details = card.locator("details");
  if (!await details.evaluate((element: HTMLDetailsElement) => element.open)) await card.getByText("Administrar rutina", { exact: true }).click();
  return card;
}

export async function exerciseDetails(page: Page, name: string) {
  await page.getByRole("button", { name: "Ejercicios", exact: true }).click();
  const back = page.getByRole("button", { name: "Volver a ejercicios", exact: true });
  if (await back.isVisible()) await back.click();
  await page.getByRole("button", { name: `Ver ficha de ${name}`, exact: true }).click();
}
