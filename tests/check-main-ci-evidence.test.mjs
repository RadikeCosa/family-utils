import test from "node:test";
import assert from "node:assert/strict";
import { assessMainEvidence, collectMainEvidence } from "../scripts/check-main-ci-evidence.mjs";

const sha = "a".repeat(40);
const workflow = { id: 5, path: ".github/workflows/ci.yml", state: "active" };
const run = { id: 10, workflow_id: 5, run_attempt: 1, head_sha: sha, head_branch: "main", event: "push", status: "completed", conclusion: "success" };
const job = { run_id: 10, run_attempt: 1, name: "check", status: "completed", conclusion: "success" };
test("only the latest main push and its exact check attempt can approve the base", () => {
  assert.equal(assessMainEvidence({ sha, workflow, runs: [run], jobs: [job] }).verified, true);
  for (const state of ["failure", "cancelled", "skipped", "timed_out", null]) {
    assert.equal(assessMainEvidence({ sha, workflow, runs: [run, { ...run, id: 11, conclusion: state }], jobs: [job] }).verified, false);
    assert.equal(assessMainEvidence({ sha, workflow, runs: [run], jobs: [{ ...job, conclusion: state }] }).verified, false);
  }
  assert.equal(assessMainEvidence({ sha, workflow, runs: [{ ...run, status: "in_progress" }], jobs: [job] }).verified, false);
  assert.equal(assessMainEvidence({ sha, workflow, runs: [{ ...run, run_attempt: 2 }], jobs: [job] }).verified, false);
});
test("missing, mismatched, duplicate and untrusted evidence cannot approve", () => {
  for (const overrides of [
    { sha: "0".repeat(40) }, { workflow: { ...workflow, path: "another.yml" } }, { runs: [] }, { jobs: [] },
    { jobs: [job, job] }, { runs: [{ ...run, head_sha: "b".repeat(40) }] }, { runs: [{ ...run, event: "pull_request" }] },
    { runs: [{ ...run, head_branch: "feature" }] }, { runs: [{ ...run, workflow_id: 6 }] },
  ]) assert.equal(assessMainEvidence({ sha, workflow, runs: [run], jobs: [job], ...overrides }).verified, false);
});
test("API failure, unavailable credentials and incomplete inventories fall back to full", async () => {
  assert.equal((await collectMainEvidence(sha, { token: "", repository: "example/repo" })).verified, false);
  assert.equal((await collectMainEvidence(sha, { token: "fake", repository: "example/repo", request: async () => { throw new Error("network"); } })).verified, false);
  const responses = [workflow, { total_count: 101, workflow_runs: [run] }];
  assert.equal((await collectMainEvidence(sha, { token: "fake", repository: "example/repo", request: async () => ({ ok: true, json: async () => responses.shift() }) })).verified, false);
});
