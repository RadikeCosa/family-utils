import test from "node:test";
import assert from "node:assert/strict";
import { importSession, exportSession, category } from "./session-workspace.ts";
import { generateRoutinePhases } from "./routine-timer.ts";

test("importa estaciones y conserva pausas e indicaciones al exportar", () => {
  const config = importSession({ nombre: "Prueba", duracion_s: 90, estaciones: [
    { etapa: "Circuito", inicio_s: 0, duracion_s: 60, ejercicio: "Remo", indicacion: "Controlar", fases: [{fase:"Trabajo",segundos:40},{fase:"Pausa",segundos:20}] },
    { etapa: "Circuito", inicio_s: 60, duracion_s: 30, ejercicio: "Descanso", fases: [{fase:"Descanso",segundos:30}] }
  ] }, [], "test");
  const phases = generateRoutinePhases(config);
  assert.deepEqual(phases.map(p => p.durationMs), [40000,20000,30000]);
  assert.deepEqual(phases.map(p => p.kind), ["work","rest","rest"]);
  assert.deepEqual(importSession(JSON.parse(exportSession(config)), [], "test"), config);
  assert.equal(category("TR02"), "Tracción");
});

test("rechaza tiempos inconsistentes", () => {
  assert.throws(() => importSession({ nombre:"Prueba", estaciones: [
    { etapa:"Uno", inicio_s:5, duracion_s:30, ejercicio:"Bici" }
  ] }, [], "test"));
});
