import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { catalog as liveCatalog, trainingFastScope, trainingCatalogAllowed, parseChangedEntries } from "../scripts/verification-impact.mjs";
import { runStage, fastResultsPassed, fastDurationPassed } from "../scripts/run-training-fast.mjs";
import { assessMainEvidence } from "../scripts/check-main-ci-evidence.mjs";

const policy = JSON.parse(await readFile(new URL("../scripts/training-fast-policy.json", import.meta.url), "utf8"));
// Reconstruct the catalogue before the stopwatch so the test also runs after its delivery.
const catalog = structuredClone(liveCatalog);
const training = catalog.domains.entrenamiento;
const stopwatchTest = "src/lib/training/stopwatch.test.ts";
const stopwatchBrowser = "tests/e2e/training-stopwatch.spec.ts";
training.nodeTests = training.nodeTests.filter(file => file !== stopwatchTest);
for (const suite of training.browser) suite.files = suite.files.filter(file => file !== stopwatchBrowser);

const expectedOperations = {
  "src/app/entrenamiento/DiaryApp.tsx": ["M"],
  "src/app/entrenamiento/Stopwatch.tsx": ["A", "M"],
  "src/app/entrenamiento/stopwatch.module.css": ["A", "M"],
  "src/app/entrenamiento/useStopwatchWakeLock.ts": ["A", "M"],
  "src/lib/training/stopwatch.ts": ["A", "M"],
  "src/lib/training/stopwatch-storage.ts": ["A", "M"],
  [stopwatchTest]: ["A", "M"],
  [stopwatchBrowser]: ["A", "M"],
  "scripts/verification-catalog.json": ["M"],
  "sources/training-diary.md": ["M"],
};
const expectedChanges = Object.entries(expectedOperations).map(([path, statuses]) => ({ path, status: statuses[0] }));
const candidate = structuredClone(catalog);
candidate.domains.entrenamiento.nodeTests.push(stopwatchTest);
candidate.domains.entrenamiento.browser.find(suite => suite.kind === "training-diary").files.push(stopwatchBrowser);
const context = { policy, previousCatalog: catalog, currentCatalog: candidate };

test("the independently specified stopwatch manifest qualifies using only the exact base policy", () => {
  assert.deepEqual(policy.operations, expectedOperations);
  assert.deepEqual(policy.catalogDelta, { nodeAdd: [stopwatchTest], browserAdd: [stopwatchBrowser], browserRemove: [] });
  assert.deepEqual(policy.candidateTests, ["src/lib/training/activity-month.test.ts", "src/lib/training/month-reader.test.ts", stopwatchTest]);
  assert.deepEqual(policy.candidateBrowser, ["tests/e2e/training-readonly.spec.ts", stopwatchBrowser]);
  assert.equal(trainingFastScope(expectedChanges, context).eligible, true);
  assert.equal(trainingFastScope(expectedChanges, { ...context, policy: null }).eligible, false);
  for (const [path, statuses] of Object.entries(expectedOperations)) {
    for (const status of statuses) assert.equal(trainingFastScope([{ path, status }], { ...context, currentCatalog: catalog }).eligible, true, `${status} ${path}`);
  }
});
test("unlisted files and operations reject the entire stopwatch change", () => {
  const forbidden = [
    "src/app/api/training/entries/route.ts", "src/lib/access/policy.ts", "src/lib/auth/context.ts",
    "sources/champions/permisos-check.sql", "drizzle/0081_stopwatch.sql", "src/db/schema.ts",
    ".github/workflows/ci.yml", "playwright.training-fast.config.ts", "scripts/training-fast-policy.json",
    "src/app/entrenamiento/page.tsx", "src/app/entrenamiento/ActivityMonth.tsx",
    "src/app/entrenamiento/TrainingConstruction.tsx", "tests/training-diary-fixture.mjs",
    "src/app/entrenamiento/Other.tsx", "unmapped.ts",
  ];
  for (const path of forbidden) {
    for (const status of ["A", "M", "D"]) {
      assert.equal(trainingFastScope([...expectedChanges, { path, status }], context).eligible, false, `${status} ${path}`);
    }
  }
  for (const path of Object.keys(expectedOperations)) {
    assert.equal(trainingFastScope([...expectedChanges, { path, status: "D" }], context).eligible, false, `D ${path}`);
  }
  for (const changes of [
    [{ path: "src/app/entrenamiento/Stopwatch.tsx", oldPath: "src/components/Shared.tsx", status: "R100" }],
    [{ path: "src/components/Shared.tsx", oldPath: "src/app/entrenamiento/Stopwatch.tsx", status: "R100" }],
    [{ path: "src/lib/training/stopwatch.ts", oldPath: "src/lib/training/stopwatch-storage.ts", status: "R100" }],
  ]) assert.equal(trainingFastScope(changes, { ...context, currentCatalog: catalog }).eligible, false);
});
test("explicitly authorized deletions and both sides of a rename are still supported by the mechanism", () => {
  const syntheticPolicy = { ...policy, operations: { "retired.ts": ["D"], "old.ts": ["D"], "new.ts": ["A"] } };
  const permitted = parseChangedEntries("D\0retired.ts\0R100\0old.ts\0new.ts\0");
  assert.equal(trainingFastScope(permitted, { ...context, policy: syntheticPolicy, currentCatalog: catalog }).eligible, true);
  for (const diff of ["D\0unknown.ts\0", "R100\0unknown.ts\0new.ts\0", "R100\0old.ts\0unknown.ts\0"]) {
    assert.equal(trainingFastScope(parseChangedEntries(diff), { ...context, policy: syntheticPolicy, currentCatalog: catalog }).eligible, false);
  }
  assert.throws(() => parseChangedEntries("R100\0missing-destination\0"));
});
test("catalogue exception compares the entire structure and permits only matching additions/deletions", () => {
  assert.equal(trainingCatalogAllowed(catalog, candidate, policy, expectedChanges), true);
  assert.equal(trainingCatalogAllowed(catalog, candidate, policy, []), false);
  assert.equal(trainingCatalogAllowed(catalog, candidate, policy, expectedChanges.filter(change => change.path !== stopwatchTest)), false);
  assert.equal(trainingCatalogAllowed(catalog, candidate, policy, expectedChanges.filter(change => change.path !== stopwatchBrowser)), false);
  const mutations = [
    value => value.domains.tasks.nodeTests.pop(),
    value => value.sharedPrefixes.push("unsafe/"),
    value => value.domains.entrenamiento.dependsOn.push("tasks"),
    value => { value.domains.entrenamiento.browser.find(suite => suite.kind === "training-diary").kind = "default"; },
    value => value.domains.entrenamiento.nodeTests.splice(0, 1),
    value => value.domains.entrenamiento.paths.push("src/lib/auth/"),
    value => value.domains.entrenamiento.routeTests.pop(),
  ];
  for (const mutate of mutations) {
    const changed = structuredClone(candidate); mutate(changed);
    assert.equal(trainingFastScope(expectedChanges, { ...context, currentCatalog: changed }).eligible, false);
  }
});
test("a declared catalogue deletion removes only the matching suite when its last file is deleted", () => {
  const previous = structuredClone(catalog);
  const retired = "tests/e2e/training-block-timer.spec.ts";
  previous.domains.entrenamiento.browser.push({ kind: "block-timer", files: [retired] });
  const deletionPolicy = { ...policy, catalogDelta: { nodeAdd: [], browserAdd: [], browserRemove: [retired] } };
  assert.equal(trainingCatalogAllowed(previous, catalog, deletionPolicy, [{ path: retired, status: "D" }]), true);
  assert.equal(trainingCatalogAllowed(previous, catalog, deletionPolicy, []), false);
});
test("a UI push after a failed/pending/cancelled main push cannot qualify", () => {
  const base = "a".repeat(40), changes = [{ status: "M", path: "src/app/entrenamiento/DiaryApp.tsx" }];
  const workflow = { id: 1, path: ".github/workflows/ci.yml", state: "active" };
  const run = { id: 2, workflow_id: 1, run_attempt: 1, head_sha: base, head_branch: "main", event: "push", status: "completed", conclusion: "success" };
  const jobs = [{ run_id: 2, run_attempt: 1, name: "check", status: "completed", conclusion: "success" }];
  for (const state of ["failure", "cancelled", null]) {
    const evidence = assessMainEvidence({ sha: base, workflow, runs: [{ ...run, conclusion: state }], jobs });
    assert.equal(trainingFastScope(changes, { ...context, currentCatalog: catalog, event: "main", base, evidence }).eligible, false);
  }
  const approved = assessMainEvidence({ sha: base, workflow, runs: [run], jobs });
  const main = { ...context, currentCatalog: catalog, event: "main", base, evidence: approved };
  assert.equal(trainingFastScope(changes, main).eligible, true);
  for (const overrides of [{ evidence: null }, { ancestor: false }, { alert: "diff unreadable" }, { base: "b".repeat(40) }]) assert.equal(trainingFastScope(changes, { ...main, ...overrides }).eligible, false);
});
test("the complete range retains changes from earlier commits, not just the last UI commit", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "training-fast-range-"));
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
  try {
    git("init", "-q"); git("config", "user.email", "fixture@example.invalid"); git("config", "user.name", "Fixture");
    git("commit", "--allow-empty", "-qm", "base"); const base = git("rev-parse", "HEAD").trim();
    const { mkdir, writeFile } = await import("node:fs/promises");
    await mkdir(path.join(dir, "src/lib/auth"), { recursive: true });
    await writeFile(path.join(dir, "src/lib/auth/context.ts"), "export {};\n"); git("add", "src/lib/auth/context.ts"); git("commit", "-qm", "unverified auth change");
    await mkdir(path.join(dir, "src/app/entrenamiento"), { recursive: true });
    await writeFile(path.join(dir, "src/app/entrenamiento/Stopwatch.tsx"), "export {};\n"); git("add", "src/app/entrenamiento/Stopwatch.tsx"); git("commit", "-qm", "UI");
    const changes = parseChangedEntries(git("diff", "--name-status", "-z", base, "HEAD"));
    assert.equal(changes.length, 2);
    assert.equal(trainingFastScope(changes, { ...context, currentCatalog: catalog }).eligible, false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test("the preparatory budget is inclusive and the functional budget is strictly below 120 seconds", () => {
  assert.equal(fastDurationPassed(80000, true), true);
  assert.equal(fastDurationPassed(80001, true), false);
  assert.equal(fastDurationPassed(119999, false), true);
  assert.equal(fastDurationPassed(120000, false), false);
  for (const invalid of [-1, NaN, Infinity, undefined, "1000"]) {
    assert.equal(fastDurationPassed(invalid, false), false);
    assert.equal(fastDurationPassed(invalid, true), false);
  }
});
test("failure, omitted stages, skipped TAP cases and deadline block without another suite", async () => {
  assert.equal(fastResultsPassed([{ status: "passed" }], 4), false);
  assert.equal(fastResultsPassed([{ status: "failed" }], 1), false);
  const timeout = await runStage(process.execPath, ["-e", "setInterval(()=>{},1000)"], { name: "deadline", remainingMs: 40 });
  assert.equal(timeout.status, "timeout");
  const skip = await runStage(process.execPath, ["-e", "console.log('# tests 1\\n# pass 0\\n# fail 0\\n# skipped 1')"], { name: "skip", remainingMs: 2000, format: "tap" });
  assert.equal(skip.status, "failed");
});
