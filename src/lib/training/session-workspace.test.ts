import test from "node:test";
import assert from "node:assert/strict";
import { importSession, exportSession, category } from "./session-workspace.ts";
import { createRoutineRun, generateRoutinePhases } from "./routine-timer.ts";
import { routinePresentation, routineScreen } from "./routine-presentation.ts";
import { libraryConfig } from "./routine-library.ts";
import { checkpointRoutine, readRoutineCheckpoint } from "./routine-recovery.ts";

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

test("presenta acciones, anticipación y lados sin modificar los intervalos", () => {
  const config = importSession({ nombre: "Prueba", estaciones: [
    { etapa: "Bici", ejercicio: "Bici fija", duracion_s: 30, indicacion: "Pedaleá sentado", fases: [
      { fase: "Ágil · máximo 7/10", segundos: 20 }, { fase: "Recuperación activa", segundos: 10 }] },
    { etapa: "Coordinación", ejercicio: "Marcha", duracion_s: 60, indicacion: "Sin rebotes", fases: [
      { fase: "Preparación", segundos: 10 }, { fase: "Rodillas arriba", segundos: 20 },
      { fase: "Talones a la cola", segundos: 20 }, { fase: "Transición", segundos: 10 }] },
    { etapa: "Fuerza", ejercicio: "Curl", duracion_s: 40, fases: [
      { fase: "Derecha", segundos: 18 }, { fase: "Cambio de lado", segundos: 4 }, { fase: "Izquierda", segundos: 18 }] },
  ] }, [], "test");
  const phases = generateRoutinePhases(config);
  assert.equal(phases.reduce((n, p) => n + p.durationMs, 0), 130000);
  assert.equal(routinePresentation(phases, 0)?.title, "Ágil · máximo 7/10");
  assert.equal(routinePresentation(phases, 1)?.next, "Preparación · 00:10");
  assert.equal(routinePresentation(phases, 2)?.title, "Rodillas arriba");
  assert.equal(routinePresentation(phases, 3)?.title, "Rodillas arriba");
  assert.equal(routinePresentation(phases, 4)?.title, "Talones a la cola");
  assert.equal(routinePresentation(phases, 5)?.title, "Curl");
  assert.equal(routinePresentation(phases, 7)?.side, "Izquierdo");
  assert.equal(routineScreen(phases, 0, true).stage, "paused");
  assert.deepEqual(importSession(JSON.parse(exportSession(config)), [], "test"), config);
});

test("conserva metadatos, límites y texto heredado en el contrato v2", () => {
  const config = importSession({ nombre: "Prueba", estaciones: [
    { etapa: "Uno", ejercicio: "Bici fija", duracion_s: 20, indicacion: "Sentado", fases: [{ fase: "Ágil · máximo 7/10", segundos: 20 }] },
  ] }, [], "test");
  const selection = config.circuits[0].rounds[0].selections.b0;
  const stage = selection.stages[0];
  stage.presentation = { type: "work", intensity: "Ágil", effortTarget: { value: 7, qualifier: "maximum" }, equipment: "Bici", load: { value: 2, unit: "kg" } };
  assert.deepEqual(libraryConfig(JSON.parse(exportSession(config))), config);
  const checkpoint = checkpointRoutine("test", "f0000000-0000-4000-8000-000000000001", config, createRoutineRun(config, 0), "run");
  assert.deepEqual(readRoutineCheckpoint({ getItem: () => JSON.stringify(checkpoint), removeItem() {} }, "test"), checkpoint);
  assert.equal(routinePresentation(generateRoutinePhases(config), 0)?.effort, "Máximo 7/10");
  stage.presentation.effortTarget!.value = 11;
  assert.throws(() => libraryConfig(config));
  delete stage.presentation;
  stage.instruction = "Ágil · máximo 7/10 · Sentado";
  assert.equal(routinePresentation(generateRoutinePhases(config), 0)?.title, "Ágil · máximo 7/10");
  stage.instruction = "Ritmo · texto desconocido";
  assert.equal(routinePresentation(generateRoutinePhases(config), 0)?.instruction, "Ritmo · texto desconocido");
});
