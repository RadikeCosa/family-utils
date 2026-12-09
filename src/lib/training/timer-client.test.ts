import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { TimerClient } from "./timer-client.ts";
import { INITIAL_BLOCK_CONFIG } from "./block-timer.ts";
import { draftFromEditor, type TimerState } from "./timer-config.ts";
const base = () => structuredClone(INITIAL_BLOCK_CONFIG);
const scope = "test-profile";
const initial = (): TimerState => ({ scope, writable: true, preferences: { mode: "hiit", sound: true }, draft: null, recent: [], saved: [] });
const result = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const settle = () => new Promise<void>(resolve => setImmediate(resolve));
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
function mockWindow(confirm: () => boolean) { Object.defineProperty(globalThis, "window", { configurable: true, value: { confirm } }); }

test("edits during a pending save are serialized and the latest local config survives", async () => {
  const remote = initial(), first = deferred<Response>(), calls: Record<string, unknown>[] = [];
  const client = new TimerClient(scope, true, (async (_url, options) => {
    if (!options?.body) return result(remote);
    const body = JSON.parse(String(options.body)); calls.push(body);
    if (calls.length === 1) return first.promise;
    return result({ ...remote, draft: { config: body.config, sourceSaved: null, version: 2 } });
  }) as typeof fetch);
  try {
    await client.start(); client.setConfig({ ...base(), rounds: 2 }); const saving = client.flush();
    client.setConfig({ ...base(), rounds: 3 }); await client.flush(); assert.equal(calls.length, 1);
    first.resolve(result({ ...remote, draft: { config: calls[0].config, sourceSaved: null, version: 1 } }));
    await saving; await settle(); assert.equal(calls.length, 2); assert.equal(calls[1].version, 1); assert.equal(client.getSnapshot().config.rounds, 3);
  } finally { client.dispose(); }
});
test("conflict cancels pending debounce, retains newest edits, and requires explicit replacement", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const remote = initial(), first = deferred<Response>(), calls: Record<string, unknown>[] = [];
  const client = new TimerClient(scope, true, (async (_url, options) => {
    if (!options?.body) return result(remote);
    const body = JSON.parse(String(options.body)); calls.push(body);
    if (calls.length === 1) return first.promise;
    return result({ ...remote, draft: { config: body.config, sourceSaved: body.sourceSaved, version: 3 } });
  }) as typeof fetch);
  try {
    await client.start(); client.setConfig({ ...base(), rounds: 2 }); const saving = client.flush(); client.setConfig({ ...base(), rounds: 3 });
    remote.draft = { config: draftFromEditor(base()), sourceSaved: null, version: 2 };
    first.resolve(result({ code: "VERSION_CONFLICT", error: "Conflicto" }, 409)); await saving;
    t.mock.timers.tick(2000); await settle(); assert.equal(calls.length, 1); assert.equal(client.getSnapshot().config.rounds, 3); assert.equal(client.getSnapshot().conflict?.kind, "draft");
    await client.resolveConflict(true); assert.equal(calls[1].version, 2); assert.equal(client.getSnapshot().conflict, null);
  } finally { client.dispose(); }
});
test("late response after disposal or a different server scope cannot populate the new profile", async () => {
  const pending = deferred<Response>(); const client = new TimerClient(scope, true, (async () => pending.promise) as typeof fetch);
  const started = client.start(); client.dispose(); pending.resolve(result({ ...initial(), draft: { config: draftFromEditor({ ...base(), rounds: 2 }), sourceSaved: null, version: 1 } })); await started;
  assert.equal(client.getSnapshot().ready, false); assert.equal(client.getSnapshot().config.rounds, 1);
  const wrong = new TimerClient(scope, true, (async () => result({ ...initial(), scope: "another-profile" })) as typeof fetch);
  await wrong.start(); assert.equal(wrong.getSnapshot().ready, false); wrong.dispose();
});
test("own rename advances origin version; updating it does not generate a self-conflict", async () => {
  const id = randomUUID(), remote = initial(); remote.saved = [{ id, name: "Circuito", config: base(), version: 1, updatedAt: new Date().toISOString() }];
  remote.draft = { config: draftFromEditor(base()), sourceSaved: { id, version: 1 }, version: 1 };
  const client = new TimerClient(scope, true, (async (_url, options) => {
    if (!options?.body) return result(remote);
    const body = JSON.parse(String(options.body));
    if (body.action === "draft") { remote.draft = { config: body.config, sourceSaved: body.sourceSaved, version: remote.draft!.version + 1 }; return result(remote); }
    assert.equal(body.version, remote.saved[0].version);
    remote.saved[0] = { ...remote.saved[0], version: remote.saved[0].version + 1, ...(body.name ? { name: body.name } : {}) };
    return result({ ...remote, item: remote.saved[0] });
  }) as typeof fetch);
  try {
    await client.start(); await client.mutate({ action: "rename", id, version: 1, name: "Otro" });
    assert.equal(client.getSnapshot().sourceSaved?.version, 2);
    await client.flush(); assert.equal(remote.draft.sourceSaved?.version, 2);
    await client.mutate({ action: "update", id, version: client.getSnapshot().sourceSaved!.version, config: base() }); assert.equal(client.getSnapshot().sourceSaved?.version, 3);
  } finally { client.dispose(); }
});
test("read-only editor is ephemeral and reload resets its baseline; loading dirty content needs confirmation", async () => {
  const remote = { ...initial(), writable: false, draft: { config: draftFromEditor(base()), sourceSaved: null, version: 1 } }; let writes = 0, confirms = 0;
  mockWindow(() => { confirms++; return false; });
  const client = new TimerClient(scope, false, (async (_url, options) => { if (options?.body) writes++; return result(remote); }) as typeof fetch);
  try {
    await client.start(); client.setConfig({ ...base(), rounds: 2 }); await client.flush(); client.recordUse(base()); await settle(); assert.equal(writes, 0);
    assert.equal(client.load(base(), null), false); assert.equal(confirms, 1);
    client.dispose(); await client.start(); assert.equal(client.load(base(), null), true); assert.equal(confirms, 1);
  } finally { client.dispose(); }
});
test("use retries reuse the UUID and payload; leaving the screen stops retries", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] }); const calls: Record<string, unknown>[] = [];
  const client = new TimerClient(scope, true, (async (_url, options) => { if (!options?.body) return result(initial()); const body = JSON.parse(String(options.body)); calls.push(body); throw new TypeError("offline"); }) as typeof fetch);
  try {
    await client.start(); client.recordUse(base()); await settle(); t.mock.timers.tick(2000); await settle();
    assert.equal(calls.length, 2); assert.equal(calls[0].operationId, calls[1].operationId);
    client.clearUses(); t.mock.timers.tick(30000); await settle(); assert.equal(calls.length, 2);
  } finally { client.dispose(); }
});

test("remote deletion preserves editor and clears source; updating missing origin offers create", async () => {
  const remote = initial(), id = randomUUID(); remote.saved = [{ id, name: "Origen", config: base(), version: 1, updatedAt: new Date().toISOString() }];
  remote.draft = { config: draftFromEditor(base()), sourceSaved: { id, version: 1 }, version: 1 };
  const client = new TimerClient(scope, true, (async (_url, options) => {
    if (!options?.body) return result(remote);
    return result({ code: "SAVED_TIMER_NOT_FOUND", error: "Este guardado fue eliminado. Podés guardar como nuevo." }, 404);
  }) as typeof fetch);
  try {
    await client.start(); client.setConfig({ ...base(), rounds: 2 }); remote.saved = [];
    await client.mutate({ action: "update", id, version: 1, config: client.getSnapshot().config });
    assert.equal(client.getSnapshot().sourceSaved, null); assert.equal(client.getSnapshot().config.rounds, 2); assert.match(client.getSnapshot().error, /eliminado/);
    assert.equal(await client.mutate({ action: "delete", id, version: 1 }), true);
  } finally { client.dispose(); }
});

test("deletion conflict requires a new confirmation and the latest version, never silently deletes", async () => {
  const remote = initial(), id = randomUUID(); remote.saved = [{ id, name: "Actual", config: base(), version: 2, updatedAt: new Date().toISOString() }];
  const attempts: number[] = []; let allow = false; mockWindow(() => allow);
  const client = new TimerClient(scope, true, (async (_url, options) => {
    if (!options?.body) return result(remote);
    const body = JSON.parse(String(options.body)); attempts.push(body.version);
    if (body.version === 1) return result({ code: "VERSION_CONFLICT", error: "Cambió" }, 409);
    remote.saved = []; return result(remote);
  }) as typeof fetch);
  try {
    await client.start(); await client.mutate({ action: "delete", id, version: 1 });
    assert.equal(client.getSnapshot().conflict?.kind, "saved"); assert.deepEqual(attempts, [1]);
    assert.equal(await client.resolveConflict(true), false); assert.deepEqual(attempts, [1]);
    allow = true; assert.equal(await client.resolveConflict(true), true); assert.deepEqual(attempts, [1,2]);
  } finally { client.dispose(); }
});

test("saved update and rename conflicts retain action-specific local proposals", async () => {
  for (const action of ["update", "rename"]) {
    const remote = initial(), id = randomUUID(); remote.saved = [{ id, name: "Actual", config: base(), version: 2, updatedAt: new Date().toISOString() }];
    const attempts: Record<string, unknown>[] = [];
    const client = new TimerClient(scope, true, (async (_url, options) => {
      if (!options?.body) return result(remote);
      const body = JSON.parse(String(options.body)); attempts.push(body);
      if (body.version === 1) return result({ code: "VERSION_CONFLICT", error: "Cambió" }, 409);
      return result({ ...remote, item: { ...remote.saved[0], version: 3 } });
    }) as typeof fetch);
    try {
      await client.start(); const proposal = { action, id, version: 1, ...(action === "update" ? { config: { ...base(), rounds: 2 } } : { name: "Mi nombre" }) };
      await client.mutate(proposal); assert.equal(client.getSnapshot().conflict?.kind, "saved");
      await client.resolveConflict(true); assert.deepEqual(attempts[1], { ...proposal, version: 2 });
    } finally { client.dispose(); }
  }
});

test("browser transport is invoked without binding it to the controller", async () => {
  const transport = async function (this: unknown) { assert.equal(this, undefined); return result(initial()); };
  const client = new TimerClient(scope, true, transport as typeof fetch);
  try { await client.start(); assert.equal(client.getSnapshot().ready, true); } finally { client.dispose(); }
});

test("draft and saved conflicts remain independent when their responses overlap", async () => {
  const remote = initial(), id = randomUUID(), pendingDraft = deferred<Response>();
  remote.saved = [{ id, name: "Actual", config: base(), version: 2, updatedAt: new Date().toISOString() }];
  let draftAttempts = 0;
  const client = new TimerClient(scope, true, (async (_url, options) => {
    if (!options?.body) return result(remote);
    const body = JSON.parse(String(options.body));
    if (body.action === "draft") {
      if (++draftAttempts === 1) return pendingDraft.promise;
      return result({ ...remote, draft: { config: body.config, sourceSaved: body.sourceSaved, version: 3 } });
    }
    if (body.version === 1) return result({ code: "VERSION_CONFLICT", error: "Cambió" }, 409);
    return result({ ...remote, item: { ...remote.saved[0], version: 3 } });
  }) as typeof fetch);
  try {
    await client.start(); client.setConfig({ ...base(), rounds: 2 }); const saving = client.flush();
    await client.mutate({ action: "rename", id, version: 1, name: "Mi propuesta" }); assert.equal(client.getSnapshot().conflict?.kind, "saved");
    remote.draft = { config: draftFromEditor(base()), sourceSaved: null, version: 2 };
    pendingDraft.resolve(result({ code: "VERSION_CONFLICT", error: "Borrador remoto" }, 409)); await saving;
    assert.equal(client.getSnapshot().conflict?.kind, "draft");
    await client.resolveConflict(true); assert.equal(client.getSnapshot().conflict?.kind, "saved");
    await client.resolveConflict(true); assert.equal(client.getSnapshot().conflict, null);
    assert.equal(client.getSnapshot().config.rounds, 2);
  } finally { client.dispose(); }
});

test("restored draft wins over linked saved content, recent content and legacy mode preferences", async () => {
  for (const mode of ["hiit", "strength", "blocks"] as const) {
    const remote = initial(), id = randomUUID();
    remote.preferences.mode = mode;
    remote.saved = [{ id, name: "Guardado", config: base(), version: 8, updatedAt: new Date().toISOString() }];
    remote.recent = [{ id: randomUUID(), config: { ...base(), rounds: 2 }, schemaVersion: 1, fingerprint: "a".repeat(64), usedAt: new Date().toISOString() }];
    remote.draft = { config: { blocks: [{ name: "Pendiente", kind: "work", durationSeconds: null }], rounds: null, changeSeconds: null, omitFinalRest: true }, sourceSaved: { id, version: 7 }, version: 12 };
    const client = new TimerClient(scope, true, (async () => result(remote)) as typeof fetch);
    try {
      await client.start();
      assert.deepEqual(draftFromEditor(client.getSnapshot().config), remote.draft.config);
      assert.deepEqual(client.getSnapshot().sourceSaved, { id, version: 7 });
      client.setConfig({ ...base(), rounds: 3 });
      await client.refresh();
      assert.equal(client.getSnapshot().config.rounds, 3);
    } finally { client.dispose(); }
  }
});

test("autosaving and sound preserve dirty baseline; explicit load and save establish a new one", async () => {
  const remote = initial(), id = randomUUID();
  remote.draft = { config: draftFromEditor(base()), sourceSaved: null, version: 1 };
  let confirms = 0;
  mockWindow(() => { confirms++; return false; });
  const client = new TimerClient(scope, true, (async (_url, options) => {
    if (!options?.body) return result(remote);
    const body = JSON.parse(String(options.body));
    if (body.action === "draft") remote.draft = { config: body.config, sourceSaved: body.sourceSaved, version: remote.draft!.version + 1 };
    if (body.action === "create") return result({ ...remote, item: { id, config: body.config, name: body.name, version: 1 } });
    return result(remote);
  }) as typeof fetch);
  try {
    await client.start(); client.setConfig({ ...base(), rounds: 2 });
    await client.flush(); client.setSound(false); await settle();
    assert.equal(client.load(base(), null), false);
    assert.equal(confirms, 1);
    assert.equal(client.getSnapshot().config.rounds, 2);
    await client.mutate({ action: "create", name: "Mi secuencia", config: client.getSnapshot().config });
    assert.equal(client.load(base(), null), true);
    assert.equal(confirms, 1);
    assert.equal(client.load({ ...base(), rounds: 3 }, null), true);
    assert.equal(confirms, 1);
  } finally { client.dispose(); }
});

test("failed recovery never enables or persists the fallback and can retry the original draft", async () => {
  let failing = true, writes = 0;
  const remote = initial(); remote.draft = { config: draftFromEditor({ ...base(), rounds: 2 }), sourceSaved: null, version: 5 };
  const client = new TimerClient(scope, true, (async (_url, options) => {
    if (options?.body) writes++;
    if (failing) throw new TypeError("offline");
    return result(remote);
  }) as typeof fetch);
  try {
    await client.start();
    assert.equal(client.getSnapshot().ready, false);
    assert.ok(client.getSnapshot().error);
    client.setConfig({ ...base(), rounds: 3 }); await client.flush();
    assert.equal(writes, 0);
    failing = false; await client.start();
    assert.equal(client.getSnapshot().ready, true);
    assert.equal(client.getSnapshot().config.rounds, 2);
    assert.equal(writes, 0);
  } finally { client.dispose(); }
});

test("New preserves edits on cancellation, resets source on acceptance, and start cannot overwrite mounted edits", async () => {
  const remote = initial(), id = randomUUID();
  remote.saved = [{ id, name: "Guardado", config: base(), version: 1, updatedAt: new Date().toISOString() }];
  remote.draft = { config: draftFromEditor(base()), sourceSaved: { id, version: 1 }, version: 4 };
  let allow = false, confirms = 0;
  mockWindow(() => { confirms++; return allow; });
  const client = new TimerClient(scope, true, (async () => result(remote)) as typeof fetch);
  try {
    await client.start(); client.setConfig({ ...base(), rounds: 2 });
    await client.start(); assert.equal(client.getSnapshot().config.rounds, 2);
    assert.equal(client.newSequence(), false); assert.equal(confirms, 1);
    assert.equal(client.getSnapshot().sourceSaved?.id, id);
    allow = true; assert.equal(client.newSequence(), true);
    assert.equal(confirms, 2); assert.equal(client.getSnapshot().sourceSaved, null);
    assert.deepEqual(client.getSnapshot().config, { blocks: [{ name: "Ejercicio", kind: "work", durationSeconds: 60 }], rounds: 1, changeSeconds: 0, omitFinalRest: false });
    assert.equal(client.newSequence(), true); assert.equal(confirms, 2);
  } finally { client.dispose(); }
});
