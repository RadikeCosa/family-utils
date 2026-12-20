import { mkdir, readFile, writeFile, appendFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { performance } from "node:perf_hooks";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseTap, parsePlaywright } from "./verification-results.mjs";
import { diaryDatabase } from "../tests/training-diary-fixture.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export function fastResultsPassed(stages, expected) {
  return stages.length === expected && stages.every(stage => stage.status === "passed");
}

export function fastDurationPassed(durationMs, baseline) {
  return Number.isFinite(durationMs) && durationMs >= 0 && (baseline ? durationMs <= 80000 : durationMs < 120000);
}

export async function runStage(command, args, { env = process.env, remainingMs, format, name } = {}) {
  const start = performance.now();
  if (!(remainingMs > 0)) return { name, status: "timeout", durationMs: 0 };
  return new Promise(resolve => {
    let stdout = "", stderr = "", timedOut = false, settled = false;
    const child = spawn(command, args, { cwd: root, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
    const timer = setTimeout(() => {
      timedOut = true;
      try { process.kill(-child.pid, "SIGKILL"); } catch { /* Already exited. */ }
    }, remainingMs);
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    const finish = (code, error) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      let counts, valid = !error && code === 0 && !timedOut;
      try {
        if (format === "tap") counts = parseTap(stdout);
        if (format === "playwright") counts = parsePlaywright(JSON.parse(stdout));
        if (counts) valid &&= counts[0] > 0 && counts[0] === counts[1] && counts[2] === 0 && counts[3] === 0;
      } catch { valid = false; }
      resolve({ name, status: timedOut ? "timeout" : valid ? "passed" : "failed", durationMs: Math.round(performance.now() - start), ...(counts ? { counts } : {}), stdout, stderr: error?.message ?? stderr });
    };
    child.once("error", error => finish(null, error));
    child.once("close", code => finish(code));
  });
}

export async function runTrainingFast({ selection, baseline = false, output = "verification-results/training-fast/report.json" } = {}) {
  const policy = baseline ? JSON.parse(await readFile(path.join(root, "scripts/training-fast-policy.json"), "utf8")) : selection?.fastPolicy;
  if (!policy || policy.version !== 1 || (!baseline && selection?.mode !== "training-fast")) throw new Error("Selección rápida explícita y política confiable requeridas");
  // Provisioning/migrations are measured separately; member/data setup stays inside Playwright and the timed package.
  const provisionStart = performance.now();
  const database = await diaryDatabase();
  const preparationMs = Math.round(performance.now() - provisionStart);
  const started = performance.now(), limitMs = baseline ? policy.limits.baselineMs : policy.limits.candidateMs;
  if (limitMs !== (baseline ? 80000 : 120000)) throw new Error("Presupuesto de verificación inválido");
  const report = { version: 1, baseline, head: selection?.head ?? null, startedAt: new Date().toISOString(), preparationMs, limitMs, stages: [], ok: false };
  const env = { ...process.env, FAMILY_UTILS_TRAINING_FAST_DATABASE_URL: database.url };
  const tests = [...policy.mechanismTests, ...(baseline ? [] : policy.candidateTests)];
  const lintFiles = baseline ? ["scripts/verification-impact.mjs", "scripts/run-training-fast.mjs", "scripts/check-main-ci-evidence.mjs", "tests/training-readonly-fixture.mjs", ...tests, ...policy.baselineBrowser, "playwright.training-fast.config.ts"] : selection.changes.filter(item => item.status !== "D" && /\.[cm]?[jt]sx?$/.test(item.path)).map(item => item.path);
  const stages = [
    ["Tipos", process.execPath, ["node_modules/typescript/bin/tsc", "--noEmit"]],
    ["Lint", process.execPath, ["node_modules/eslint/bin/eslint.js", ...lintFiles]],
    ["Pruebas específicas", process.execPath, ["--experimental-strip-types", "--test", "--test-concurrency=1", "--test-reporter=tap", ...tests], "tap"],
    ["Navegador, servidor y autenticación", process.execPath, ["node_modules/@playwright/test/cli.js", "test", "--config", "playwright.training-fast.config.ts", ...(baseline ? policy.baselineBrowser : policy.candidateBrowser)], "playwright"],
  ];
  try {
    for (const [name, command, args, format] of stages) {
      const result = await runStage(command, args, { name, env, format, remainingMs: Math.max(0, limitMs - (performance.now() - started)) });
      report.stages.push(result);
      console.log(`${result.status.toUpperCase()} ${name}: ${result.durationMs} ms`);
      if (result.status !== "passed") break;
    }
  } finally {
    const closeStart = performance.now();
    try { await database.close(); report.cleanupMs = Math.round(performance.now() - closeStart); }
    catch (error) { report.cleanupError = error.message; }
    report.durationMs = Math.round(performance.now() - started);
    report.ok = fastResultsPassed(report.stages, stages.length) && !report.cleanupError && fastDurationPassed(report.durationMs, baseline);
    await mkdir(path.dirname(output), { recursive: true });
    await writeFile(output, JSON.stringify(report, null, 2) + "\n", { mode: 0o600 });
    if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `\n## Paquete ${baseline ? "preparatorio" : "rápido"} de Entrenamiento\n\n- Resultado: ${report.ok ? "aprobado" : "bloqueado"}\n- Paquete: ${report.durationMs} / ${limitMs} ms\n- Preparación PostgreSQL (fuera del paquete): ${preparationMs} ms\n- Cierre incluido: ${report.cleanupMs ?? "fallido"} ms\n${report.stages.map(stage => `- ${stage.name}: ${stage.status}, ${stage.durationMs} ms`).join("\n")}\n`);
    console.log(`Paquete: ${report.durationMs}/${limitMs} ms. Preparación PostgreSQL: ${preparationMs} ms. Reporte: ${output}`);
  }
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2), file = args.includes("--selection") ? args[args.indexOf("--selection") + 1] : null;
    const selection = file ? JSON.parse(await readFile(file, "utf8")) : undefined;
    const result = await runTrainingFast({ selection, baseline: args.includes("--baseline") });
    if (!result.ok) process.exitCode = 1;
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
