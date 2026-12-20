import test from "node:test";
import assert from "node:assert/strict";
import { LatestRead } from "./month-reader.ts";

test("each week exposes loading, error and retry without inventing empty counts", async () => {
  const week = new LatestRead<number>();
  const pending = week.load("week", async () => { throw new Error("Semana no disponible"); });
  assert.equal(week.getSnapshot().status, "loading"); assert.equal(week.getSnapshot().value, null);
  await pending;
  assert.equal(week.getSnapshot().status, "error"); assert.equal(week.getSnapshot().value, null);
  await week.load("week", async () => 25);
  assert.equal(week.getSnapshot().status, "ready"); assert.equal(week.getSnapshot().value, 25);
});
test("out-of-order responses, ignored cancellation and old failures cannot replace a new day", async () => {
  const reader = new LatestRead<string>();
  let resolve!: (value: string) => void, signal!: AbortSignal;
  const old = reader.load("old", s => { signal = s; return new Promise(done => { resolve = done; }); });
  await reader.load("new", async () => "Latest day");
  assert.equal(signal.aborted, true);
  resolve("Old day"); await old;
  assert.equal(reader.getSnapshot().value, "Latest day");
  let reject!: (error: Error) => void;
  const obsolete = reader.load("obsolete", () => new Promise((_, fail) => { reject = fail; }));
  await reader.load("new", async () => "Current"); reject(new Error("old failure")); await obsolete;
  assert.equal(reader.getSnapshot().value, "Current"); assert.equal(reader.getSnapshot().status, "ready");
});
test("pagination retains rows on error, exposes LIST_CHANGED and reloads from first page", async () => {
  const reader = new LatestRead<number[]>();
  await reader.load("day", async () => [1, 2]);
  await reader.load("day", async () => [3], (previous, next) => [...previous, ...next]);
  assert.deepEqual(reader.getSnapshot().value, [1, 2, 3]);
  await reader.load("day", async () => { throw Object.assign(new Error("Changed"), { code: "LIST_CHANGED" }); });
  assert.equal(reader.getSnapshot().code, "LIST_CHANGED"); assert.deepEqual(reader.getSnapshot().value, [1, 2, 3]);
  await reader.load("day", async () => [10]); assert.deepEqual(reader.getSnapshot().value, [10]);
});
test("cancellation prevents unmounted readers from publishing and subscriptions clean up", async () => {
  const reader = new LatestRead<number>(); let changed = 0, resolve!: (value: number) => void;
  const unsubscribe = reader.subscribe(() => changed++);
  const request = reader.load("week", () => new Promise(done => { resolve = done; }));
  reader.cancel(); unsubscribe(); resolve(5); await request;
  assert.equal(changed, 1); assert.equal(reader.getSnapshot().value, null);
});
