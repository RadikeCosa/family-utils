import assert from "node:assert/strict";
import test from "node:test";
import { matchesExerciseSearch, normalizeExerciseSearch } from "./exercise-search.ts";

test("exercise search handles composed accents, case and whitespace without conflating ñ with n", () => {
  assert.equal(normalizeExerciseSearch("  BÍCEPS  "), "biceps");
  assert.equal(normalizeExerciseSearch("N\u0303"), "ñ");
  assert.notEqual(normalizeExerciseSearch("AÑO"), normalizeExerciseSearch("ANO"));
  assert.ok(matchesExerciseSearch({ name: "Bíceps", description: "Movimiento suave" }, "BICEPS"));
  assert.ok(matchesExerciseSearch({ name: "Bíceps", description: "Movilidad de muñecas" }, "mun\u0303ecas"));
  assert.equal(matchesExerciseSearch({ name: "Muñeca", description: "Suave" }, "muneca"), false);
  assert.ok(matchesExerciseSearch({ name: "Bíceps", description: "Suave" }, "  "));
});
