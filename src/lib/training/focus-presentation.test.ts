import { test } from "node:test";
import assert from "node:assert/strict";
import { FOCUS_COLORS, blockFocus, hiitFocus, focusAnnouncement, focusEventKey, type FocusPresentation } from "./focus-presentation.ts";
import { createStrengthRun } from "./strength-timer.ts";
import { createBlockRun, tickBlockRun } from "./block-timer.ts";
import { createHiitRun, tickHiit, hiitTotalMs } from "./hiit.ts";
const config = { rounds: 2, warmupSeconds: 1, exerciseSeconds: 4, internalChangeSeconds: 2, groupChangeSeconds: 2, restSeconds: 5 };
const strength = createStrengthRun(config, 0);
const base = blockFocus(tickBlockRun(strength, 0, 0), strength.phases, 2, true);
test("background contract and contrast for every actual foreground/background pair", () => {
  assert.deepEqual(Object.fromEntries(Object.entries(FOCUS_COLORS).slice(0,6)), { preparation:"#FFC857", warmup:"#FFC857",work:"#38D986",rest:"#4DA6FF",change:"#B39AFF",paused:"#D9E1E8" });
  const luminance = (hex: string) => {
    const c = hex.slice(1).match(/../g)!.map(v => parseInt(v,16)/255).map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4);
    return c[0]*.2126+c[1]*.7152+c[2]*.0722;
  };
  const contrast = (a: string,b: string) => (Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
  // Text, stage borders, progress boundary and outer focus ring against each stage.
  for (const stage of ["preparation","warmup","work","rest","change","paused"] as const) assert.ok(contrast(FOCUS_COLORS.ink, FOCUS_COLORS[stage]) >= 4.5, stage);
  // Panel/control labels, disabled labels, inner focus ring and progress track/fill.
  for (const background of [FOCUS_COLORS.ink,FOCUS_COLORS.hover,FOCUS_COLORS.pressed,FOCUS_COLORS.disabled]) assert.ok(contrast(FOCUS_COLORS.paper,background) >= 4.5, background);
});
test("strength uses structured activity and next side without parsing names", () => {
  const index = strength.phases.findIndex(p => p.side === "Derecho");
  const phase = strength.phases[index];
  const snapshot = { ...tickBlockRun(strength,0,0), phase, phaseIndex:index };
  const model = blockFocus(snapshot,strength.phases,2,true);
  assert.equal(model.current.name,"Flexión"); assert.equal(model.current.group,"Hombros"); assert.equal(model.current.side,"Derecho");
  assert.equal(model.next?.side,"Izquierdo");
  const changing = blockFocus({ ...snapshot, phase: strength.phases[index+1], phaseIndex:index+1 },strength.phases,2,true);
  assert.equal(changing.stage,"change"); assert.equal(changing.current.side,"Izquierdo");
  const absent = blockFocus({ ...snapshot, phase:{...phase, movement:undefined, group:undefined, side:undefined} },strength.phases,2,true);
  assert.equal(absent.current.name,phase.name); assert.equal(absent.current.side,undefined);
});
test("blocks keep free names opaque and omit side; last phase has no next", () => {
  const run = createBlockRun({blocks:[{name:"Derecho no es un lado estructurado",kind:"work",durationSeconds:10}],rounds:1,changeSeconds:0,omitFinalRest:false},0);
  const model = blockFocus(tickBlockRun(run,0,0),run.phases,1);
  assert.equal(model.current.side,undefined); assert.equal(model.next,null);
  assert.match(focusAnnouncement(model),/Última etapa/);
});
test("announcement templates and event identity exclude ticks and progress", () => {
  const model: FocusPresentation = {...base, stage:"work",round:1,current:{name:"Flexión",group:"Hombros",side:"Derecho"},next:{name:"Flexión",group:"Hombros",side:"Izquierdo"}};
  assert.equal(focusAnnouncement(model),"Trabajo. Hombros. Flexión. Lado derecho. Vuelta 1 de 2. Después, Hombros. Flexión. Lado izquierdo.");
  assert.equal(focusEventKey(model),focusEventKey({...model,remainingMs:1,elapsedMs:999}));
  assert.equal(focusAnnouncement({...model,stage:"change"}),"Cambio. Preparate para Hombros. Flexión. Lado derecho. Vuelta 1 de 2.");
  assert.equal(focusAnnouncement({...model,paused:true}),"Sesión pausada. Trabajo. Hombros. Flexión. Lado derecho. Vuelta 1 de 2.");
  assert.equal(focusAnnouncement(model,{paused:true,round:1}),"Sesión reanudada. Trabajo. Hombros. Flexión. Lado derecho. Vuelta 1 de 2.");
  assert.match(focusAnnouncement({...model,stage:"change",round:2},{paused:false,round:1}),/^Vuelta 2 de 2\. Cambio/);
  assert.match(focusAnnouncement({...model,round:2},{paused:false,round:1}),/^Vuelta 2 de 2\. Trabajo/);
  assert.match(focusAnnouncement({...model,current:{name:"Abdominales",side:"Ambos lados"}}),/Ambos lados/);
});
test("HIIT preparation and no-preparation preserve the existing engine", () => {
  for (const preparationSeconds of [0,10]) {
    const c = {preparationSeconds,workSeconds:5,restSeconds:2,rounds:2};
    const model = hiitFocus(tickHiit(createHiitRun(c,0),0),2,hiitTotalMs(c));
    assert.equal(model.stage,preparationSeconds ? "preparation" : "work");
    assert.equal(model.current.side,undefined);
  }
});

test("immersive focus palette stays readable in every theme and stage", async () => {
  const { readFile } = await import("node:fs/promises");
  const tokens = await readFile(new URL("../../../public/design/tokens.css", import.meta.url), "utf8");
  const css = await readFile(new URL("../../app/entrenamiento/focus-screen.module.css", import.meta.url), "utf8");
  const rules = [...tokens.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const values = (body: string) => Object.fromEntries([...body.matchAll(/(--focus-[\w-]+):\s*(#[0-9a-f]{6})/gi)].map(([, key, value]) => [key, value]));
  const base = values(rules.find(([, selector, body]) => selector.includes(":root") && body.includes("--focus-bg"))?.[2] ?? "");
  const luminance = (hex: string) => {
    const c = hex.slice(1).match(/../g)!.map(v => parseInt(v, 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
  };
  const contrast = (a: string, b: string) => (Math.max(luminance(a), luminance(b)) + .05) / (Math.min(luminance(a), luminance(b)) + .05);
  for (const theme of ["light", "dark", "barbie", "synthwave", "river"]) {
    const palette = { ...base, ...values(rules.find(([, selector, body]) => selector.trim() === `:root[data-theme="${theme}"]` && body.includes("--focus-bg"))?.[2] ?? "") };
    assert.ok(contrast(palette["--focus-text"], palette["--focus-bg"]) >= 7, `${theme} title`);
    assert.ok(contrast(palette["--focus-muted"], palette["--focus-bg"]) >= 4.5, `${theme} secondary`);
    for (const key of ["accent", "preparation", "rest", "transition", "high", "sprint"]) {
      assert.ok(contrast(palette[`--focus-${key}`], palette["--focus-bg"]) >= 7, `${theme} ${key} clock`);
      assert.ok(contrast(palette[`--focus-${key}`], palette["--focus-panel"]) >= 3, `${theme} ${key} progress`);
      assert.ok(contrast(palette[`--focus-${key}`], palette["--focus-on-accent"]) >= 4.5, `${theme} ${key} button`);
    }
  }
  assert.match(css, /background:.*var\(--surface\)/);
  assert.match(css, /\.screen\.screen \.current h2\s*\{[^}]*color:var\(--focus-text\)/);
});
