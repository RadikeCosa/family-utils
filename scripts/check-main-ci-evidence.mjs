import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

export function assessMainEvidence({ sha, workflow, runs, jobs }) {
  const reject = reason => ({ version: 1, baseSha: sha, verified: false, reason });
  if (!/^[a-f0-9]{40}$/.test(sha ?? "") || /^0+$/.test(sha)) return reject("SHA anterior ausente o inválido");
  if (workflow?.path !== ".github/workflows/ci.yml" || workflow.state !== "active") return reject("Workflow CI no identificable");
  const applicable = (runs ?? []).filter(run => run.head_sha === sha && run.head_branch === "main" && run.event === "push" && run.workflow_id === workflow.id);
  applicable.sort((a, b) => b.id - a.id || b.run_attempt - a.run_attempt);
  const latest = applicable[0];
  if (!latest || latest.status !== "completed" || latest.conclusion !== "success") return reject("El push anterior no tiene CI aprobado en su ejecución más reciente");
  const checks = (jobs ?? []).filter(job => job.name === "check" && job.run_id === latest.id && job.run_attempt === latest.run_attempt);
  if (checks.length !== 1 || checks[0].status !== "completed" || checks[0].conclusion !== "success") return reject("check ausente, omitido o no aprobado");
  return { version: 1, baseSha: sha, verified: true, reason: "CI de main y check aprobados", runId: latest.id, runAttempt: latest.run_attempt, runUrl: latest.html_url };
}

export async function collectMainEvidence(sha, { repository = process.env.GITHUB_REPOSITORY, token = process.env.GITHUB_TOKEN, request = fetch } = {}) {
  const rejected = reason => ({ version: 1, baseSha: sha, verified: false, reason });
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? "") || !token || !/^[a-f0-9]{40}$/.test(sha ?? "") || /^0+$/.test(sha)) return rejected("No se puede consultar evidencia confiable del push anterior");
  async function get(suffix) {
    const response = await request(`https://api.github.com/repos/${repository}${suffix}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" }, signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error("Consulta de evidencia no disponible");
    return response.json();
  }
  try {
    const workflow = await get("/actions/workflows/ci.yml");
    const response = await get(`/actions/workflows/${workflow.id}/runs?head_sha=${sha}&branch=main&event=push&per_page=100`);
    if (!Number.isSafeInteger(response.total_count) || response.total_count > 100) return rejected("Inventario de ejecuciones incompleto");
    const runs = response.workflow_runs;
    if (!Array.isArray(runs) || runs.length !== response.total_count) return rejected("Inventario de ejecuciones inconsistente");
    const latest = [...runs].sort((a, b) => b.id - a.id || b.run_attempt - a.run_attempt)[0];
    if (!latest) return rejected("Sin ejecución del push anterior");
    const result = await get(`/actions/runs/${latest.id}/attempts/${latest.run_attempt}/jobs?per_page=100`);
    if (!Array.isArray(result.jobs) || result.total_count !== result.jobs.length || result.total_count > 100) return rejected("Inventario de jobs incompleto");
    return assessMainEvidence({ sha, workflow, runs, jobs: result.jobs });
  } catch { return rejected("No se pudo verificar el check anterior; corresponde suite completa"); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [sha, output] = process.argv.slice(2);
  if (!output) throw new Error("Uso: check-main-ci-evidence.mjs <before> <output.json>");
  const evidence = { ...await collectMainEvidence(sha), checkedAt: new Date().toISOString() };
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(evidence, null, 2) + "\n");
  console.log(evidence.reason);
}
