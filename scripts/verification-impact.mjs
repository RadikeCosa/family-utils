#!/usr/bin/env node
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import ts from "typescript";
import { isDeepStrictEqual } from "node:util";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalog = JSON.parse(await readFile(path.join(root, "scripts/verification-catalog.json"), "utf8"));
const git = (...args) => spawnSync("git", args, { cwd: root, encoding: "utf8" });
const slash = (value) => value.replaceAll(path.sep, "/");
const allGroups = Object.keys(catalog.domains);
const documentationAllowlist = new Set(catalog.documentationAllowlist);
const verificationToolPrefixes = [
  "scripts/verification-impact.", "scripts/run-verification-suites.",
  "scripts/preflight-publicacion.", "scripts/verification-results.",
  "scripts/verify-ci-evidence.",
  "scripts/reuse-main-verification.",
  "scripts/check-documentation.",
  "scripts/verification-policy.json",
  "scripts/training-fast-policy.json", "scripts/run-training-fast.mjs", "scripts/check-main-ci-evidence.mjs",
];
const fullPrefixes = [
  ".github/", "src/app/api/auth/", "src/app/api/families/", "middleware.", "proxy.", "next.config.", "playwright.",
  "drizzle/", "drizzle-deferred/", "src/db/", "package.json", "package-lock.json",
  "vercel.json", "drizzle.config.", "tsconfig.", "eslint.config.", ".nvmrc", ".npmrc",
  "docker-compose.yml", ".env.example", "AGENTS.md", "agent-skills.md", "sources/verification.md",
  "sources/deployment.md", "sources/verification-impact-window.md",
  ...verificationToolPrefixes,
];

function ownerFor(file) {
  const normalized = slash(file);
  for (const [name, domain] of Object.entries(catalog.domains)) {
    if (domain.paths.some((prefix) => normalized.startsWith(prefix))) return name;
  }
  return null;
}

export function undeclaredDependencies(edges, domains = catalog.domains) {
  const declared = new Set(Object.entries(domains).flatMap(([name, domain]) => domain.dependsOn.map((target) => `${name}->${target}`)));
  const actual = new Set(edges);
  return [
    ...[...actual].filter((edge) => !declared.has(edge)).map((edge) => `Dependencia entre dominios sin declarar: ${edge}`),
    ...[...declared].filter((edge) => !actual.has(edge)).map((edge) => `Dependencia declarada sin import detectado: ${edge}`),
  ].sort();
}

export function unclassifiedTestFiles(found, known) {
  const knownSet = known instanceof Set ? known : new Set(known);
  return found.filter((file) => !knownSet.has(file)).map((file) => `Prueba sin grupo en el catálogo: ${file}`).sort();
}

export function catalogChangeScope(previous, current = catalog) {
  const stable = (value) => {
    if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
    if (value && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
    return JSON.stringify(value);
  };
  const globalKeys = ["version", "documentationAllowlist", "sharedPrefixes", "sharedUiPrefixes", "sharedNodeTests", "sharedRouteTests", "sharedBrowser"];
  const reasons = [];
  for (const key of globalKeys) if (stable(previous?.[key]) !== stable(current?.[key])) reasons.push(`Regla global del catálogo modificada: ${key}`);
  const knownGroups = [...new Set([...Object.keys(previous?.domains ?? {}), ...Object.keys(current.domains ?? {})])].sort();
  if (reasons.length) return { mode: "full", groups: knownGroups, sharedUi: true, browser: true, reasons };
  const groups = Object.keys(current.domains).filter((name) => stable(previous?.domains?.[name]) !== stable(current.domains[name]));
  const removed = Object.keys(previous?.domains ?? {}).filter((name) => !current.domains[name]);
  if (removed.length) return { mode: "full", groups: knownGroups, sharedUi: true, browser: true, reasons: [`Dominios retirados del catálogo: ${removed.join(", ")}`] };
  if (!groups.length) return { mode: "full", groups: knownGroups, sharedUi: true, browser: true, reasons: ["El catálogo cambió sin una entrada de alcance asignable; se ejecuta todo."] };
  const selected = [...new Set([...expandConsumers(groups, previous.domains), ...expandConsumers(groups, current.domains)])].sort();
  return { mode: "impact", groups: selected, sharedUi: false, browser: selected.some((name) => current.domains[name].browser.length > 0), reasons: [`Entradas de catálogo modificadas: ${groups.join(", ")}.`] };
}

export function mergeCatalogChangeScope(selection, catalogScope, domains = catalog.domains) {
  if (!catalogScope) return selection;
  if (catalogScope.mode === "full") return catalogScope;
  if (selection.mode === "full") return selection;
  const groups = expandConsumers([...new Set([...selection.groups, ...catalogScope.groups])], domains);
  return {
    mode: groups.length || selection.mode === "impact" ? "impact" : selection.mode,
    groups,
    sharedUi: selection.sharedUi || catalogScope.sharedUi,
    browser: selection.browser || catalogScope.browser,
    reasons: [...selection.reasons, ...catalogScope.reasons],
  };
}

export function suiteFilesForSelection(selection, candidateCatalogs = [catalog], deletedFiles = []) {
  const selectedGroups = new Set(selection.groups);
  const deleted = new Set(deletedFiles);
  const suiteFiles = { node: new Set(), route: new Set(), browser: new Map() };
  for (const candidateCatalog of candidateCatalogs) {
    for (const [name, domain] of Object.entries(candidateCatalog.domains ?? {})) if (selection.mode === "full" || selectedGroups.has(name)) {
      for (const file of domain.nodeTests ?? []) suiteFiles.node.add(file);
      for (const file of domain.routeTests ?? []) suiteFiles.route.add(file);
      for (const suite of domain.browser ?? []) {
        const files = suiteFiles.browser.get(suite.kind) ?? new Set();
        for (const file of suite.files) files.add(file);
        suiteFiles.browser.set(suite.kind, files);
      }
    }
    if (selection.mode === "full") {
      for (const file of candidateCatalog.sharedNodeTests ?? []) suiteFiles.node.add(file);
      for (const file of candidateCatalog.sharedRouteTests ?? []) suiteFiles.route.add(file);
    }
    if (selection.mode === "full" || selection.sharedUi) for (const suite of candidateCatalog.sharedBrowser ?? []) {
      const files = suiteFiles.browser.get(suite.kind) ?? new Set();
      for (const file of suite.files) files.add(file);
      suiteFiles.browser.set(suite.kind, files);
    }
  }
  return { node: [...suiteFiles.node].filter(file => !deleted.has(file)).sort(), route: [...suiteFiles.route].filter(file => !deleted.has(file)).sort(), browser: [...suiteFiles.browser].map(([kind, files]) => ({ kind, files: [...files].filter(file => !deleted.has(file)).sort() })).filter(suite => suite.files.length).sort((a, b) => a.kind.localeCompare(b.kind)) };
}

async function walk(directory) {
  const result = [];
  let entries;
  try { entries = await readdir(path.join(root, directory), { withFileTypes: true }); }
  catch { return result; }
  for (const entry of entries) {
    const rel = path.posix.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await walk(rel));
    else if (entry.isFile()) result.push(rel);
  }
  return result;
}

export async function validateCatalog() {
  const errors = [];
  for (const [name, domain] of Object.entries(catalog.domains)) {
    for (const dependency of domain.dependsOn) if (!catalog.domains[dependency]) errors.push(`Dominio inexistente declarado por ${name}: ${dependency}`);
  }
  const groupsByTest = new Map();
  for (const [name, domain] of Object.entries(catalog.domains)) {
    for (const file of [...domain.nodeTests, ...domain.routeTests, ...domain.browser.flatMap((suite) => suite.files)]) {
      const groups = groupsByTest.get(file) ?? [];
      groups.push(name);
      groupsByTest.set(file, groups);
      try { await readFile(path.join(root, file)); }
      catch { errors.push(`El catálogo referencia una prueba inexistente: ${file}`); }
    }
  }
  for (const file of [...catalog.sharedNodeTests, ...catalog.sharedRouteTests, ...catalog.sharedBrowser.flatMap((suite) => suite.files)]) {
    const groups = groupsByTest.get(file) ?? [];
    groups.push("shared");
    groupsByTest.set(file, groups);
    try { await readFile(path.join(root, file)); }
    catch { errors.push(`El catálogo referencia una prueba inexistente: ${file}`); }
  }
  for (const [file, owners] of groupsByTest) {
    if (owners.length > 1) errors.push(`La prueba aparece en más de un grupo: ${file}`);
  }
  const found = (await Promise.all([walk("src/lib"), walk("tests")])).flat()
    .filter((file) => /(?:\.test\.(?:ts|mjs|js)|\.integration\.mjs|\.spec\.ts)$/.test(file))
    .sort();
  errors.push(...unclassifiedTestFiles(found, groupsByTest.keys()));
  for (const file of groupsByTest.keys()) if (!found.includes(file)) errors.push(`Prueba catalogada fuera del inventario: ${file}`);
  const edges = new Set();
  const dynamicImports = [];
  const unresolvedImports = [];
  const configPath = path.join(root, "tsconfig.json");
  const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
  if (configFile.error) errors.push("No se pudo leer tsconfig.json para revisar dependencias.");
  else {
    const config = ts.parseJsonConfigFileContent(configFile.config, ts.sys, root);
    const host = ts.createCompilerHost(config.options, true);
    const aliases = Object.keys(config.options.paths ?? {}).map((pattern) => pattern.split("*", 1)[0]).filter(Boolean);
    const files = await walk("src");
    for (const rel of files.filter((file) => /\.[cm]?[jt]sx?$/.test(file))) {
      const from = ownerFor(rel);
      if (!from) continue;
      const source = ts.createSourceFile(rel, await readFile(path.join(root, rel), "utf8"), ts.ScriptTarget.Latest, true, rel.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const visit = (node) => {
        let specifier;
        if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) specifier = node.moduleSpecifier.text;
        if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
          if (node.arguments.length === 1 && ts.isStringLiteralLike(node.arguments[0])) specifier = node.arguments[0].text;
          else dynamicImports.push(rel);
        }
        if (specifier) {
          const resolvedByTs = ts.resolveModuleName(specifier, path.join(root, rel), config.options, host).resolvedModule?.resolvedFileName;
          const localTarget = (specifier.startsWith(".") || aliases.some((prefix) => specifier.startsWith(prefix)))
            ? path.resolve(path.dirname(path.join(root, rel)), specifier)
            : null;
          const resolved = resolvedByTs ?? (localTarget && ts.sys.fileExists(localTarget) ? localTarget : null);
          if (resolved && resolved.startsWith(root)) {
            const to = ownerFor(path.relative(root, resolved));
            if (to && to !== from) edges.add(`${from}->${to}`);
          } else if (!resolved && (specifier.startsWith(".") || aliases.some((prefix) => specifier.startsWith(prefix)))) {
            unresolvedImports.push(`${rel} -> ${specifier}`);
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
  }
  errors.push(...undeclaredDependencies(edges, catalog.domains));
  return { errors: [...new Set(errors)].sort(), edges: [...edges].sort(), dynamicImports: [...new Set(dynamicImports)].sort(), unresolvedImports: [...new Set(unresolvedImports)].sort(), tests: found };
}

function gitOutput(...args) {
  const result = git(...args);
  if (result.status !== 0) throw new Error(result.stderr.trim() || `git ${args.join(" ")} falló`);
  return result.stdout.trim();
}
function gitOutputRaw(...args) {
  const result = git(...args);
  if (result.status !== 0) throw new Error(result.stderr.trim() || `git ${args.join(" ")} falló`);
  return result.stdout;
}

export function parseChangedPaths(output) {
  return parseChangedEntries(output).flatMap(entry => entry.oldPath ? [entry.oldPath, entry.path] : [entry.path]);
}

export function parseChangedEntries(output) {
  const fields = output.split("\0").filter(Boolean);
  const entries = [];
  for (let i = 0; i < fields.length;) {
    const status = fields[i++];
    if (!/^(?:[AMDTUXB]|[RC]\d{1,3})$/.test(status)) throw new Error("Estado de diff inválido");
    const oldPath = /^[RC]/.test(status) ? fields[i++] : undefined;
    const file = fields[i++];
    if (!file || (/^[RC]/.test(status) && !oldPath)) throw new Error("Diff incompleto");
    entries.push({ status, path: file, ...(oldPath ? { oldPath } : {}) });
  }
  return entries;
}

export function trainingCatalogAllowed(previous, current, policy, changes) {
  if (isDeepStrictEqual(previous, current)) return true;
  try {
    const expected = structuredClone(previous), domain = expected.domains.entrenamiento;
    const changed = (file, status) => changes.some(item => item.path === file && item.status === status);
    for (const file of policy.catalogDelta.nodeAdd) {
      if (!domain.nodeTests.includes(file) && changed(file, "A")) domain.nodeTests.push(file);
    }
    const add = policy.catalogDelta.browserAdd.filter(file => changed(file, "A"));
    let target = domain.browser.find(suite => suite.kind === "training-diary");
    if (!target) return false;
    for (const file of add) if (!target.files.includes(file)) target.files.push(file);
    for (const suite of domain.browser) suite.files = suite.files.filter(file => !(policy.catalogDelta.browserRemove.includes(file) && changed(file, "D")));
    domain.browser = domain.browser.filter(suite => suite.files.length);
    return isDeepStrictEqual(expected, current);
  } catch { return false; }
}

export function trainingFastScope(changes, { policy, previousCatalog, currentCatalog, event = "pull_request", evidence, base, ancestor = true, alert } = {}) {
  const reject = reason => ({ eligible: false, reason });
  if (alert) return reject(alert);
  if (!ancestor) return reject("Base de main no ancestral");
  if (event === "main" && (evidence?.version !== 1 || evidence.baseSha !== base || evidence.verified !== true)) return reject("El push anterior no tiene check aprobado verificable");
  if (!policy || policy.version !== 1 || !changes.length) return reject("Sin política confiable o sin cambios");
  for (const change of changes) {
    const operations = /^[RC]/.test(change.status)
      ? [{ path: change.oldPath, status: "D" }, { path: change.path, status: "A" }]
      : [change];
    for (const operation of operations) if (!policy.operations?.[operation.path]?.includes(operation.status)) return reject(`Operación fuera de la vía rápida: ${operation.status} ${operation.path}`);
  }
  if (!trainingCatalogAllowed(previousCatalog, currentCatalog, policy, changes)) return reject("El contenido del catálogo excede las transformaciones autorizadas");
  return { eligible: true, reason: "Interfaz de Entrenamiento autorizada por la política de la base" };
}

function expandConsumers(groups, domains = catalog.domains) {
  const expanded = new Set(groups);
  let changed = true;
  while (changed) {
    changed = false;
    for (const [name, domain] of Object.entries(domains)) {
      if (domain.dependsOn.some((dep) => expanded.has(dep)) && !expanded.has(name)) {
        expanded.add(name); changed = true;
      }
    }
  }
  return [...expanded].sort();
}

function isDocsOnly(files) {
  return files.length > 0 && files.every((file) => documentationAllowlist.has(file));
}

function select(files, { full = false, alert = null, knownGroups = allGroups } = {}) {
  const reasons = [];
  if (full) reasons.push("Se solicitó la suite completa o el evento requiere cobertura completa.");
  if (!files.length && !alert && !full) alert = "No se detectaron cambios; se ejecuta todo para evitar una aprobación vacía.";
  if (full || alert) {
    if (alert) reasons.push(alert);
    return { mode: "full", groups: [...knownGroups].sort(), sharedUi: true, browser: true, reasons };
  }
  if (isDocsOnly(files)) return { mode: "documentation", groups: [], sharedUi: false, browser: false, reasons: ["Todos los cambios están en rutas Markdown permitidas."] };
  const groups = new Set();
  let needsFull = false;
  for (const file of files) {
    if (file === "scripts/verification-catalog.json") continue;
    if (documentationAllowlist.has(file)) continue;
    if (fullPrefixes.some((prefix) => file === prefix || file.startsWith(prefix))
      || catalog.sharedPrefixes.some((prefix) => file === prefix || file.startsWith(prefix))) {
      needsFull = true; reasons.push(`Ruta compartida o de configuración: ${file}`); continue;
    }
    let found = false;
    for (const [name, domain] of Object.entries(catalog.domains)) {
      if (domain.paths.some((prefix) => file.startsWith(prefix))) { groups.add(name); found = true; }
      if ([...domain.nodeTests, ...domain.routeTests, ...domain.browser.flatMap((suite) => suite.files)].includes(file)) { groups.add(name); found = true; }
    }
    if ([...catalog.sharedNodeTests, ...catalog.sharedRouteTests, ...catalog.sharedBrowser.flatMap((suite) => suite.files)].includes(file)) {
      needsFull = true; found = true; reasons.push(`Prueba o utilidad compartida: ${file}`);
    }
    if (!found) { needsFull = true; reasons.push(`Ruta sin clasificar: ${file}`); }
  }
  const selected = expandConsumers([...groups]);
  if (needsFull) return { mode: "full", groups: [...allGroups].sort(), sharedUi: true, browser: true, reasons };
  const sharedUi = files.some((file) => catalog.sharedUiPrefixes.some((prefix) => file.startsWith(prefix)) && /\.(?:tsx?|css)$/.test(file));
  const browser = selected.some((name) => catalog.domains[name].browser.length > 0) || (sharedUi && catalog.sharedBrowser.length > 0);
  if (sharedUi) reasons.push("Cambios de interfaz: se agregan accesibilidad e interfaz unificada.");
  if (!reasons.length) reasons.push(`Pruebas seleccionadas por impacto: ${selected.join(", ") || "ninguna"}.`);
  return { mode: "impact", groups: selected, sharedUi, browser, reasons };
}

async function main() {
  const args = process.argv.slice(2);
  const getArg = (name) => { const i = args.indexOf(name); return i < 0 ? null : args[i + 1] ?? null; };
  const asBool = args.includes("--full");
  if (args.includes("--check")) {
    const result = await validateCatalog();
    console.log(JSON.stringify(result, null, 2));
    if (result.errors.length) process.exitCode = 1;
    return;
  }
  let files = [];
  let changes = [];
  let ancestor = true;
  const event = getArg("--event") ?? "pull_request";
  let alert = null;
  const base = getArg("--base");
  const head = getArg("--head");
  let policyRef = getArg("--policy-ref");
  let comparisonBase = base;
  if (asBool) { /* explicit full */ }
  else if (args.includes("--local")) {
    try {
      const mainRef = getArg("--main-ref") ?? "origin/main";
      const mergeBase = gitOutput("merge-base", "HEAD", mainRef);
      comparisonBase = mergeBase;
      changes = parseChangedEntries(gitOutputRaw("diff", "--name-status", "-z", "--find-renames", mergeBase, "--"));
      changes.push(...gitOutputRaw("ls-files", "--others", "--exclude-standard", "-z").split("\0").filter(Boolean).map(path => ({ status: "A", path })));
      files = changes.flatMap(item => item.oldPath ? [item.oldPath, item.path] : [item.path]);
    } catch (error) { alert = `No se pudo determinar el alcance local (${error.message}); se ejecuta todo.`; }
  } else if (base && head) {
    try {
      const mergeBase = gitOutput("merge-base", base, head);
      comparisonBase = event === "main" ? base : mergeBase;
      ancestor = event !== "main" || mergeBase === base;
      if (!ancestor) alert = "La base del push no es ancestral; se ejecuta todo.";
      changes = parseChangedEntries(gitOutputRaw("diff", "--name-status", "-z", "--find-renames", comparisonBase, head, "--"));
      files = changes.flatMap(item => item.oldPath ? [item.oldPath, item.path] : [item.path]);
    } catch (error) { alert = `No se pudo calcular el ancestro común (${error.message}); se ejecuta todo.`; }
  } else {
    alert = "Falta base Git explícita; se ejecuta todo.";
  }
  policyRef ??= comparisonBase ?? "origin/main";
  let catalogScope = null;
  if (files.includes("scripts/verification-catalog.json") && comparisonBase) {
    const oldCatalog = git("show", `${comparisonBase}:scripts/verification-catalog.json`);
    if (oldCatalog.status !== 0) alert = "No se pudo leer el catálogo base para comparar el alcance; se ejecuta todo.";
    else {
      try { catalogScope = catalogChangeScope(JSON.parse(oldCatalog.stdout), catalog); }
      catch { alert = "No se pudo comparar el catálogo base con el candidato; se ejecuta todo."; }
    }
  }
  let trustedCatalog = catalog;
  const trustedCatalogResult = git("show", `${policyRef}:scripts/verification-catalog.json`);
  if (trustedCatalogResult.status === 0) {
    try { trustedCatalog = JSON.parse(trustedCatalogResult.stdout); }
    catch { alert = `Catálogo confiable inválido en ${policyRef}; se ejecuta todo.`; }
  } else if (git("rev-parse", "--verify", policyRef).status === 0) alert = `No se pudo leer el catálogo confiable ${policyRef}; se ejecuta todo.`;
  const knownGroups = [...new Set([...Object.keys(trustedCatalog.domains ?? {}), ...allGroups])].sort();
  const validation = await validateCatalog();
  if (validation.errors.length) alert = `El catálogo requiere corrección: ${validation.errors.join("; ")}`;
  if (validation.dynamicImports.length && !asBool) alert = `Imports dinámicos no literales en ${validation.dynamicImports.join(", ")}; se ejecuta todo.`;
  if (validation.unresolvedImports.length && !asBool) alert = `Imports internos irresolubles en ${validation.unresolvedImports.join(", ")}; se ejecuta todo.`;
  if (git("cat-file", "-e", `${policyRef}:scripts/verification-policy.json`).status === 0) {
    const policyResult = git("show", `${policyRef}:scripts/verification-policy.json`);
    try {
      const policy = JSON.parse(policyResult.stdout);
      if (policy.version !== 1 || typeof policy.forceFull !== "boolean") alert = `Política de verificación inválida en ${policyRef}; se ejecuta todo.`;
      else if (policy.forceFull === true) {
        if (typeof policy.reason !== "string" || !policy.reason.trim() || typeof policy.incident !== "string" || !policy.incident.trim()) alert = `Política forceFull incompleta en ${policyRef}; se ejecuta todo.`;
        else alert = `Selección completa forzada por la política confiable ${policyRef}: ${policy.reason} (${policy.incident})`;
      }
    } catch { alert = `Política de verificación ilegible en ${policyRef}; se ejecuta todo.`; }
  } else if (git("rev-parse", "--verify", policyRef).status !== 0) alert = `No se pudo leer la política confiable ${policyRef}; se ejecuta todo.`;
  let selection = select([...new Set(files)].sort(), { full: asBool, alert, knownGroups });
  if (catalogScope && !alert) selection = mergeCatalogChangeScope(selection, catalogScope);
  let fastPolicy = null;
  let evidence = null;
  try { fastPolicy = JSON.parse(gitOutput("show", `${policyRef}:scripts/training-fast-policy.json`)); } catch { /* A missing trusted policy cannot enable the fast path. */ }
  try { if (getArg("--main-evidence")) evidence = JSON.parse(await readFile(getArg("--main-evidence"), "utf8")); } catch { /* Missing evidence requires full verification. */ }
  const fast = trainingFastScope(changes, { policy: fastPolicy, previousCatalog: trustedCatalog, currentCatalog: catalog, event, evidence, base, ancestor, alert: asBool ? "Se solicitó completa" : alert });
  if (fast.eligible) selection = { mode: "training-fast", groups: ["entrenamiento"], sharedUi: false, browser: true, reasons: [fast.reason], fastPolicyRef: policyRef, fastPolicy };
  else if (event === "main" || changes.some(item => item.path.startsWith("src/app/entrenamiento/") || item.path.startsWith("src/lib/training/") || item.path.startsWith("tests/e2e/training-"))) {
    selection = select(files, { full: true, alert: fast.reason, knownGroups });
  }
  const selectedCatalogs = [trustedCatalog, catalog];
  const deletedResult = comparisonBase ? git("diff", "--name-only", "--diff-filter=D", "-z", comparisonBase, ...(head ? [head] : [])) : null;
  const deletedFiles = deletedResult?.status === 0 ? deletedResult.stdout.split("\0").filter(Boolean) : [];
  selection.suiteFiles = selection.mode === "training-fast" ? { node: [...fastPolicy.mechanismTests, ...fastPolicy.candidateTests], route: [], browser: [{ kind: "training-diary", files: fastPolicy.candidateBrowser }] } : suiteFilesForSelection(selection, selectedCatalogs, deletedFiles);
  const result = { version: catalog.version, trustedCatalogVersion: trustedCatalog.version, base: comparisonBase ?? (asBool ? "not-calculated-full-run" : "merge-base(origin/main, HEAD)"), requestedBase: base ?? null, changes, mainEvidence: evidence, head: head ?? "working-tree", files: [...new Set(files)].sort(), ...selection, catalogErrors: validation.errors, importEdges: validation.edges, unresolvedImports: validation.unresolvedImports };
  console.log(JSON.stringify(result, null, 2));
  const output = getArg("--output");
  if (output) {
    const fs = await import("node:fs/promises");
    await fs.mkdir(path.dirname(path.resolve(root, output)), { recursive: true });
    await fs.writeFile(path.resolve(root, output), JSON.stringify(result, null, 2) + "\n");
  }
  const githubOutput = process.env.GITHUB_OUTPUT;
  if (githubOutput) {
    const { appendFile } = await import("node:fs/promises");
    await appendFile(githubOutput, `mode=${result.mode}\ngroups=${result.groups.join(",")}\nshared_ui=${result.sharedUi}\nbrowser=${result.browser}\ndocumentation=${result.files.some((file) => /\.md$/i.test(file))}\nbase=${result.base}\n`);
  }
  if (validation.errors.length) process.exitCode = 1;
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) await main();
export { catalog, select, ownerFor, expandConsumers };
