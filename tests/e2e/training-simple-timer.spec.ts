import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { trainingReadonlyFixture } from "../training-readonly-fixture.mjs";

let fixture: Awaited<ReturnType<typeof trainingReadonlyFixture>>;
test.beforeAll(async () => { fixture = await trainingReadonlyFixture(); });
test.afterAll(async () => { await fixture?.close(); });
test.beforeEach(async ({ context }) => { await context.addCookies(fixture.cookies); });

test("configure, pause, retain across tabs, resume and reset without writes", async ({ page }) => {
  const writes: string[] = [];
  page.on("request", request => {
    if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) writes.push(request.url());
  });
  await page.goto(fixture.server.origin + "/entrenamiento?seccion=temporizador");
  await expect(page.getByRole("heading", { name: "Temporizador", exact: true })).toBeVisible();
  await expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Temporizador rápido" }).click();
  await page.getByLabel("Preparación (segundos)").fill("0");
  await page.getByRole("button", { name: "Iniciar", exact: true }).click();
  await expect(page.getByText("TRABAJO", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  const clock = page.getByRole("timer");
  const frozen = await clock.textContent();
  const nav = page.getByRole("navigation", { name: "Entrenamiento", exact: true });
  await nav.getByRole("button", { name: "Resumen" }).click();
  await nav.getByRole("button", { name: /Temporizador/ }).click();
  await expect(clock).toHaveText(frozen!);
  await page.getByRole("button", { name: "Reanudar", exact: true }).click();
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  page.once("dialog", dialog => void dialog.dismiss());
  await page.getByRole("button", { name: "Reiniciar", exact: true }).click();
  await expect(clock).toBeVisible();
  page.once("dialog", dialog => void dialog.accept());
  await page.getByRole("button", { name: "Reiniciar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toBeVisible();
  expect(writes).toEqual([]);
});
test("invalid configuration cannot start", async ({ page }) => {
  await page.goto(fixture.server.origin + "/entrenamiento?seccion=temporizador");
  await page.getByRole("button", { name: "Temporizador rápido" }).click();
  await page.getByLabel("Rondas", { exact: true }).fill("101");
  await expect(page.getByRole("button", { name: "Iniciar", exact: true })).toBeDisabled();
  await expect(page.getByText("Ingresá un entero entre 1 y 100.")).toBeVisible();
});

test("sound controls and internal browser history retain the session", async ({ page }) => {
  await page.goto(fixture.server.origin + "/entrenamiento?seccion=temporizador");
  await page.getByRole("button", { name: "Temporizador rápido" }).click();
  await page.getByText("Sonido y avisos").click();
  await page.getByRole("button", { name: "Probar sonido" }).click();
  await page.getByRole("button", { name: "Silenciar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Activar sonido" })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Preparación (segundos)").fill("0");
  await page.getByRole("button", { name: "Iniciar", exact: true }).click();
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  const nav = page.getByRole("navigation", { name: "Entrenamiento", exact: true });
  await nav.getByRole("button", { name: "Diario", exact: true }).click();
  await page.goBack();
  await expect(page.getByRole("button", { name: "Reanudar", exact: true })).toBeVisible();
  await page.goForward();
  await expect(nav.getByRole("button", { name: /Temporizador.*activo/ })).toBeVisible();
});
test("wake lock follows visible running state and leaving can be cancelled", async ({ page }) => {
  await page.addInitScript(() => {
    const counters = { acquired: 0, released: 0 };
    Object.assign(window, { timerWakeCounts: counters });
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: {
      async request() {
        counters.acquired++;
        const sentinel = new EventTarget();
        return Object.assign(sentinel, { async release() { counters.released++; sentinel.dispatchEvent(new Event("release")); } });
      },
    } });
  });
  await page.goto(fixture.server.origin + "/entrenamiento?seccion=temporizador");
  await page.getByText("Sonido y avisos").click();
  await page.getByRole("button", { name: "Silenciar", exact: true }).click();
  await page.getByRole("button", { name: "Temporizador rápido" }).click();
  await page.getByRole("button", { name: "Iniciar", exact: true }).click();
  const counts = () => page.evaluate(() => (window as unknown as { timerWakeCounts: { acquired: number; released: number } }).timerWakeCounts);
  await expect.poll(async () => (await counts()).acquired).toBe(1);
  await page.evaluate(() => {
    const link = document.createElement("a");
    link.href = "/"; link.textContent = "Salir de prueba";
    Object.assign(link.style, { position: "fixed", top: "10px", right: "10px", zIndex: "99999" });
    document.body.append(link);
  });
  page.once("dialog", dialog => void dialog.dismiss());
  await page.getByRole("link", { name: "Salir de prueba" }).click();
  await expect(page.getByRole("button", { name: "Pausar", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  await expect.poll(async () => (await counts()).released).toBe(1);
  await page.getByRole("button", { name: "Reanudar", exact: true }).click();
  await expect.poll(async () => (await counts()).acquired).toBe(2);
  await page.getByRole("navigation", { name: "Entrenamiento", exact: true }).getByRole("button", { name: "Resumen" }).click();
  await expect.poll(async () => (await counts()).released).toBe(2);
});

test("station editor validates side changes and confirms repetition windows", async ({ page }) => {
  await page.goto(fixture.server.origin + "/entrenamiento?seccion=temporizador");
  await page.getByText("Más opciones").click();
  await page.getByRole("button", { name: "Crear estación" }).click();
  await page.getByLabel("Plantilla de estación").selectOption("sides");
  await page.getByLabel("Duración total (segundos)").fill("5");
  await page.getByLabel("Cambio de lado (segundos)").fill("5");
  await page.getByRole("button", { name: "Iniciar estación" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("cambio debe durar menos");
  await page.getByLabel("Cambio de lado (segundos)").fill("1");
  await page.getByLabel("Duración total (segundos)").fill("60");
  await page.getByLabel("Confirmar repeticiones").check();
  await page.getByRole("button", { name: "Iniciar estación" }).click();
  await expect(page.getByText("Lado: Izquierdo")).toBeVisible();
  await page.getByRole("button", { name: "Terminé las repeticiones" }).click();
  await expect(page.getByText("DESCANSO", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Terminé las repeticiones" })).toHaveCount(0);
  await page.getByRole("button", { name: "Reanudar", exact: true }).click();
  await expect(page.getByRole("timer")).toHaveAttribute("aria-live", "off");
});

test("station editor validates RIR and repetition ranges", async ({ page }) => {
  await page.goto(fixture.server.origin + "/entrenamiento?seccion=temporizador");
  await page.getByText("Más opciones").click();
  await page.getByRole("button", { name: "Crear estación" }).click();
  await page.getByLabel("Plantilla de estación").selectOption("window");
  await page.getByLabel("RIR mínimo").fill("3");
  await page.getByLabel("RIR máximo").fill("1");
  await page.getByRole("button", { name: "Iniciar estación" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("Rango");
  await page.getByLabel("RIR máximo").fill("4");
  await page.getByLabel("Repeticiones mínimas").fill("0");
  await page.getByLabel("Repeticiones máximas").fill("8");
  await page.getByRole("button", { name: "Iniciar estación" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("Rango");
});

test("optional voice and vibration announce a confirmed side window once", async ({ page }) => {
  await page.addInitScript(() => {
    const cues: { speech: string[]; vibration: number[][] } = { speech: [], vibration: [] };
    Object.assign(window, { testTimerCues: cues });
    class Utterance {
      text: string;
      constructor(text: string) { this.text = text; }
    }
    Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true, value: Utterance });
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
      getVoices: () => [{ lang: "es-AR" }],
      speak: (utterance: Utterance) => cues.speech.push(utterance.text),
      cancel: () => {},
    } });
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: (pattern: number | number[]) => {
      cues.vibration.push(Array.isArray(pattern) ? pattern : [pattern]); return true;
    } });
  });
  await page.goto(fixture.server.origin + "/entrenamiento?seccion=temporizador");
  await page.getByText("Sonido y avisos").click();
  await page.getByRole("button", { name: "Voz", exact: true }).click();
  await page.getByRole("button", { name: "Vibración", exact: true }).click();
  await page.getByText("Más opciones").click();
  await page.getByRole("button", { name: "Crear estación" }).click();
  await page.getByLabel("Plantilla de estación").selectOption("sides");
  await page.getByLabel("Ejercicio", { exact: true }).fill("Bird dog");
  await page.getByLabel("Confirmar repeticiones").check();
  await page.getByRole("button", { name: "Iniciar estación" }).click();
  await page.getByRole("button", { name: "Terminé las repeticiones" }).click();
  const cues = () => page.evaluate(() => (window as unknown as {
    testTimerCues: { speech: string[]; vibration: number[][] };
  }).testTimerCues);
  await expect.poll(async () => (await cues()).speech).toEqual(["Siguiente: Bird dog."]);
  expect((await cues()).vibration.length).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Pausar", exact: true }).click();
  await expect(page.getByText("Próximo ejercicio: Bird dog")).toBeVisible();
});

for (const [template, label] of [
  ["bike", "Tramos de bici"], ["timed", "Duración total (segundos)"],
  ["window", "Duración total (segundos)"], ["sides", "Cambio de lado (segundos)"],
  ["intervals", "Ciclos"],
] as const) {
  test(`station template ${template} starts`, async ({ page }) => {
    await page.goto(fixture.server.origin + "/entrenamiento?seccion=temporizador");
    await page.getByText("Más opciones").click();
  await page.getByRole("button", { name: "Crear estación" }).click();
    await page.getByLabel("Plantilla de estación").selectOption(template);
    if (template === "bike") await expect(page.getByText(label, { exact: true })).toBeVisible();
    else await expect(page.getByLabel(label, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Iniciar estación" }).click();
    await expect(page.getByText("TRABAJO", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Terminé las repeticiones" }))
      .toHaveCount(template === "window" ? 1 : 0);
    await expect(page.getByRole("timer")).toHaveAttribute("aria-live", "off");
  });
}

test("unsupported voice and vibration remain disabled without blocking the timer", async ({ page }) => {
  await page.addInitScript(() => {
    for (const key of ["speechSynthesis", "SpeechSynthesisUtterance"]) {
      let target: object | null = window;
      while (target) {
        if (Object.prototype.hasOwnProperty.call(target, key)) Reflect.deleteProperty(target, key);
        target = Object.getPrototypeOf(target);
      }
    }
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: undefined });
  });
  await page.goto(fixture.server.origin + "/entrenamiento?seccion=temporizador");
  await page.getByText("Sonido y avisos").click();
  await expect(page.getByRole("button", { name: "Voz", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Vibración", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Temporizador rápido" }).click();
  await page.getByLabel("Preparación (segundos)").fill("0");
  await page.getByRole("button", { name: "Iniciar", exact: true }).click();
  await expect(page.getByText("TRABAJO", { exact: true })).toBeVisible();
});

test("axe checks the station editor and running window", async ({ page }) => {
  await page.goto(fixture.server.origin + "/entrenamiento?seccion=temporizador");
  await page.getByText("Más opciones").click();
  await page.getByRole("button", { name: "Crear estación" }).click();
  await page.getByLabel("Plantilla de estación").selectOption("window");
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Iniciar estación" }).click();
  expect((await new AxeBuilder({ page }).include("main").analyze()).violations).toEqual([]);
});
