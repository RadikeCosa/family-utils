import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import test from "node:test";
import pg from "pg";

const connectionString = process.env.FAMILY_UTILS_TEST_DATABASE_URL;
if (process.env.CI && !connectionString) throw new Error("FAMILY_UTILS_TEST_DATABASE_URL is required in CI");
if (connectionString) {
  const target = new URL(connectionString);
  if (!["localhost", "127.0.0.1"].includes(target.hostname) || target.pathname !== "/champions_test") throw new Error("Shopping route tests require local champions_test");
}
const port = 3319;
const origin = `http://localhost:${port}`;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("shopping real endpoints: permissions, catalog and concurrent transactions", { skip: !connectionString && "requires isolated PostgreSQL 18", timeout: Number(process.env.FAMILY_UTILS_TEST_TIMEOUT_MS ?? 90_000) }, async (t) => {
  const pool = new pg.Pool({ connectionString });
  const users = [];
  const familyIds = [];
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
    env: { ...process.env, NODE_ENV: "production", DATABASE_URL: connectionString, BETTER_AUTH_URL: origin, BETTER_AUTH_SECRET: "shopping-test-secret-not-production", CODE_PEPPER: "shopping-test-pepper-not-production", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: "ignore",
  });
  async function request(cookie, path = "", method = "GET", body, extra = {}) {
    const response = await fetch(`${origin}/api/shopping${path}`, { method, headers: { Cookie: cookie, Origin: origin, ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, etag: response.headers.get("etag"), body: response.status === 304 ? null : await response.json() };
  }
  async function ok(cookie, path, method, body) {
    const result = await request(cookie, path, method, body);
    assert.ok(result.status === 200 || result.status === 201, JSON.stringify(result));
    return result.body;
  }
  async function family() {
    const { rows: [value] } = await pool.query("INSERT INTO families(name) VALUES($1) RETURNING id", [`shopping-${randomUUID()}`]);
    familyIds.push(value.id); return value.id;
  }
  async function identity(familyId, name, role = "member") {
    const response = await fetch(`${origin}/api/access/prepare`, { method: "POST", headers: { Origin: origin, "x-forwarded-for": `192.0.2.${users.length + 1}` } });
    assert.equal(response.status, 200);
    const cookie = response.headers.getSetCookie().map((value) => value.split(";", 1)[0]).join("; ");
    const session = await fetch(`${origin}/api/auth/get-session`, { headers: { Cookie: cookie } }).then((value) => value.json());
    users.push(session.user.id);
    const { rows: [member] } = await pool.query("INSERT INTO members(family_id,name,role) VALUES($1,$2,$3) RETURNING id", [familyId, name, role]);
    await pool.query("INSERT INTO member_devices(member_id,auth_user_id) VALUES($1,$2)", [member.id, session.user.id]);
    return { cookie, id: member.id };
  }
  async function waitForBlocked(count = 1) {
    for (let i = 0; i < 100; i++) {
      const { rows: [row] } = await pool.query("SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND pid<>pg_backend_pid()");
      if (row.count >= count) return;
      await delay(20);
    }
    throw new Error("Expected concurrent request to wait on a real PostgreSQL lock");
  }
  let listId, firstId, secondId, familyId, owner, editor, viewer, admin, outsider;
  try {
    for (let i = 0; ; i++) {
      if (server.exitCode !== null) throw new Error("Test server failed to start");
      try { if ((await fetch(origin)).ok) break; } catch { /* Wait for listen. */ }
      if (i > 100) throw new Error("Server timeout");
      await delay(100);
    }
    familyId = await family();
    owner = await identity(familyId, "Dueña"); editor = await identity(familyId, "Editor"); viewer = await identity(familyId, "Lector"); admin = await identity(familyId, "Admin", "administrator"); outsider = await identity(await family(), "Otra familia");
    const state = async (who = owner) => (await ok(who.cookie)).lists.find((list) => list.id === listId);
    await t.test("default name, family isolation, explicit editors, optional fields and repeated products", async () => {
      listId = (await ok(owner.cookie, "", "POST", { name: " " })).id;
      assert.equal((await state()).name, "Dueña");
      assert.equal((await request(viewer.cookie, `/${listId}/items`, "POST", { name: "Leche" })).status, 403);
      assert.equal((await request(outsider.cookie, `/${listId}`, "PATCH", { action: "rename", name: "Intruso", expectedVersion: 1 })).status, 404);
      assert.equal((await ok(outsider.cookie)).lists.length, 0);
      assert.equal((await request(owner.cookie, `/${listId}/editors`, "PUT", { expectedVersion: 1, memberIds: [outsider.id] })).status, 400);
      await ok(owner.cookie, `/${listId}/editors`, "PUT", { expectedVersion: 1, memberIds: [editor.id] });
      firstId = (await ok(editor.cookie, `/${listId}/items`, "POST", { name: "Café", quantity: "500 g" })).id;
      secondId = (await ok(owner.cookie, `/${listId}/items`, "POST", { name: "Café" })).id;
      assert.equal((await state()).items.length, 2);
      assert.equal((await ok(owner.cookie)).suggestions.length, 0, "adding does not learn names");
      assert.equal((await request(editor.cookie, `/${listId}`, "PATCH", { action: "rename", name: "Otra", expectedVersion: 2 })).status, 403);
      assert.equal((await request(owner.cookie, `/${listId}/items`, "POST", { name: " " })).status, 400);
      assert.equal((await request(owner.cookie, `/${listId}/items`, "POST", null)).status, 400);
    });
    await t.test("structured quantities preserve cached-client text, versions, audit and family boundaries", async () => {
      const separate = (await ok(owner.cookie, "", "POST", { name: "Cantidades sintéticas" })).id;
      const path = `/${separate}/items`;
      const spec = { version: 1, kind: "container", amount: null, container: "jar", content: { amount: "450,000", unit: "g" } };
      const id = (await ok(owner.cookie, path, "POST", { name: "Mermelada", quantitySpec: spec })).id;
      const readItem = async () => (await ok(owner.cookie)).lists.find(list => list.id === separate).items.find(item => item.id === id);
      let item = await readItem();
      assert.equal(item.quantity, "frasco de 450 g"); assert.equal(item.quantitySpec.amount, null);
      assert.equal(item.quantitySpec.content.amount, "450");
      const revision = (await ok(owner.cookie)).revision;
      const auditCount = async () => (await pool.query("SELECT count(*)::int AS n FROM audit_events WHERE entity_id=$1", [id])).rows[0].n;
      const count = await auditCount();
      await ok(owner.cookie, `${path}/${id}`, "PATCH", { name: item.name, quantity: item.quantity, expectedVersion: item.version });
      assert.equal((await readItem()).version, item.version); assert.equal(await auditCount(), count); assert.equal((await ok(owner.cookie)).revision, revision);
      assert.equal((await request(owner.cookie, `${path}/${id}`, "PATCH", { name: item.name, quantity: "2 frascos", expectedVersion: item.version })).status, 409);
      assert.equal((await request(outsider.cookie, `${path}/${id}`, "PATCH", { name: item.name, quantitySpec: null, expectedVersion: item.version })).status, 404);
      for (const amount of ["0", "NaN", "1e3", "0.0001", "1000000000", "1.5"]) {
        assert.equal((await request(owner.cookie, path, "POST", { name: "Inválido", quantitySpec: { version: 1, kind: "unit", amount } })).status, 400);
      }
      // Simulate an older persisted description after a future formatter change.
      await pool.query("UPDATE shopping_items SET quantity='Descripción histórica',quantity_content_amount=451 WHERE id=$1", [id]);
      item = await readItem();
      await ok(owner.cookie, `${path}/${id}`, "PATCH", { name: item.name, brand: "Otra marca", quantity: item.quantity, expectedVersion: item.version });
      item = await readItem(); assert.equal(item.quantity, "Descripción histórica"); assert.equal(item.quantitySpec.content.amount, "451");
      await ok(owner.cookie, `${path}/${id}`, "PATCH", { name: item.name, brand: item.brand, quantitySpec: item.quantitySpec, expectedVersion: item.version });
      assert.equal((await readItem()).version, item.version);
      await ok(owner.cookie, `${path}/${id}/purchased`, "PUT", { purchased: true });
      const results = await Promise.all(["2", "3"].map(amount => request(owner.cookie, `${path}/${id}`, "PATCH", { name: item.name, quantitySpec: { ...item.quantitySpec, amount }, expectedVersion: item.version })));
      assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
      item = await readItem(); assert.equal(item.purchased, true);
      await ok(owner.cookie, `${path}/${id}`, "PATCH", { name: item.name, quantity: "a gusto", quantitySpec: null, expectedVersion: item.version });
      assert.equal((await readItem()).quantitySpec, null); assert.equal((await readItem()).purchased, true);
      await pool.query("DELETE FROM shopping_lists WHERE id=$1", [separate]);
    });
    await t.test("variants learn once, normalize identities, keep visibility independent and isolate families", async () => {
      const separate = (await ok(owner.cookie, "", "POST", { name: "Presentaciones sintéticas" })).id;
      const spec = { version: 1, kind: "container", amount: "7", container: "jar", content: { amount: "450", unit: "g" } };
      const add = async (brand, quantitySpec = spec, name = "CÁÑA  integral", quantity = "") => (await ok(owner.cookie, `/${separate}/items`, "POST", { name, brand, quantitySpec, quantity })).id;
      const buy = id => ok(owner.cookie, `/${separate}/items/${id}/purchased`, "PUT", { purchased: true });
      const find = async (who = owner, name = "caña integral") => (await ok(who.cookie, `/variants?name=${encodeURIComponent(name)}`)).variants;
      const a = await add("MÁRCA Ñ"), b = await add("  marca n  ", { ...spec, amount: "2", content: { amount: "450.000", unit: "g" } }, "cana integral");
      assert.equal((await find()).length, 0, "adding does not learn");
      await Promise.all([buy(a), buy(b)]);
      let matches = await find(); assert.equal(matches.length, 1);
      const learned = matches[0]; assert.equal(learned.presentation.amount, null); assert.equal(learned.presentation.content.amount, "450");
      assert.equal((await pool.query("SELECT normalized_name,normalized_brand FROM shopping_variants WHERE id=$1", [learned.id])).rows[0].normalized_brand, "marca n");
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM audit_events WHERE entity_id=$1 AND action='learned'", [learned.id])).rows[0].n, 1);
      await ok(owner.cookie, `/${separate}/items/${a}/purchased`, "PUT", { purchased: false }); await buy(a); await buy(a);
      assert.equal((await find()).length, 1);
      const learnedCount = (await ok(owner.cookie)).variants.length;
      for (const [quantitySpec, quantity] of [[null, "1 frasco"], [null, ""], [{ version: 1, kind: "unit", amount: "2" }, ""], [{ version: 1, kind: "measure", amount: "500", unit: "g" }, ""]]) await buy(await add("Otra", quantitySpec, "No aprende variante", quantity));
      assert.equal((await ok(owner.cookie)).variants.length, learnedCount, "free text and non-container quantities never learn variants");
      await buy(await add("Otra marca"));
      await buy(await add("MÁRCA Ñ", { ...spec, content: { amount: "1000", unit: "g" } }));
      await buy(await add("MÁRCA Ñ", { ...spec, content: { amount: "1", unit: "kg" } }));
      assert.equal((await find()).length, 4, "units are not converted or merged");
      const productVariantIds = new Set((await find()).map(item => item.id));
      await ok(viewer.cookie, `/variants/${learned.id}`, "PATCH", { hidden: true, expectedVersion: 1 });
      assert.equal((await request(viewer.cookie, `/variants/${learned.id}`, "PATCH", { hidden: false, expectedVersion: 1 })).status, 409);
      const revision = (await ok(viewer.cookie)).revision;
      await ok(viewer.cookie, `/variants/${learned.id}`, "PATCH", { hidden: true, expectedVersion: 2 });
      assert.equal((await ok(viewer.cookie)).revision, revision, "same state is a no-op");
      const product = (await ok(viewer.cookie)).suggestions.find(item => item.normalizedName === "cana integral");
      await ok(viewer.cookie, `/suggestions/${product.id}`, "PATCH", { hidden: true, expectedVersion: product.version });
      assert.equal((await find()).length, 0);
      const hiddenState = (await ok(viewer.cookie)).variants;
      assert.ok(hiddenState.filter(item => productVariantIds.has(item.id)).every(item => item.productHidden));
      assert.ok(hiddenState.filter(item => !productVariantIds.has(item.id)).every(item => !item.productHidden));
      await ok(viewer.cookie, `/suggestions/${product.id}`, "PATCH", { hidden: false, expectedVersion: product.version + 1 });
      assert.equal((await find()).length, 3, "restoring product keeps individual hiding");
      await ok(owner.cookie, `/${separate}/items/${a}/purchased`, "PUT", { purchased: false }); await buy(a);
      assert.equal((await find()).some(item => item.id === learned.id), false, "repurchasing never restores hidden variants");
      await ok(viewer.cookie, `/variants/${learned.id}`, "PATCH", { hidden: false, expectedVersion: 2 });
      assert.equal((await find()).length, 4);
      assert.equal((await find(outsider)).length, 0);
      assert.equal((await request(outsider.cookie, `/variants/${learned.id}`, "PATCH", { hidden: true, expectedVersion: 3 })).status, 404);
      const temporary = await identity(familyId, "Acceso temporal");
      await pool.query("UPDATE member_devices SET revoked_at=now() WHERE member_id=$1", [temporary.id]);
      assert.equal((await request(temporary.cookie, "/variants?name=cana")).status, 403);
      assert.equal((await request(owner.cookie, `/variants?name=${"x".repeat(161)}`)).status, 400);
    });
    await t.test("variant failure rolls back purchase, parent suggestion, audit and revision", async () => {
      const separate = (await ok(owner.cookie, "", "POST", { name: "Transacción sintética" })).id;
      const id = (await ok(owner.cookie, `/${separate}/items`, "POST", { name: "Falla de variante", quantitySpec: { version: 1, kind: "container", container: "jar", amount: "1", content: null } })).id;
      const revision = (await ok(owner.cookie)).revision;
      await pool.query("ALTER TABLE shopping_variants ADD CONSTRAINT shopping_variants_test_failure CHECK (name <> 'Falla de variante')");
      try {
        assert.equal((await request(owner.cookie, `/${separate}/items/${id}/purchased`, "PUT", { purchased: true })).status, 500);
        assert.equal((await ok(owner.cookie)).revision, revision);
        assert.equal((await pool.query("SELECT purchased FROM shopping_items WHERE id=$1", [id])).rows[0].purchased, false);
        assert.equal((await pool.query("SELECT count(*)::int AS n FROM shopping_suggestions WHERE family_id=$1 AND normalized_name='falla de variante'", [familyId])).rows[0].n, 0);
        assert.equal((await pool.query("SELECT count(*)::int AS n FROM audit_events WHERE entity_id=$1 AND action='purchased'", [id])).rows[0].n, 0);
      } finally { await pool.query("ALTER TABLE shopping_variants DROP CONSTRAINT shopping_variants_test_failure"); }
    });
    await t.test("variants can be disabled without losing data, quantities or catalogue learning", async () => {
      const separate = (await ok(owner.cookie, "", "POST", { name: "Recuperación sintética" })).id;
      const id = (await ok(owner.cookie, `/${separate}/items`, "POST", { name: "Producto de recuperación", quantitySpec: { version: 1, kind: "container", amount: "2", container: "jar", content: null } })).id;
      const count = (await pool.query("SELECT count(*)::int AS n FROM shopping_variants WHERE family_id=$1", [familyId])).rows[0].n;
      const enabled = await request(owner.cookie);
      const childOrigin = "http://localhost:3327";
      const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3327"], {
        env: { ...process.env, NODE_ENV: "production", DATABASE_URL: connectionString, BETTER_AUTH_URL: childOrigin, BETTER_AUTH_SECRET: "shopping-test-secret-not-production", CODE_PEPPER: "shopping-test-pepper-not-production", SHOPPING_VARIANTS_ENABLED: "false", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: "ignore",
      });
      try {
        for (let attempt = 0; ; attempt++) {
          try { if ((await fetch(childOrigin)).ok) break; } catch {}
          if (child.exitCode !== null || attempt > 100) throw new Error("Recovery server startup failed"); await delay(100);
        }
        const result = await fetch(`${childOrigin}/api/shopping`, { headers: { Cookie: owner.cookie, "If-None-Match": enabled.etag } });
        assert.equal(result.status, 200); const body = await result.json(); assert.equal(body.variantsEnabled, false); assert.deepEqual(body.variants, []);
        const marked = await fetch(`${childOrigin}/api/shopping/${separate}/items/${id}/purchased`, { method: "PUT", headers: { Cookie: owner.cookie, Origin: childOrigin, "Content-Type": "application/json" }, body: JSON.stringify({ purchased: true }) });
        assert.equal(marked.status, 200);
        assert.equal((await pool.query("SELECT count(*)::int AS n FROM shopping_variants WHERE family_id=$1", [familyId])).rows[0].n, count);
        const state = await ok(owner.cookie); assert.ok(state.suggestions.some(row => row.name === "Producto de recuperación"));
        const item = state.lists.find(row => row.id === separate).items[0]; assert.equal(item.purchased, true); assert.equal(item.quantitySpec.amount, "2");
        const variants = await fetch(`${childOrigin}/api/shopping/variants?name=cana`, { headers: { Cookie: owner.cookie } }).then(response => response.json()); assert.deepEqual(variants.variants, []);
      } finally { child.kill("SIGTERM"); await new Promise(resolve => child.exitCode !== null ? resolve() : child.once("exit", resolve)); }
    });
    await t.test("per-product conflicts, independent purchased state, idempotency and ETag", async () => {
      const results = await Promise.all(["Café molido", "Café tostado"].map((name) => request(editor.cookie, `/${listId}/items/${firstId}`, "PATCH", { name, expectedVersion: 1 })));
      assert.deepEqual(results.map((value) => value.status).sort(), [200, 409]);
      await ok(editor.cookie, `/${listId}/items/${firstId}/purchased`, "PUT", { purchased: true });
      const before = await ok(owner.cookie);
      const auditBefore = (await pool.query("SELECT count(*) FROM audit_events WHERE family_id=$1", [familyId])).rows[0].count;
      await ok(editor.cookie, `/${listId}/items/${firstId}/purchased`, "PUT", { purchased: true });
      assert.equal((await ok(owner.cookie)).revision, before.revision);
      assert.equal((await pool.query("SELECT count(*) FROM audit_events WHERE family_id=$1", [familyId])).rows[0].count, auditBefore);
      assert.equal((await state()).items.find((item) => item.id === firstId).version, 2);
      await ok(owner.cookie, `/${listId}/items/${firstId}`, "PATCH", { name: "CAFÉ", expectedVersion: 2 });
      await ok(owner.cookie, `/${listId}/items/${secondId}/purchased`, "PUT", { purchased: true });
      await ok(owner.cookie, `/${listId}/items/${firstId}/purchased`, "PUT", { purchased: false });
      await ok(owner.cookie, `/${listId}/items/${firstId}/purchased`, "PUT", { purchased: true });
      const catalog = (await ok(owner.cookie)).suggestions;
      assert.equal(catalog.filter((value) => value.normalizedName === "cafe").length, 1);
      assert.equal(catalog.find((value) => value.normalizedName === "cafe").name, "Café");
      const snapshot = await request(owner.cookie);
      assert.equal((await request(owner.cookie, "", "GET", undefined, { "If-None-Match": snapshot.etag })).status, 304);
      assert.notEqual((await request(editor.cookie)).etag, snapshot.etag);
      await ok(editor.cookie, `/${listId}/reset`, "POST", {});
      assert.deepEqual((await state()).items.map((item) => item.id), [firstId, secondId]);
    });
    await t.test("hidden suggestions remain hidden after purchases; any active member restores", async () => {
      const suggestion = (await ok(viewer.cookie)).suggestions.find((value) => value.normalizedName === "cafe");
      await ok(viewer.cookie, `/suggestions/${suggestion.id}`, "PATCH", { hidden: true, expectedVersion: suggestion.version });
      await ok(editor.cookie, `/${listId}/items/${secondId}/purchased`, "PUT", { purchased: true });
      assert.equal((await ok(owner.cookie)).suggestions.find((value) => value.id === suggestion.id).hidden, true);
      await ok(viewer.cookie, `/suggestions/${suggestion.id}`, "PATCH", { hidden: false, expectedVersion: suggestion.version + 1 });
      assert.equal((await ok(owner.cookie)).suggestions.find((value) => value.id === suggestion.id).hidden, false);
      assert.equal((await request(outsider.cookie, `/suggestions/${suggestion.id}`, "PATCH", { hidden: true, expectedVersion: suggestion.version + 2 })).status, 404);
    });
    await t.test("revocation commits before a blocked editor writes", async () => {
      const client = await pool.connect(); let writing;
      try {
        await client.query("BEGIN");
        await client.query("SELECT id FROM families WHERE id=$1 FOR UPDATE", [familyId]);
        await client.query("SELECT id FROM shopping_lists WHERE id=$1 FOR UPDATE", [listId]);
        await client.query("DELETE FROM shopping_editors WHERE list_id=$1", [listId]);
        writing = request(editor.cookie, `/${listId}/items`, "POST", { name: "No debe guardarse" });
        await waitForBlocked();
        await client.query("COMMIT");
        assert.equal((await writing).status, 403);
        assert.equal((await state()).items.some((item) => item.name === "No debe guardarse"), false);
      } finally { await client.query("ROLLBACK"); client.release(); if (writing) await writing; }
    });
    await t.test("an already serialized write finishes before concurrent HTTP revocation", async () => {
      let list = await state();
      await ok(owner.cookie, `/${listId}/editors`, "PUT", { expectedVersion: list.version, memberIds: [editor.id] });
      list = await state();
      const blocker = await pool.connect(); let writing, revoking;
      try {
        await blocker.query("BEGIN");
        await blocker.query("SELECT id FROM shopping_lists WHERE id=$1 FOR UPDATE", [listId]);
        writing = request(editor.cookie, `/${listId}/items`, "POST", { name: "Antes de revocar" });
        await waitForBlocked();
        revoking = request(owner.cookie, `/${listId}/editors`, "PUT", { expectedVersion: list.version, memberIds: [] });
        await waitForBlocked(2);
        await blocker.query("COMMIT");
        assert.equal((await writing).status, 201); assert.equal((await revoking).status, 200);
        assert.equal((await request(editor.cookie, `/${listId}/reset`, "POST", {})).status, 403);
      } finally { await blocker.query("ROLLBACK"); blocker.release(); await Promise.all([writing, revoking].filter(Boolean)); }
    });
    await t.test("profile archival blocks a concurrent write, preserves lists and does not transfer", async () => {
      const doomed = await identity(familyId, "Perfil archivado");
      const doomedList = (await ok(doomed.cookie, "", "POST", {})).id;
      const client = await pool.connect(); let writing;
      try {
        await client.query("BEGIN"); await client.query("SELECT id FROM families WHERE id=$1 FOR UPDATE", [familyId]);
        await client.query("UPDATE members SET archived_at=now(),version=version+1 WHERE id=$1", [doomed.id]);
        await client.query("UPDATE member_devices SET revoked_at=now() WHERE member_id=$1", [doomed.id]);
        writing = request(doomed.cookie, `/${doomedList}/items`, "POST", { name: "Bloqueado" });
        await waitForBlocked(); await client.query("COMMIT"); assert.equal((await writing).status, 403);
        assert.equal((await ok(admin.cookie)).lists.find((list) => list.id === doomedList).ownerMemberId, doomed.id);
      } finally { await client.query("ROLLBACK"); client.release(); if (writing) await writing; }
    });
    await t.test("a serialized write finishes before concurrent profile archival", async () => {
      const profile = await identity(familyId, "Antes de archivar");
      const ownedList = (await ok(profile.cookie, "", "POST", {})).id;
      const blocker = await pool.connect(); let writing, archiving;
      try {
        await blocker.query("BEGIN");
        await blocker.query("SELECT id FROM shopping_lists WHERE id=$1 FOR UPDATE", [ownedList]);
        writing = request(profile.cookie, `/${ownedList}/items`, "POST", { name: "Compra previa" });
        await waitForBlocked();
        archiving = fetch(`${origin}/api/members/${profile.id}`, {
          method: "PATCH", headers: { Cookie: admin.cookie, Origin: origin, "Content-Type": "application/json" },
          body: JSON.stringify({ action: "archive", expectedVersion: 1 }),
        });
        await waitForBlocked(2);
        await blocker.query("COMMIT");
        assert.equal((await writing).status, 201);
        const archived = await archiving;
        assert.equal(archived.status, 200, await archived.text());
        assert.equal((await request(profile.cookie, `/${ownedList}/reset`, "POST", {})).status, 403);
        const preserved = (await ok(admin.cookie)).lists.find((list) => list.id === ownedList);
        assert.equal(preserved.ownerMemberId, profile.id);
        assert.equal(preserved.items[0].name, "Compra previa");
      } finally { await blocker.query("ROLLBACK"); blocker.release(); await Promise.all([writing, archiving].filter(Boolean)); }
    });
    await t.test("archive preserves editors; transfer requires admin and reason, retains creator and revokes editors", async () => {
      let list = await state();
      await ok(owner.cookie, `/${listId}/editors`, "PUT", { expectedVersion: list.version, memberIds: [editor.id] });
      list = await state();
      await ok(owner.cookie, `/${listId}`, "PATCH", { action: "archive", expectedVersion: list.version });
      assert.equal((await request(editor.cookie, `/${listId}/reset`, "POST", {})).status, 403);
      list = await state(); assert.deepEqual(list.editorIds, [editor.id]);
      await ok(owner.cookie, `/${listId}`, "PATCH", { action: "restore", expectedVersion: list.version });
      list = await state();
      assert.equal((await request(owner.cookie, `/${listId}/transfer`, "POST", { expectedVersion: list.version, ownerMemberId: viewer.id, reason: "Recuperación" })).status, 403);
      assert.equal((await request(admin.cookie, `/${listId}/transfer`, "POST", { expectedVersion: list.version, ownerMemberId: viewer.id, reason: "" })).status, 400);
      await ok(admin.cookie, `/${listId}/transfer`, "POST", { expectedVersion: list.version, ownerMemberId: viewer.id, reason: "Pérdida de acceso" });
      list = await state(viewer);
      assert.equal(list.ownerMemberId, viewer.id); assert.equal(list.createdByMemberId, owner.id); assert.deepEqual(list.editorIds, []);
      assert.equal((await state(owner)).canEdit, false); assert.equal((await state(editor)).canEdit, false);
      const item = list.items[0];
      assert.equal((await request(viewer.cookie, `/${listId}/items/${item.id}`, "DELETE", { expectedVersion: 999 })).status, 409);
      await ok(viewer.cookie, `/${listId}/items/${item.id}`, "DELETE", { expectedVersion: item.version });
      const events = (await pool.query("SELECT * FROM audit_events WHERE entity_id=$1 AND action='transferred'", [listId])).rows;
      assert.equal(events[0].actor_member_id, admin.id); assert.equal(events[0].after.reason, "Pérdida de acceso");
    });
  } finally {
    server.kill("SIGTERM");
    await new Promise((resolve) => { if (server.exitCode !== null) resolve(); else server.once("exit", resolve); });
    for (const id of familyIds) {
      await pool.query("DELETE FROM shopping_lists WHERE family_id=$1", [id]);
      await pool.query("DELETE FROM families WHERE id=$1", [id]);
    }
    for (const id of users) await pool.query('DELETE FROM "user" WHERE id=$1', [id]);
    await pool.end();
  }
});
