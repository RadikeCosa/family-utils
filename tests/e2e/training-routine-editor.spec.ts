import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Locator } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { diaryDatabase, diaryServer } from "../training-diary-fixture.mjs";
import { openTimer, freezeTimerClock, routineActions, exerciseDetails } from "../helpers/training-timer";
import { strengthRoutine } from "../../src/lib/training/routine-template";
let db: Awaited<ReturnType<typeof diaryDatabase>>, server: Awaited<ReturnType<typeof diaryServer>>;
test.skip(!process.env.FAMILY_UTILS_TEST_DATABASE_URL, "requires explicit isolated PostgreSQL");
test.beforeAll(async () => { db = await diaryDatabase(); server = await diaryServer(db.url, true, true, true, true, true, true); });
test.afterAll(async () => { await server?.close(); await db?.close(); });
async function library(page: Page) {
  await page.getByRole("button", { name: "Rutina de fuerza · 80 min", exact: true }).click();
  await page.getByRole("button", { name: "Cargar rutina y ejercicios iniciales", exact: true }).click();
  await page.getByRole("button", { name: "Rutinas", exact: true }).click();
  await expect(page.getByRole("button", { name: "Crear rutina", exact: true })).toBeEnabled();
}
async function openOriginal(page: Page) { await routineActions(page); await page.getByRole("button", { name: "Editar rutina Rutina de fuerza — 80 minutos", exact: true }).click(); return page.getByTestId("routine-editor"); }
async function showStructure(editor: Locator) { const back = editor.getByRole("button", { name: "Volver a bloques", exact: true }); if (await back.isVisible()) await back.click(); }
async function editBlock(editor: Locator, index: number) { await showStructure(editor); await editor.getByRole("button", { name: new RegExp(`^Editar bloque ${index}:`) }).click(); }
async function duration(editor: Locator, label: string, seconds: number) {
  await editor.getByLabel(`${label}: minutos`, { exact: true }).fill(String(Math.floor(seconds / 60)));
  await editor.getByLabel(`${label}: segundos`, { exact: true }).fill(String(seconds % 60));
}
async function enlargeEditorText(editor: Locator) {
  const control = editor.getByRole("textbox").first(), before = await control.evaluate(node => parseFloat(getComputedStyle(node).fontSize));
  await editor.evaluate(root => {
    const elements = [root, ...root.querySelectorAll<HTMLElement>("*")];
    const sizes = elements.map(node => ({ node, size: parseFloat(getComputedStyle(node).fontSize) }));
    for (const { node, size } of sizes) {
      node.dataset.editorFontSize = node.style.getPropertyValue("font-size");
      node.dataset.editorFontPriority = node.style.getPropertyPriority("font-size");
      node.style.setProperty("font-size", `${size * 2}px`, "important");
    }
  });
  expect(await control.evaluate(node => parseFloat(getComputedStyle(node).fontSize))).toBeCloseTo(before * 2, 1);
}
async function restoreEditorText(editor: Locator) {
  await editor.evaluate(root => {
    for (const node of [root, ...root.querySelectorAll<HTMLElement>("*")]) {
      if (node.dataset.editorFontSize === undefined) continue;
      if (node.dataset.editorFontSize) node.style.setProperty("font-size", node.dataset.editorFontSize, node.dataset.editorFontPriority);
      else node.style.removeProperty("font-size");
      delete node.dataset.editorFontSize; delete node.dataset.editorFontPriority;
    }
  });
}
async function pick(editor: Locator, name: string, replacement = false) { await editor.getByRole("button", { name: `${replacement ? "Reemplazar por" : "Elegir"} ${name}`, exact: true }).click(); }
async function addExercise(page: Page, seconds: number, exercise: string, name: string) {
  const editor = page.getByTestId("routine-editor");
  await showStructure(editor); await editor.getByRole("button", { name: "Agregar bloque de ejercicio", exact: true }).click();
  await editBlock(editor, 1);
  await editor.getByLabel("Nombre del bloque", { exact: true }).fill(name);
  await duration(editor, "Duración del bloque", seconds);
  await pick(editor, ({ mobility: "Movilidad general", march: "Marchas", "bike-easy": "Bici suave" } as Record<string, string>)[exercise]);
}

test("edited single circuit, once-only bookends and rounds execute and register in the actual Diary exactly once after response loss", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page);
  await page.getByRole("button", { name: "Crear rutina", exact: true }).click(); const editor = page.getByTestId("routine-editor");
  await editor.getByLabel("Nombre de la rutina", { exact: true }).fill("Circuito editado prueba");
  await addExercise(page, 2, "mobility", "Movimiento A");
  await showStructure(editor); await editor.getByRole("button", { name: "Agregar bloque de descanso", exact: true }).click();
  await editBlock(editor, 2); await duration(editor, "Duración del bloque", 1);
  await showStructure(editor); await editor.getByLabel("Cantidad de vueltas", { exact: true }).selectOption("2");
  await editor.getByRole("button", { name: "Agregar entrada en calor", exact: true }).click(); await addExercise(page, 1, "march", "Calentar");
  await expect(editor.getByText("Esta parte se ejecuta una sola vez.", { exact: true })).toBeVisible();
  await showStructure(editor); await editor.getByRole("button", { name: "Agregar cierre", exact: true }).click(); await addExercise(page, 1, "bike-easy", "Cerrar");
  await expect(editor.getByText("Duración total: 0:08 · 8 segundos, incluidos descansos y cambios de lado.", { exact: true })).toBeVisible();
  await editor.getByRole("button", { name: "Guardar rutina", exact: true }).click(); await expect(editor).toHaveCount(0);
  await freezeTimerClock(page); await page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true }).click();
  await expect(page.getByTestId("timer-focus")).toContainText("Marchas"); await page.clock.runFor(8000); await page.clock.resume();
  await expect(page.getByRole("heading", { name: "Rutina completa", exact: true })).toBeVisible();
  const date = await page.getByLabel("Fecha del entrenamiento", { exact: true }).inputValue(); await page.getByLabel("Esfuerzo (opcional)", { exact: true }).selectOption("5");
  let dropped = false;
  await page.route("**/api/training/timer/v2", async route => { if (route.request().postDataJSON()?.action === "register" && !dropped) { dropped = true; await route.fetch(); await route.abort("failed"); } else await route.continue(); });
  await page.getByRole("button", { name: "Registrar en mi diario", exact: true }).click(); await expect(page.getByRole("button", { name: "Reintentar registro", exact: true })).toBeEnabled();
  await page.reload(); await page.getByRole("button", { name: "Recuperar en pausa", exact: true }).click();
  await page.getByRole("button", { name: "Reintentar registro", exact: true }).click(); await expect(page.getByText("Registrada en tu diario.", { exact: true })).toBeVisible();
  const entries = (await db.pool.query("SELECT id,date::text,result FROM training_entries WHERE owner_member_id=$1", [owner.id])).rows;
  expect(entries).toHaveLength(1); expect(entries[0].date).toBe(date); expect(entries[0].result).toMatchObject({ title: "Circuito editado prueba", durationSeconds: 8, effort: 5, text: "Rutina completa." });
  const session = (await db.pool.query("SELECT config,entry_id FROM training_routine_sessions WHERE owner_member_id=$1", [owner.id])).rows[0];
  expect(session.entry_id).toBe(entries[0].id); expect(session.config.circuits[0].rounds).toHaveLength(2); expect(session.config.warmup.rounds).toHaveLength(1); expect(session.config.cooldown.rounds).toHaveLength(1);
  await page.goto(`${server.origin}/entrenamiento?fecha=${date}`); await expect(page.getByText("Circuito editado prueba", { exact: true }).first()).toBeVisible();
});

test("round-specific alternatives and incomplete stages recover as a private draft and validate every split without editing catalog", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page); const editor = await openOriginal(page);
  await editBlock(editor, 6);
  await editor.getByLabel("Vuelta para este bloque", { exact: true }).selectOption({ label: "Vuelta 3" });
  await expect(editor.getByRole("region", { name: "Reemplazar ejercicio", exact: true }).getByRole("button", { name: /^Reemplazar por/ })).toHaveText(["Reemplazar"]); await expect(editor.getByRole("button", { name: "Reemplazar por Press sentado", exact: true })).toBeVisible();
  await pick(editor, "Press sentado", true);
  await editor.getByLabel("Duración de etapa 1: segundos", { exact: true }).fill(""); await editor.getByLabel("Indicación de etapa 1", { exact: true }).fill("");
  await expect(editor.getByRole("button", { name: "Guardar original", exact: true })).toBeDisabled();
  await editor.getByRole("button", { name: "Guardar borrador", exact: true }).click(); await expect(editor.getByText("Borrador privado guardado.", { exact: true })).toBeVisible();
  await page.reload(); await page.getByRole("button", { name: "Rutina de fuerza · 80 min", exact: true }).click(); await page.getByRole("button", { name: "Continuar mi borrador", exact: true }).click();
  await editBlock(editor, 6); await editor.getByLabel("Vuelta para este bloque", { exact: true }).selectOption({ label: "Vuelta 3" });
  await expect(editor.getByLabel("Duración de etapa 1: segundos", { exact: true })).toHaveValue("");
  await editor.getByLabel("Duración de etapa 1: segundos", { exact: true }).fill("40"); await editor.getByLabel("Indicación de etapa 1", { exact: true }).fill("Acomodarse y trabajar con control, con descanso si hace falta."); await editor.getByLabel("Duración de etapa 2: segundos", { exact: true }).fill("50");
  await duration(editor, "Duración del bloque", 80);
  await expect(editor.getByRole("region", { name: "Errores de la rutina", exact: true })).toContainText("Circuito de fuerza · vuelta 3 · Pecho/espalda/hombros · Press sentado");
  await duration(editor, "Duración del bloque", 90);
  await editor.getByRole("button", { name: "Guardar original", exact: true }).click(); await expect(editor).toHaveCount(0);
  const stored = (await db.pool.query("SELECT config FROM training_routine_library WHERE family_id=$1 AND id='strength-80-v1'", [owner.familyId])).rows[0].config;
  expect(stored.circuits[0].rounds[2].selections.upper.exercise.id).toBe("press-seated"); expect(stored.circuits[0].rounds[5].selections.upper.exercise.id).toBe("press-kneeling");
  expect(stored.circuits[0].rounds[2].selections.upper.stages.map((s: { durationSeconds: number }) => s.durationSeconds)).toEqual([40,50]);
  expect((await db.pool.query("SELECT exercise FROM training_exercise_library WHERE family_id=$1 AND id='press-seated'", [owner.familyId])).rows[0].exercise.stages.map((s: { durationSeconds: number }) => s.durationSeconds)).toEqual([45,45]);
});

test("shared conflict after draft reload preserves edits and permits a new copy; reducing rounds confirms and multicircuit routines stay intact", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page); const editor = await openOriginal(page);
  await editor.getByLabel("Nombre de la rutina", { exact: true }).fill("Mis cambios privados"); await editor.getByRole("button", { name: "Guardar borrador", exact: true }).click(); await expect(editor.getByText("Borrador privado guardado.", { exact: true })).toBeVisible();
  const config = { ...strengthRoutine(), name: "Cambio en otro dispositivo" };
  await db.pool.query("UPDATE training_routine_library SET version=version+1,config=$2 WHERE family_id=$1 AND id='strength-80-v1'", [owner.familyId, config]);
  await page.reload(); await page.getByRole("button", { name: "Rutina de fuerza · 80 min", exact: true }).click(); await expect(page.getByRole("region", { name: "Mi rutina", exact: true })).toContainText("Cambio en otro dispositivo"); await page.getByRole("button", { name: "Continuar mi borrador", exact: true }).click();
  await editor.getByRole("button", { name: "Guardar original", exact: true }).click(); await expect(editor.getByRole("alert")).toContainText("Cambió en otro dispositivo");
  await expect(editor.getByLabel("Nombre de la rutina", { exact: true })).toHaveValue("Mis cambios privados");
  await showStructure(editor); page.once("dialog", dialog => dialog.dismiss()); await editor.getByLabel("Cantidad de vueltas", { exact: true }).selectOption("2"); await expect(editor.getByLabel("Cantidad de vueltas", { exact: true })).toHaveValue("6");
  await editor.getByRole("button", { name: "Guardar como nueva rutina", exact: true }).click(); await expect(editor).toHaveCount(0);
  const multi = strengthRoutine(); multi.id = randomUUID(); multi.name = "Varios circuitos ficticios"; multi.circuits.push({ ...structuredClone(multi.circuits[0]), id: "second" });
  await db.pool.query("INSERT INTO training_routine_library(id,family_id,config,creation_hash) VALUES($1,$2,$3,$4)", [multi.id, owner.familyId, multi, "a".repeat(64)]);
  await page.getByRole("button", { name: "Actualizar biblioteca", exact: true }).click(); await routineActions(page, "Varios circuitos ficticios"); await page.getByRole("button", { name: "Editar rutina Varios circuitos ficticios", exact: true }).click();
  await expect(editor.getByRole("region", { name: "Circuitos" })).toBeVisible();
  await editor.getByRole("button", { name: "Duplicar circuito 2", exact: true }).click();
  await expect(editor.getByRole("button", { name: "Eliminar circuito 3", exact: true })).toBeVisible();
  await editor.getByRole("button", { name: "Subir circuito 3", exact: true }).click();
  page.once("dialog", dialog => dialog.accept());
  await editor.getByRole("button", { name: "Eliminar circuito 2", exact: true }).click();
  await editor.getByRole("button", { name: "Volver a biblioteca", exact: true }).click();
  await page.getByRole("button", { name: "Preparar rutina Varios circuitos ficticios", exact: true }).click(); await expect(page.getByRole("button", { name: "Iniciar rutina de fuerza", exact: true })).toBeEnabled();
  expect((await db.pool.query("SELECT config FROM training_routine_library WHERE family_id=$1 AND id=$2", [owner.familyId, multi.id])).rows[0].config.circuits).toHaveLength(2);
});

test("editor remains usable on small screens with keyboard, large text and no accessibility violations", async ({ page, context }, info) => {
  test.setTimeout(120_000);
  await openTimer(page, context, server, db); await library(page); const editor = await openOriginal(page);
  await expect(editor.getByRole("heading", { name: "Editar rutina", exact: true })).toBeFocused();
  for (const scale of [100, 200]) {
    await page.addStyleTag({ content: `html { font-size: ${scale}% !important; }` });
    for (const [name, viewport] of Object.entries({ mobile: { width: 360, height: 640 }, landscape: { width: 667, height: 375 }, desktop: { width: 1440, height: 1000 } })) {
      await page.setViewportSize(viewport);
      for (const view of ["structure", "block"]) {
        if (view === "structure") await showStructure(editor); else { await editBlock(editor, 6); await editor.getByLabel("Vuelta para este bloque", { exact: true }).selectOption({ label: "Vuelta 3" }); }
        if (scale === 200) await enlargeEditorText(editor);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        const small = await editor.locator('button:visible, summary:visible').evaluateAll(nodes => nodes.filter(node => node.getBoundingClientRect().height < 44 || node.getBoundingClientRect().width < 44).map(node => node.textContent));
        expect(small).toEqual([]);
        expect((await new AxeBuilder({ page }).include('[data-testid="routine-editor"]').analyze()).violations).toEqual([]);
        await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); window.scrollTo(0, 0); });
        if (scale === 200) {
          if (view === "block") {
            await editor.getByLabel("Nombre del bloque", { exact: true }).focus(); await page.keyboard.press("Tab");
            await expect(editor.getByLabel("Duración del bloque: minutos", { exact: true })).toBeFocused();
            await editor.getByRole("group", { name: "Duración del bloque", exact: true }).evaluate(node => node.scrollIntoView({ block: "start" }));
          } else await editor.getByRole("group", { name: "Estructura de la rutina", exact: true }).evaluate(node => node.scrollIntoView({ block: "start" }));
        }
        await page.screenshot({ path: info.outputPath(`editor-${view}-${name}-${scale}.png`), fullPage: scale === 100 });
        if (scale === 200) await restoreEditorText(editor);
      }
    }
  }
  await editor.getByLabel("Nombre del bloque", { exact: true }).focus(); await page.keyboard.press("Tab"); await expect(editor.getByLabel("Duración del bloque: minutos", { exact: true })).toBeFocused();
  await editor.getByRole("button", { name: "Volver a bloques", exact: true }).click();
  await expect(editor.getByRole("button", { name: /^Editar bloque 6:/ })).toBeFocused();
  await page.keyboard.press("Enter"); await expect(editor.getByRole("heading", { name: "Circuito de fuerza · bloque 6", exact: true })).toBeFocused();

});

test("catalog-linked bilateral replacement clears sides; a lost family-save response preserves a newer private draft", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page);
  await page.getByRole("button", { name: "Ejercicios", exact: true }).click();
  await page.getByRole("button", { name: "Agregar ejercicio", exact: true }).click();
  await page.getByLabel("Nombre del ejercicio", { exact: true }).fill("Press bilateral ficticio");
  await page.getByLabel("Instrucciones del ejercicio", { exact: true }).fill("Movimiento bilateral de prueba, sin avisos por lado.");
  await page.getByRole("button", { name: "Guardar ejercicio", exact: true }).click();
  await exerciseDetails(page, "Press en media rodilla");
  await page.getByRole("button", { name: "Editar Press en media rodilla", exact: true }).click();
  await page.getByLabel("Press bilateral ficticio", { exact: true }).check();
  expect((await new AxeBuilder({ page }).include('[data-testid="routine-timer"]').analyze()).violations).toEqual([]);
  await page.getByRole("button", { name: "Guardar ejercicio", exact: true }).click();
  const editor = await openOriginal(page); await editBlock(editor, 6);
  await editor.getByLabel("Vuelta para este bloque", { exact: true }).selectOption({ label: "Vuelta 3" });
  await expect(editor.getByRole("region", { name: "Reemplazar ejercicio", exact: true }).getByRole("button", { name: /^Reemplazar por/ })).toHaveText(["Reemplazar"]); await expect(editor.getByRole("button", { name: "Reemplazar por Press sentado", exact: true })).toBeVisible();
  page.once("dialog", d => d.accept()); await editor.getByRole("button", { name: "Actualizar esta ficha desde el catálogo", exact: true }).click();
  await pick(editor, "Press bilateral ficticio", true);
  await expect(editor.getByLabel("Duración de etapa 1: segundos", { exact: true })).toHaveCount(0); await expect(editor.getByLabel("Duración del bloque: minutos", { exact: true })).toHaveValue("1"); await expect(editor.getByLabel("Duración del bloque: segundos", { exact: true })).toHaveValue("30");
  let lost = false;
  await page.route("**/api/training/timer/v2", async route => {
    if (route.request().postDataJSON()?.action === "saveRoutine" && !lost) {
      lost = true; await route.fetch();
      await db.pool.query("UPDATE training_routine_drafts SET config=$3,version=version+1,source_id=NULL,source_version=NULL,cleared_at=NULL WHERE owner_member_id=$1 AND family_id=$2", [owner.id, owner.familyId, { ...strengthRoutine(), name: "Otro borrador privado" }]);
      await route.abort("failed");
    } else await route.continue();
  });
  await editor.getByRole("button", { name: "Guardar original", exact: true }).click(); await expect(editor).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Mi borrador de rutina", exact: true }).getByText(/Otro borrador privado/)).toBeVisible();
  const stored = (await db.pool.query("SELECT config,version FROM training_routine_library WHERE family_id=$1 AND id='strength-80-v1'", [owner.familyId])).rows[0];
  expect(stored.version).toBe(2); expect(stored.config.circuits[0].rounds[2].selections.upper.stages).toEqual([]);
});

test("apply stages to every matching selection and recover a lost draft response without changing the catalog", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page); const editor = await openOriginal(page);
  let lost = false;
  await page.route("**/api/training/timer/v2", async route => { if (route.request().postDataJSON()?.action === "draft" && !lost) { lost = true; await route.fetch(); await route.abort("failed"); } else await route.continue(); });
  await editBlock(editor, 1);
  await editor.getByLabel("Duración de etapa 1: segundos", { exact: true }).fill("40"); await editor.getByLabel("Duración de etapa 2: segundos", { exact: true }).fill("50");
  page.once("dialog", d => d.accept()); await editor.getByRole("button", { name: "Aplicar a todas las vueltas con este ejercicio", exact: true }).click();
  await editor.getByRole("button", { name: "Guardar borrador", exact: true }).click(); await expect(editor.getByText("Borrador privado guardado.", { exact: true })).toBeVisible();
  const draft = (await db.pool.query("SELECT config FROM training_routine_drafts WHERE owner_member_id=$1", [owner.id])).rows[0].config;
  for (const round of draft.circuits[0].rounds) for (const block of ["bike-a", "bike-b"]) expect(round.selections[block].stages.map((s: { durationSeconds: number }) => s.durationSeconds)).toEqual([40,50,30]);
  expect(draft.cooldown.rounds[0].selections["cooldown-0"].stages).toEqual([]);
  expect((await db.pool.query("SELECT exercise FROM training_exercise_library WHERE family_id=$1 AND id='bike'", [owner.familyId])).rows[0].exercise.stages[0].durationSeconds).toBe(45);
});

test("search preserves ñ, separates instructions from selection and chooses only allowed direct alternatives with keyboard focus", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page);
  const exercises = [
    { id: "wrist", name: "Muñeca móvil", description: "Rotación cómoda de prueba.", stages: [], alternativeIds: ["wrist-alt"] },
    { id: "wrist-n", name: "Muneca ficticia", description: "Otra ficha independiente.", stages: [], alternativeIds: [] },
    { id: "wrist-alt", name: "Muñeca alternativa", description: "Opción directa con control.", stages: [], alternativeIds: [] },
  ];
  await db.pool.query("UPDATE training_exercise_library SET deleted_at=now() WHERE family_id=$1", [owner.familyId]);
  await page.getByRole("button", { name: "Crear rutina", exact: true }).click(); const editor = page.getByTestId("routine-editor");
  await editor.getByRole("button", { name: "Actualizar catálogo disponible", exact: true }).click();
  await editor.getByRole("button", { name: "Agregar bloque de ejercicio", exact: true }).click(); await editBlock(editor, 1);
  await expect(editor.getByRole("heading", { name: "Circuito · bloque 1", exact: true })).toBeFocused();
  const picker = editor.getByRole("region", { name: "Elegir ejercicio", exact: true }), search = picker.getByRole("searchbox", { name: "Buscar ejercicios", exact: true });
  await expect(picker).toContainText("El catálogo está vacío.");
  for (const exercise of exercises) await db.pool.query("INSERT INTO training_exercise_library(id,family_id,exercise,creation_hash) VALUES($1,$2,$3,$4)", [exercise.id, owner.familyId, exercise, "b".repeat(64)]);
  let failed = false;
  await page.route("**/api/training/timer/v2", async route => { if (route.request().method() === "GET" && !failed) { failed = true; await route.abort("failed"); } else await route.continue(); });
  await editor.getByRole("button", { name: "Actualizar catálogo disponible", exact: true }).click(); await expect(editor.getByRole("alert")).toBeVisible();
  await expect(picker).toContainText("El catálogo está vacío.");
  await editor.getByRole("button", { name: "Actualizar catálogo disponible", exact: true }).click(); await expect(editor.getByRole("alert")).toHaveCount(0);
  await search.fill("MUNECA"); await expect(picker.getByRole("button", { name: /^Elegir / })).toHaveCount(1);
  await expect(picker.getByRole("button", { name: "Elegir Muneca ficticia", exact: true })).toBeVisible();
  await search.fill("ROTACION COMODA"); await expect(picker.getByRole("button", { name: /^Elegir / })).toHaveCount(1);
  await picker.getByText("Ver instrucciones de Muñeca móvil", { exact: true }).click();
  await expect(editor.getByRole("heading", { name: "Sin ejercicio seleccionado", exact: true })).toBeVisible();
  await picker.getByRole("button", { name: "Elegir Muñeca móvil", exact: true }).focus(); await page.keyboard.press("Enter");
  await expect(editor.getByRole("heading", { name: "Muñeca móvil", exact: true })).toBeFocused();
  const alternatives = editor.getByRole("region", { name: "Reemplazar ejercicio", exact: true });
  await expect(alternatives.getByRole("button", { name: /^Reemplazar por/ })).toHaveCount(1);
  await alternatives.getByRole("searchbox").fill("sin coincidencias"); await expect(alternatives).toContainText("No hay resultados");
  await alternatives.getByRole("button", { name: "Limpiar búsqueda", exact: true }).click();
  await pick(editor, "Muñeca alternativa", true);
  await expect(editor.getByRole("heading", { name: "Muñeca alternativa", exact: true })).toBeFocused();
  await expect(editor.getByRole("region", { name: "Reemplazar ejercicio", exact: true })).toContainText("No hay alternativas directas disponibles");
  await duration(editor, "Duración del bloque", 61); await editor.getByRole("button", { name: "Guardar rutina", exact: true }).click(); await expect(editor).toHaveCount(0);
  const rows = (await db.pool.query("SELECT config FROM training_routine_library WHERE family_id=$1 AND id <> 'strength-80-v1'", [owner.familyId])).rows;
  expect(rows).toHaveLength(1); expect(rows[0].config.circuits[0].blocks[0].durationSeconds).toBe(61);
  expect(Object.values(rows[0].config.circuits[0].rounds[0].selections)).toMatchObject([{ exercise: { id: "wrist-alt" }, stages: [] }]);
});

test("duration presentation preserves exact seconds and incomplete draft recovery, and compares stages only to the selected block", async ({ page, context }) => {
  const owner = await openTimer(page, context, server, db); await library(page); const editor = await openOriginal(page); await editBlock(editor, 6); await editor.getByLabel("Vuelta para este bloque", { exact: true }).selectOption({ label: "Vuelta 3" });
  await expect(editor.getByLabel("Duración del bloque: minutos", { exact: true })).toHaveValue("1"); await expect(editor.getByLabel("Duración del bloque: segundos", { exact: true })).toHaveValue("30");
  await editor.getByLabel("Duración de etapa 1: segundos", { exact: true }).fill("44");
  await expect(editor.getByRole("status").filter({ hasText: "Faltan 1 s para completar la duración de este bloque." })).toBeVisible();
  await editor.getByLabel("Duración de etapa 1: segundos", { exact: true }).fill("46");
  await expect(editor.getByRole("status").filter({ hasText: "Sobran 1 s respecto de la duración de este bloque." })).toBeVisible();
  await editor.getByLabel("Duración de etapa 1: segundos", { exact: true }).fill("45");
  await duration(editor, "Duración del bloque", 3600); await expect(editor.getByLabel("Duración del bloque: minutos", { exact: true })).toHaveValue("60");
  await editor.getByLabel("Duración del bloque: segundos", { exact: true }).fill("1"); await expect(editor.getByRole("button", { name: "Guardar original", exact: true })).toBeDisabled();
  await expect(editor.getByLabel("Duración del bloque: segundos", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await duration(editor, "Duración del bloque", 90); await editor.getByLabel("Duración del bloque: segundos", { exact: true }).fill("30.5");
  await expect(editor.getByLabel("Duración del bloque: segundos", { exact: true })).toHaveValue("30.5");
  await expect(editor.getByRole("button", { name: "Guardar original", exact: true })).toBeDisabled();
  await editor.getByRole("button", { name: "Guardar borrador", exact: true }).click(); await expect(editor.getByText("Borrador privado guardado.", { exact: true })).toBeVisible();
  let draft = (await db.pool.query("SELECT config FROM training_routine_drafts WHERE owner_member_id=$1", [owner.id])).rows[0].config;
  expect(draft.circuits[0].blocks[5].durationSeconds).toBe(0); expect(draft.circuits[0].rounds[2].selections.upper.stages.map((s: { durationSeconds: number }) => s.durationSeconds)).toEqual([45,45]);
  await page.reload(); await page.getByRole("button", { name: "Rutina de fuerza · 80 min", exact: true }).click(); await page.getByRole("button", { name: "Continuar mi borrador", exact: true }).click(); await editBlock(editor, 6); await editor.getByLabel("Vuelta para este bloque", { exact: true }).selectOption({ label: "Vuelta 3" });
  await expect(editor.getByLabel("Duración del bloque: segundos", { exact: true })).toHaveValue("");
  await duration(editor, "Duración del bloque", 91); await duration(editor, "Duración de etapa 1", 46);
  await expect(editor.getByRole("status").filter({ hasText: "Reparto completo." })).toBeVisible();
  await editor.getByRole("button", { name: "Guardar borrador", exact: true }).click(); await expect(editor.getByText("Borrador privado guardado.", { exact: true })).toBeVisible();
  draft = (await db.pool.query("SELECT config FROM training_routine_drafts WHERE owner_member_id=$1", [owner.id])).rows[0].config;
  expect(draft.circuits[0].blocks[5].durationSeconds).toBe(91); expect(draft.circuits[0].rounds[2].selections.upper.stages.map((s: { durationSeconds: number }) => s.durationSeconds)).toEqual([46,45]);
  expect((await db.pool.query("SELECT config FROM training_routine_library WHERE family_id=$1 AND id='strength-80-v1'", [owner.familyId])).rows[0].config.circuits[0].blocks[5].durationSeconds).toBe(90);
  await editor.getByRole("button", { name: "Agregar etapa", exact: true }).click();
  await editor.getByRole("button", { name: "Eliminar etapa 3", exact: true }).focus(); await page.keyboard.press("Enter");
  await expect(editor.getByRole("button", { name: "Agregar etapa", exact: true })).toBeFocused();
});

test("multiple circuits retain independent rounds through save and reload", async ({ page, context }) => {
  await openTimer(page, context, server, db);
  await library(page);
  const editor = await openOriginal(page);
  await editor.getByRole("button", { name: "Duplicar circuito 1", exact: true }).click();
  await editor.getByLabel("Parte de la rutina", { exact: true }).selectOption({ label: "Circuito de fuerza (copia)" });
  await editor.getByLabel("Nombre de esta parte", { exact: true }).fill("Segundo circuito");
  page.once("dialog", dialog => dialog.accept());
  await editor.getByLabel("Cantidad de vueltas", { exact: true }).selectOption("2");
  await editor.getByRole("button", { name: "Subir circuito 2", exact: true }).click();
  await editor.getByRole("button", { name: "Guardar como nueva rutina", exact: true }).click();
  await expect(editor).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: "Rutina de fuerza · 80 min", exact: true }).click();
  await page.getByRole("button", { name: "Rutinas", exact: true }).click();
  await expect(page.getByText(/2 circuito\(s\) · 2 vueltas · 6 vueltas/)).toBeVisible();
});
