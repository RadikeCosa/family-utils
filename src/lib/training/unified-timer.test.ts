import assert from "node:assert/strict";
import test from "node:test";
import { addSimpleStep, clonePart, legacyTimerConfig, newUnifiedTimer, unifiedConfig, unifiedRounds } from "./unified-timer.ts";
import { generateBlockPhases } from "./block-timer.ts";
import { createRoutineRun, generateRoutinePhases, validateRoutine } from "./routine-timer.ts";
import { checkpointRoutine, readRoutineCheckpoint, restoreRoutineRun } from "./routine-recovery.ts";
import { routineRounds, routineTotalSeconds } from "./routine-editor.ts";
test("legacy conversion preserves the exact phase timeline, transitions and omitted final rest",()=>{
  for(const omitFinalRest of [false,true])for(const changeSeconds of [0,3]){
    const old={blocks:[{name:"Trabajo",kind:"work" as const,durationSeconds:5},{name:"Descanso",kind:"rest" as const,durationSeconds:2}],rounds:3,changeSeconds,omitFinalRest};
    const value=unifiedConfig(legacyTimerConfig(old,"legacy","Ejemplo"));
    assert.deepEqual(generateRoutinePhases(value).map(p=>[p.kind,p.durationMs]),generateBlockPhases(old).map(p=>[p.kind,p.durationMs]));
    assert.equal(routineTotalSeconds(value)*1000,generateBlockPhases(old).reduce((n,p)=>n+p.durationMs,0));
  }
});
test("block copies are independent and get new block, step and round identities",()=>{
  const config=newUnifiedTimer(),source=config.circuits[0],copy=clonePart(source);
  assert.notEqual(copy.id,source.id);assert.notEqual(copy.blocks[0].id,source.blocks[0].id);assert.notEqual(copy.rounds[0].id,source.rounds[0].id);
  copy.rounds[0].selections[copy.blocks[0].id].exercise.description="Copia";
  assert.notEqual(copy.rounds[0].selections[copy.blocks[0].id].exercise.description,source.rounds[0].selections[source.blocks[0].id].exercise.description);
  assert.equal(validateRoutine({...config,circuits:[source,copy]}).length,0);
});
test("multi-block rounds are independent and the expanded limit includes transitions",()=>{
  let config=newUnifiedTimer();config.circuits.push(clonePart(config.circuits[0]));config=routineRounds(config,config.circuits[1].id,4);
  assert.equal(config.circuits[0].rounds.length,1);assert.equal(routineTotalSeconds(config),300);
  config.circuits[0].blocks[0].durationSeconds=3600;config.circuits[0].rounds=Array.from({length:4},(_,i)=>({...structuredClone(config.circuits[0].rounds[0]),id:`r${i}`}));config.circuits=config.circuits.slice(0,1);config.circuits[0].changeSeconds=1;
  assert.throws(()=>unifiedConfig(config),/cuatro horas/);
});
test("drafts can be incomplete, and reload preserves transitions and recovers in pause",()=>{
  const config=newUnifiedTimer();config.circuits[0]=addSimpleStep(config.circuits[0],"rest");config.circuits[0].changeSeconds=4;config.circuits[0].omitFinalRest=true;
  const run=createRoutineRun(config,0),checkpoint=checkpointRoutine("scope","11111111-1111-4111-8111-111111111111",config,run,"run");
  const store={getItem:()=>JSON.stringify(checkpoint),removeItem:()=>{}};
  const restored=readRoutineCheckpoint(store,"scope");assert.ok(restored);assert.equal(restored.config.circuits[0].changeSeconds,4);assert.equal(restored.config.circuits[0].omitFinalRest,true);assert.equal(restoreRoutineRun(restored,9000).run.paused,true);
  config.circuits[0].blocks[0].durationSeconds=0;assert.doesNotThrow(()=>unifiedConfig(config,false));assert.throws(()=>unifiedConfig(config));
});

test("legacy empty rounds and change duration remain incomplete until explicitly repaired",()=>{
  let value=legacyTimerConfig({blocks:[{kind:"work",name:"Ejercicio",durationSeconds:20}],rounds:null,changeSeconds:null,omitFinalRest:false},"draft","Anterior");
  assert.doesNotThrow(()=>unifiedConfig(value,false));assert.throws(()=>unifiedConfig(value));
  value=unifiedRounds(value,value.circuits[0].id,2);assert.equal(value.circuits[0].rounds[1].selections[value.circuits[0].blocks[0].id].exercise.name,"Ejercicio");
  value.circuits[0].changeSeconds=0;assert.doesNotThrow(()=>unifiedConfig(value));
});
