import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { build } from "esbuild";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FOCUS_COLORS, type FocusPresentation } from "../../src/lib/training/focus-presentation";

let script: string, css: string, directory: string;
test.beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(),"timer-focus-"));
  await build({entryPoints:["tests/timer-focus-fixture.tsx"],bundle:true,outfile:join(directory,"fixture.js"),format:"iife",jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'}});
  script = await readFile(join(directory,"fixture.js"),"utf8"); css = await readFile(join(directory,"fixture.css"),"utf8");
});
test.afterAll(async () => { if (directory) await rm(directory,{recursive:true,force:true}); });
// Keep isolated focus evidence outside runners that clear their output directory.
test.afterEach(async ({page}, info) => {
  if (info.status === info.expectedStatus) return;
  const destination = `verification-results/focus-diagnostics/${info.project.name}-${info.title.replace(/[^a-zA-Z0-9-]/g, "-")}`;
  await mkdir(destination, {recursive:true});
  await page.screenshot({path:`${destination}/failure.png`});
  const layout = await page.evaluate(() => ({viewport:{width:innerWidth,height:innerHeight,visual:visualViewport ? {width:visualViewport.width,height:visualViewport.height,offsetTop:visualViewport.offsetTop,scale:visualViewport.scale}:null}, elements:[...document.querySelectorAll('[data-testid="timer-focus"], [data-testid="timer-focus"] *')].map(e => ({tag:e.tagName,text:e.textContent?.slice(0,60),className:e.className,rect:e.getBoundingClientRect().toJSON(),font:getComputedStyle(e).font,overflow:getComputedStyle(e).overflow,scrollTop:e.scrollTop}))}));
  await writeFile(`${destination}/layout.json`,JSON.stringify({errors:info.errors,layout},null,2));
});
const viewports = [{width:1366,height:768},{width:1024,height:768},{width:390,height:844},{width:360,height:640},{width:667,height:375}];
function model(mode: string, stage: FocusPresentation["stage"], paused = false): FocusPresentation {
  const strength = mode === "strength";
  return {stage,paused,phaseKey:`${stage}-1`,round:1,rounds:3,roundLabel:mode === "hiit" ? "Ronda" : "Vuelta",current:{name:stage === "rest" ? "Descanso" : mode === "hiit" ? "Trabajo" : strength ? "Rotación externa" : "Bici",group:strength && stage !== "rest" ? "Hombros" : undefined,side:strength && stage !== "rest" ? "Derecho" : undefined},next:{name:strength ? "Rotación externa" : "Trabajo",side:strength ? "Izquierdo" : undefined},remainingMs:20000,elapsedMs:10000,totalMs:100000,phaseElapsedMs:1000,phaseDurationMs:3000};
}
async function mount(page: Page, value: FocusPresentation) {
  await page.setContent(`<html lang="es"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Prueba del temporizador</title><style>html,body{margin:0}body{font-family:sans-serif}${css}</style></head><body><main id="root"></main><script>${script}</script></body></html>`);
  await page.evaluate(value => window.renderTimerFocus(value),value);
  await expect(page.getByTestId("timer-focus")).toBeVisible();
}
async function essentials(page: Page, value: FocusPresentation) {
  await expect(page.getByRole("button",{name:value.paused ? "Reanudar" : "Pausar",exact:true})).toBeInViewport();
  await expect(page.getByRole("progressbar",{name:"Progreso total del entrenamiento"})).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const root = page.getByTestId("timer-focus");
  const expectedColor = FOCUS_COLORS[value.paused ? "paused" : value.stage];
  const rgb = expectedColor.slice(1).match(/../g)!.map(v => parseInt(v,16));
  await expect(root).toHaveCSS("background-color",`rgb(${rgb.join(", ")})`);
  if(value.stage === "change") { await expect(root.locator('p[class*="hiitClock"]')).toHaveCount(0); await expect(page.getByRole("progressbar",{name:"Progreso del cambio"})).toBeVisible(); await expect(page.getByRole("complementary")).toHaveCount(0); }
  else { const clock = root.locator('p[class*="hiitClock"]'); await expect(clock).toHaveCSS("font-variant-numeric","tabular-nums"); if(value.current.name.length < 40 && await page.evaluate(() => getComputedStyle(document.documentElement).fontSize === "16px")) await expect(clock).toBeInViewport({ratio:1}); expect(await clock.evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(80); }
  const heading = root.getByRole("heading");
  const width = page.viewportSize()!.width;
  expect(await heading.evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(width >= 1024 ? 48 : 32);
  if(value.stage === "work" && await page.evaluate(() => getComputedStyle(document.documentElement).fontSize === "16px")) {
    const share = await root.getByTestId("focus-activity").evaluate(e => { const a=e.getBoundingClientRect(), b=e.parentElement!.getBoundingClientRect(); return a.width*a.height/(b.width*b.height); });
    expect(share).toBeGreaterThanOrEqual(width >= 1024 ? .6 : .5);
  }
  const side = root.getByTestId("focus-activity").locator('[class*="side"]');
  if(await side.count()) expect(await side.evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(width >= 1024 ? 32 : 28);
  for (const button of await root.getByRole("button").all()) {
    const box=await button.boundingBox(); if(box) { expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(44); }
  }
}
for (const viewport of viewports) for (const mode of ["hiit","strength","blocks"]) {
  test(`${mode} focus visual states ${viewport.width}x${viewport.height}`,async ({page},info) => {
    await page.setViewportSize(viewport);
    const stages: FocusPresentation["stage"][] = mode === "hiit" ? ["work","rest","preparation"] : mode === "strength" ? ["work","rest","change","warmup"] : ["work","rest","change"];
    let position: {x:number;y:number}|null=null;
    for (const stage of stages) for (const paused of [false,true]) {
      const value=model(mode,stage,paused); if(stage === "warmup") {value.round=0;value.current={name:"Hombros"};}
      await mount(page,value); await essentials(page,value);
      const box=await page.getByRole("button",{name:paused ? "Reanudar":"Pausar",exact:true}).boundingBox();
      if(position && box) {expect(Math.abs(box.x-position.x)).toBeLessThanOrEqual(1);expect(Math.abs(box.y-position.y)).toBeLessThanOrEqual(1);} if(box)position=box;
      // Chromium baselines are committed; WebKit gets independent captures and the same semantic checks.
      if(info.project.name === "diary-desktop") await expect(page).toHaveScreenshot(`focus-${mode}-${stage}-${paused ? "paused":"active"}-${viewport.width}x${viewport.height}.png`,{animations:"disabled"});
      else await page.screenshot({path:info.outputPath(`${mode}-${stage}-${paused}.png`)});
    }
    const last = model(mode,"work"); last.round=last.rounds; last.next=null;
    if(mode === "strength") last.current.side="Izquierdo";
    await mount(page,last); await essentials(page,last);
    await expect(page.getByRole("complementary")).toContainText("Última etapa");
    if(info.project.name === "diary-desktop") await expect(page).toHaveScreenshot(`focus-${mode}-last-${viewport.width}x${viewport.height}.png`);
  });
}
test("focus disclosure keyboard, announcements, pause and forced colors",async ({page}) => {
  const value=model("strength","change"); await mount(page,value);
  const status=page.getByRole("status"); const announcement=await status.textContent();
  await status.evaluate(element => { (window as unknown as {liveMutations:number}).liveMutations=0; new MutationObserver(() => (window as unknown as {liveMutations:number}).liveMutations++).observe(element,{childList:true,characterData:true,subtree:true}); });
  await page.evaluate(value => window.updateTimerFocus({...value,remainingMs:19000,phaseElapsedMs:1500}),value);
  await expect(page.getByRole("progressbar",{name:"Progreso del cambio"})).toHaveAttribute("value","1500");
  expect(await page.evaluate(() => (window as unknown as {liveMutations:number}).liveMutations)).toBe(0);
  const more=page.getByRole("button",{name:"Más opciones",exact:true}); const pause=page.getByRole("button",{name:"Pausar",exact:true}); const before=await pause.boundingBox();
  await more.focus(); await page.keyboard.press("Space"); await expect(more).toHaveAttribute("aria-expanded","true");
  await page.keyboard.press("Tab"); await expect(page.getByRole("button",{name:"Terminar y revisar"})).toBeFocused();
  await page.keyboard.press("Tab"); await expect(page.getByRole("button",{name:"Descartar",exact:true})).toBeFocused();
  await page.keyboard.press("Escape"); await expect(more).toBeFocused(); await expect(more).toHaveAttribute("aria-expanded","false");
  expect(await pause.boundingBox()).toEqual(before); await expect(status).toHaveText(announcement!);
  await page.getByRole("button",{name:/Silenciar avisos/}).click(); await expect(status).toHaveText(announcement!);
  await pause.click(); await expect(status).toContainText("Sesión pausada. Cambio."); await expect(page.locator('p[class*="hiitClock"]')).toHaveCount(0);
  await page.getByRole("button",{name:"Reanudar",exact:true}).click(); await expect(status).toContainText("Sesión reanudada. Cambio.");
  expect((await new AxeBuilder({page}).include('[data-testid="timer-focus"]').analyze()).violations).toEqual([]);
  await page.emulateMedia({forcedColors:"active",reducedMotion:"reduce"});
  await page.keyboard.press("Tab"); await more.focus(); await expect(more).toHaveCSS("outline-style","solid");
  if(test.info().project.name === "diary-desktop") await expect(page).toHaveScreenshot("focus-forced-colors.png");
  else await page.screenshot({path:test.info().outputPath("forced-colors.png")});
});
test("long names, absent/both sides and 200 percent text reflow",async ({page},info) => {
  for(const viewport of [viewports[0],viewports[3],viewports[4],{width:320,height:640}]) for(const stage of ["work","change"] as const) {
    await page.setViewportSize(viewport);
    const value=model("blocks",stage); value.current={name:"X".repeat(80)};
    await mount(page,value); await essentials(page,value);
    const heading=page.getByRole("heading"); expect(await heading.evaluate(e => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight + 1)).toBe(true);
    await page.addStyleTag({content:"html{font-size:200%}"}); await essentials(page,value);
    expect(await heading.evaluate(e => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight + 1)).toBe(true);
    await page.getByRole("button",{name:"Más opciones"}).click();
    await page.getByRole("button",{name:"Más opciones"}).focus();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button",{name:"Terminar y revisar"})).toBeInViewport({ratio:1});
    if(info.project.name === "diary-desktop") await expect(page).toHaveScreenshot(`large-text-${stage}-${viewport.width}.png`);
    else await page.screenshot({path:info.outputPath(`large-text-${stage}-${viewport.width}.png`)});
  }
  await mount(page,{...model("strength","work"),current:{name:"Movimiento",side:"Ambos lados"}});
  await expect(page.getByTestId("focus-activity").getByText("AMBOS LADOS",{exact:true})).toBeVisible();
});


test("pointer actions in the disclosure dispatch once without moving under the tap", async ({page}, info) => {
  await page.setViewportSize({width:390,height:844});
  await mount(page,{...model("strength","warmup"),round:0,current:{name:"Hombros"},next:{name:"Codos"}});
  await page.getByRole("button",{name:"Más opciones",exact:true}).click();
  const finish = page.getByRole("button",{name:"Terminar y revisar",exact:true});
  if(info.project.name === "diary-desktop") await finish.click(); else await finish.tap();
  expect(await page.evaluate(() => window.focusActions)).toEqual(["finish"]);
});

test("routine removes duplicate labels and previews instructions on desktop", async ({ page }, info) => {
  const value = model("strength", "warmup", true);
  value.contextLabel = "Entrada en calor";
  value.current = { name: "Movilidad general", group: "Movilidad general", description: "Mové suavemente hombros, cadera y tobillos, sin forzar el recorrido." };
  value.next = { name: "Marchas", group: "Marchas" };
  for (const viewport of [{ width: 1366, height: 620 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await mount(page, value);
    await page.evaluate(value => window.renderTimerFocus(value, {}), value);
    const activity = page.getByTestId("focus-activity");
    await expect(activity.getByText("Movilidad general", { exact: true })).toHaveCount(1);
    await expect(page.getByRole("complementary").getByText("Marchas", { exact: true })).toHaveCount(1);
    await expect(page.getByText("Entrada en calor", { exact: true })).toHaveCount(0);
    const description = activity.getByText(value.current.description!, { exact: true });
    if (viewport.width >= 1024) await expect(description).toBeVisible();
    else await expect(description).toBeHidden();
    await expect(page.getByRole("button", { name: "Reanudar", exact: true })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.screenshot({ path: info.outputPath(`routine-clarity-${viewport.width}.png`) });
    const instructions = page.getByRole("button", { name: "Instrucciones", exact: true });
    await instructions.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("region", { name: "Instrucciones de Fuerza" }).getByText(value.current.description!, { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(instructions).toBeFocused();
  }
});
