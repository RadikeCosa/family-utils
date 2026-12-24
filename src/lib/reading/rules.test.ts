import test from "node:test";
import assert from "node:assert/strict";
import { validMinutes, validDay, readingLevel } from "./rules.ts";
test("duraciones en intervalos de cinco", () => {
  for (const n of [15,20,60,180]) assert.equal(validMinutes(n),true);
  for (const n of [0,10,16,181,185,NaN,"15",null]) assert.equal(validMinutes(n),false);
});
test("días civiles y niveles", () => {
  assert.equal(validDay("2024-02-29","2024-03-01"),true);
  assert.equal(validDay("2024-02-30","2024-03-01"),false);
  assert.equal(validDay("2024-03-02","2024-03-01"),false);
  assert.deepEqual([0,15,30,60,180].map(readingLevel),[0,1,2,3,4]);
});
