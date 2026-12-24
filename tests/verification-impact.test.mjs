import test from "node:test";
import assert from "node:assert/strict";
import { catalog, catalogChangeScope, mergeCatalogChangeScope, suiteFilesForSelection, parseChangedPaths, select, undeclaredDependencies, unclassifiedTestFiles, validateCatalog } from "../scripts/verification-impact.mjs";

test("catalogue classifies every test and declares every static cross-domain import", async () => {
  const result = await validateCatalog();
  assert.deepEqual(result.errors, []);
  assert.ok(result.tests.length > 50);
});

test("documentation-only allowlist applies only when every changed file is allowed Markdown", () => {
  assert.equal(select(["README.md"]).mode, "documentation");
  assert.equal(select(["README.md", "src/lib/tasks/rules.ts"]).mode, "impact");
  for (const file of ["AGENTS.md", "agent-skills.md", "sources/verification.md", "sources/deployment.md", "src/app/api/families/route.ts"])
    assert.equal(select([file]).mode, "full", file);
  assert.equal(select(["sources/deployment.md", ".github/workflows/ci.yml"]).mode, "full");
});

test("task changes select dependent consumers transitively", () => {
  const result = select(["src/lib/tasks/rules.ts"]);
  assert.equal(result.mode, "impact");
  assert.deepEqual(result.groups, ["acceso", "deportes", "plataforma", "tasks"].sort());
});

test("shared changes and unknown paths select every domain", () => {
  assert.equal(select(["src/db/schema.ts"]).mode, "full");
  assert.deepEqual(select(["new-unmapped-area/file.ts"]).groups, ["acceso", "cinemateca", "clima", "cocina", "comidas", "deportes", "entrenamiento", "galeria", "lectura", "plataforma", "tasks"]);
});

test("interface changes add shared accessibility and unified UI suites", () => {
  const result = select(["src/app/tareas/page.tsx"]);
  assert.equal(result.sharedUi, true);
  assert.equal(result.browser, true);
  assert.ok(result.groups.includes("tasks"));
});

test("catalog verification errors force complete scope with a visible reason", () => {
  const result = select(["src/lib/tasks/rules.ts"], { alert: "catalog error" });
  assert.equal(result.mode, "full");
  assert.ok(result.reasons.some((reason) => reason.includes("catalog error")));
});

test("new imports and test files without catalogue entries fail verification", () => {
  assert.deepEqual(undeclaredDependencies(["tasks->comidas"], { tasks: { dependsOn: [] }, comidas: { dependsOn: [] } }), ["Dependencia entre dominios sin declarar: tasks->comidas"]);
  assert.deepEqual(unclassifiedTestFiles(["tests/e2e/new-domain.spec.ts"], new Set(["tests/e2e/tasks.spec.ts"])), ["Prueba sin grupo en el catálogo: tests/e2e/new-domain.spec.ts"]);
});

test("changed-file parsing preserves both sides of renames and deletions", () => {
  assert.deepEqual(parseChangedPaths("M\0README.md\0D\0src/lib/tasks/old.ts\0R100\0src/lib/access/shared.ts\0src/lib/tasks/new.ts\0A\0src/lib/sports/new.ts\0"), [
    "README.md", "src/lib/tasks/old.ts", "src/lib/access/shared.ts", "src/lib/tasks/new.ts", "src/lib/sports/new.ts",
  ]);
});

// Changes to a domain's catalogue must cover consumers from both dependency maps.
test("catalogue changes retain old consumers and include newly declared suites", () => {
  const previous = structuredClone(catalog), current = structuredClone(catalog);
  previous.domains.cocina.dependsOn = ["tasks"];
  current.domains.tasks.nodeTests.push("tests/new-task-rule.test.mjs");
  const scope = catalogChangeScope(previous, current);
  assert.ok(scope.groups.includes("cocina"));
  const suites = suiteFilesForSelection(scope, [previous, current]);
  assert.ok(suites.node.includes("tests/new-task-rule.test.mjs"));
  assert.ok(suites.node.includes(previous.domains.tasks.nodeTests[0]));
});

test("global catalogue changes and removed domains force full coverage", () => {
  const current = structuredClone(catalog);
  current.sharedNodeTests.push("tests/new-shared-rule.test.mjs");
  assert.equal(catalogChangeScope(catalog, current).mode, "full");
  const removed = structuredClone(catalog);
  delete removed.domains.galeria;
  const scope = catalogChangeScope(catalog, removed);
  assert.equal(scope.mode, "full");
  assert.ok(scope.groups.includes("galeria"));
});

test("catalogue scope combines with code scope without reducing visual audits", () => {
  const current = structuredClone(catalog);
  current.domains.cocina.nodeTests.push("tests/new-kitchen-rule.test.mjs");
  const screen = select(["src/app/tareas/page.tsx", "README.md"]);
  const merged = mergeCatalogChangeScope(screen, catalogChangeScope(catalog, current));
  assert.ok(merged.groups.includes("tasks"));
  assert.ok(merged.groups.includes("cocina"));
  assert.equal(merged.sharedUi, true);
  const suites = suiteFilesForSelection(merged, [catalog, current]);
  assert.ok(suites.browser.some((suite) => suite.kind === "unified"));
  assert.ok(suites.browser.some((suite) => suite.kind === "a11y"));
  assert.equal(mergeCatalogChangeScope(select(["src/db/schema.ts"]), catalogChangeScope(catalog, current)).mode, "full");
});

 test("removed suites in the trusted catalogue are excluded only for explicitly deleted files", () => {
 const previous = {domains: {old: {nodeTests: ["old.test.ts", "kept.test.ts"], routeTests: ["old-route.mjs"], browser: [{kind:"default",files:["old.spec.ts"]}]} }};
 const suites = suiteFilesForSelection({mode:"full"}, [previous], ["old.test.ts", "old-route.mjs", "old.spec.ts"]);
 assert.deepEqual(suites, {node:["kept.test.ts"],route:[],browser:[]});
 });
