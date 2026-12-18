import assert from "node:assert/strict";
import test from "node:test";
import { catalog } from "../scripts/verification-impact.mjs";
import { planBrowserSuites, shouldStopLocally, parsePlaywright, parseTap } from "../scripts/run-verification-suites.mjs";

test("TAP summaries count cancelled and TODO tests as non-approving and preserve failure details", () => {
  const report = parseTap(`# tests 4
# pass 1
# fail 1
# cancelled 1
# skipped 0
# todo 1
not ok 2 - assertion regression
  ---
  error: 'Expected 2 to equal 3'
  ...
`);
  assert.deepEqual(report, {
    executed: 4,
    passed: 1,
    failed: 2,
    skipped: 1,
    failures: [{ title: "assertion regression", message: "Expected 2 to equal 3" }],
  });
  assert.equal(parseTap("# tests 0\n# pass 0\n# fail 0\n"), null);
});

test("TAP summaries retain multiline assertion messages", () => {
  const report = parseTap(`# tests 1
# pass 0
# fail 1
not ok 1 - multiline assertion
  ---
  error: |-
    AssertionError: expected the route to succeed
      at TestContext.<anonymous> (tests/example.test.mjs:10:2)
  ...
`);
  assert.equal(report.failures[0].message, "AssertionError: expected the route to succeed\n  at TestContext.<anonymous> (tests/example.test.mjs:10:2)");
});

test("Playwright reports count and identify failures without accepting skipped tests", () => {
  const report = {
    suites: [{
      specs: [
        { title: "passes", tests: [{ status: "expected", projectName: "Chromium" }] },
        { title: "missing browser dependency", tests: [{ status: "unexpected", projectName: "WebKit", results: [{ errors: [{ message: "launch failed\nmore details" }] }] }] },
        { title: "skipped", tests: [{ status: "skipped" }] },
      ],
      suites: [{ specs: [{ title: "nested failure", tests: [{ status: "unexpected", results: [{ status: "failed", error: { message: "assertion failed" } }] }] }] }],
    }],
  };

  assert.deepEqual(parsePlaywright(JSON.stringify(report)), {
    executed: 4,
    passed: 1,
    failed: 2,
    skipped: 1,
    unstable: 0,
    failures: [
      { title: "missing browser dependency", project: "WebKit", message: "launch failed" },
      { title: "nested failure", project: "desconocido", message: "assertion failed" },
    ],
  });
});

test("empty or invalid Playwright reports fail closed", () => {
  assert.equal(parsePlaywright("not-json"), null);
  assert.equal(parsePlaywright(JSON.stringify({ suites: [] })), null);
});

test("global Playwright errors invalidate otherwise successful reports", () => {
  const report = parsePlaywright(JSON.stringify({ suites: [], errors: [{ message: "global teardown failed" }] }));
  assert.equal(report.failed, 1);
  assert.equal(report.passed, 0);
  assert.equal(report.failures[0].message, "global teardown failed");
});

test("flaky tests are counted as failures with their diagnostic", () => {
  const report = parsePlaywright(JSON.stringify({ suites: [{ specs: [{ title: "unstable route", tests: [{ status: "flaky" }] }] }] }));
  assert.equal(report.unstable, 1);
  assert.equal(report.failed, 1);
  assert.equal(report.passed, 0);
  assert.equal(report.failures[0].title, "unstable route");
});

test("local execution stops after failure while CI retains subsequent coverage", () => {
  assert.equal(shouldStopLocally(undefined, false), true);
  assert.equal(shouldStopLocally("false", false), true);
  assert.equal(shouldStopLocally(undefined, true), false);
  assert.equal(shouldStopLocally("true", false), false);
});

function assertBrowserPlan(suites) {
  const plan = planBrowserSuites(suites);
  assert.equal(plan.length, new Set(suites.map(suite => suite.kind)).size);
  for (const suite of suites) {
    const command = plan.find((item) => item.kind === suite.kind);
    assert.ok(command, suite.kind);
    for (const file of suite.files) assert.ok(command.args.includes(file), `${suite.kind}: ${file}`);
  }
  return plan;
}

test("every declared browser suite has an executable runner and passes its exact files", () => {
  assertBrowserPlan([...Object.values(catalog.domains).flatMap(domain => domain.browser), ...catalog.sharedBrowser]);
});

test("browser planning remains valid when the retired block timer is absent from the catalogue", () => {
  const suites = [...Object.values(catalog.domains).flatMap(domain => domain.browser), ...catalog.sharedBrowser]
    .filter(suite => suite.kind !== "block-timer");
  assert.ok(suites.length > 0);
  const plan = assertBrowserPlan(suites);
  assert.equal(plan.some(command => command.kind === "block-timer"), false);
  assert.equal(plan.some(command => command.args.includes("tests/e2e/training-block-timer.spec.ts")), false);
});

test("synthetic timer suites retain distinct runners and exact file arguments independently of the catalogue", () => {
  const diaryFile = "tests/fixtures/diary.spec.ts", blockFile = "tests/fixtures/block-timer.spec.ts", fastFile = "tests/fixtures/fast.spec.ts";
  const plan = assertBrowserPlan([
    { kind: "training-diary", files: [diaryFile] },
    { kind: "block-timer", files: [blockFile] },
    { kind: "training-fast", files: [fastFile] },
  ]);
  const diary = plan.find(command => command.kind === "training-diary");
  const blocks = plan.find(command => command.kind === "block-timer");
  const fast = plan.find(command => command.kind === "training-fast");
  assert.equal(diary.command, "npm");
  assert.equal(blocks.command, "npm");
  assert.ok(diary.args.includes("test:training:diary:e2e"));
  assert.ok(blocks.args.includes("test:training:diary:e2e"));
  assert.ok(blocks.args.includes(blockFile));
  assert.equal(diary.args.includes(blockFile), false);
  assert.equal(blocks.args.includes(diaryFile), false);
  assert.equal(fast.command, process.execPath);
  assert.ok(fast.args.includes("playwright.training-fast.config.ts"));
});

test("unknown browser suite kinds fail instead of silently omitting tests", () => {
  assert.throws(() => planBrowserSuites([{ kind: "new-suite", files: ["tests/new.spec.ts"] }]), /Suite de navegador sin runner: new-suite/);
});
