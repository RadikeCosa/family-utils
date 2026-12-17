import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { catalog as liveCatalog, trainingFastScope, trainingCatalogAllowed, parseChangedEntries } from "../scripts/verification-impact.mjs";
import { runStage, fastResultsPassed } from "../scripts/run-training-fast.mjs";
import { assessMainEvidence } from "../scripts/check-main-ci-evidence.mjs";

const policy = JSON.parse(await readFile(new URL("../scripts/training-fast-policy.json", import.meta.url), "utf8"));
// Keep the simulated pre-PR-2 catalogue stable when these mechanism tests run after PR 2.
const catalog = structuredClone(liveCatalog);
const training = catalog.domains.entrenamiento;
training.nodeTests = training.nodeTests.filter(file => !policy.catalogDelta.nodeAdd.includes(file));
for (const suite of training.browser) suite.files = suite.files.filter(file => !policy.catalogDelta.browserAdd.includes(file));
let diary = training.browser.find(suite => suite.kind === "training-diary");
if (!diary) { diary = { kind: "training-diary", files: [] }; training.browser.push(diary); }
for (const file of policy.catalogDelta.browserRemove.filter(file => !file.includes("block-timer"))) if (!diary.files.includes(file)) diary.files.push(file);
if (!training.browser.some(suite => suite.kind === "block-timer")) training.browser.push({ kind: "block-timer", files: ["tests/e2e/training-block-timer.spec.ts"] });
const expectedChanges = Object.entries(policy.operations).map(([path, statuses]) => ({ path, status: statuses[0] }));
const candidate = structuredClone(catalog);
candidate.domains.entrenamiento.nodeTests.push(...policy.catalogDelta.nodeAdd);
for (const suite of candidate.domains.entrenamiento.browser) {
  if (suite.kind === "training-diary") suite.files.push(...policy.catalogDelta.browserAdd);
  suite.files = suite.files.filter(file => !policy.catalogDelta.browserRemove.includes(file));
}
candidate.domains.entrenamiento.browser = candidate.domains.entrenamiento.browser.filter(suite => suite.files.length);
const context = { policy, previousCatalog: catalog, currentCatalog: candidate };

test("the complete predicted PR 2 manifest qualifies using only the base policy", () => {
  assert.ok(expectedChanges.length > 150);
  assert.equal(expectedChanges.filter(item => item.path.endsWith(".png")).length, 124);
  assert.equal(trainingFastScope(expectedChanges, context).eligible, true);
  assert.equal(trainingFastScope(expectedChanges, { ...context, policy: null }).eligible, false);
});
test("exact operations include deleted files and both sides of a rename", () => {
  const permitted = parseChangedEntries("D\0src/app/entrenamiento/TimerModes.tsx\0R100\0src/app/entrenamiento/ActivityDashboard.tsx\0src/app/entrenamiento/ActivityMonth.tsx\0");
  assert.equal(trainingFastScope(permitted, { ...context, currentCatalog: catalog }).eligible, true);
  for (const changes of [
    [{ path: "src/app/entrenamiento/TimerModes.tsx", status: "M" }],
    [{ path: "src/app/entrenamiento/page.tsx", status: "M" }],
    [{ path: "tests/training-diary-fixture.mjs", status: "M" }],
    [{ path: "scripts/training-fast-policy.json", status: "M" }],
    [{ path: "unmapped.ts", status: "A" }],
    [{ path: "src/app/entrenamiento/ActivityMonth.tsx", oldPath: "src/components/Shared.tsx", status: "R100" }],
    [{ path: "src/components/Shared.tsx", oldPath: "src/app/entrenamiento/ActivityDashboard.tsx", status: "R100" }],
  ]) assert.equal(trainingFastScope(changes, { ...context, currentCatalog: catalog }).eligible, false);
  assert.throws(() => parseChangedEntries("R100\0missing-destination\0"));
});
test("catalogue exception compares the entire structure and permits only matching additions/deletions", () => {
  assert.equal(trainingCatalogAllowed(catalog, candidate, policy, expectedChanges), true);
  assert.equal(trainingCatalogAllowed(catalog, candidate, policy, []), false);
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
    await writeFile(path.join(dir, "src/app/entrenamiento/ActivityMonth.tsx"), "export {};\n"); git("add", "src/app/entrenamiento/ActivityMonth.tsx"); git("commit", "-qm", "UI");
    const changes = parseChangedEntries(git("diff", "--name-status", "-z", base, "HEAD"));
    assert.equal(changes.length, 2);
    assert.equal(trainingFastScope(changes, { ...context, currentCatalog: catalog }).eligible, false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test("failure, omitted stages, skipped TAP cases and deadline block without another suite", async () => {
  assert.equal(fastResultsPassed([{ status: "passed" }], 4), false);
  assert.equal(fastResultsPassed([{ status: "failed" }], 1), false);
  const timeout = await runStage(process.execPath, ["-e", "setInterval(()=>{},1000)"], { name: "deadline", remainingMs: 40 });
  assert.equal(timeout.status, "timeout");
  const skip = await runStage(process.execPath, ["-e", "console.log('# tests 1\\n# pass 0\\n# fail 0\\n# skipped 1')"], { name: "skip", remainingMs: 2000, format: "tap" });
  assert.equal(skip.status, "failed");
});
