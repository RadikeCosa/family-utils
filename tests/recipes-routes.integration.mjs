import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import test from "node:test";
import pg from "pg";
import { issueOperation, OPERATION_TTL } from "../src/lib/recipes/operation.ts";
const connectionString = process.env.FAMILY_UTILS_TEST_DATABASE_URL;
if (process.env.CI && !connectionString) throw new Error("Isolated PostgreSQL required");
const port = 3389, origin = `http://localhost:${port}`, secret = "recipes-test-secret-at-least-32-not-production";
const delay = ms => new Promise(r => setTimeout(r, ms));
test("recipes real routes: shared catalog, audit, permissions and atomic reviewed shopping", { skip: !connectionString && "requires isolated PostgreSQL", timeout: 120000 }, async t => {
  const pool = new pg.Pool({ connectionString }), familyIds = [], users = [];
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { env: { ...process.env, NODE_ENV: "production", DATABASE_URL: connectionString, BETTER_AUTH_URL: origin, BETTER_AUTH_SECRET: secret, CODE_PEPPER: "recipes-test-pepper-at-least-32-not-production", RECIPES_ENABLED: "true", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" }, stdio: "ignore" });
  async function request(who, path, method = "GET", body, headers = {}) {
    const response = await fetch(`${origin}${path}`, { method, headers: { Cookie: who.cookie, Origin: origin, ...(body ? { "Content-Type": "application/json" } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, etag: response.headers.get("etag"), body: response.status === 304 ? null : await response.json() };
  }
  async function ok(who, path, method, body) { const result = await request(who, path, method, body); assert.ok([200, 201].includes(result.status), JSON.stringify(result)); return result.body; }
  async function family() { const { rows: [f] } = await pool.query("insert into families(name) values('Recipe test family') returning id"); familyIds.push(f.id); return f.id; }
  async function identity(familyId, role = "member") {
    const response = await fetch(`${origin}/api/access/prepare`, { method: "POST", headers: { Origin: origin, "x-forwarded-for": `192.0.2.${40 + users.length}` } });
    assert.equal(response.status, 200);
    const cookie = response.headers.getSetCookie().map(c => c.split(";", 1)[0]).join("; ");
    const session = await fetch(`${origin}/api/auth/get-session`, { headers: { Cookie: cookie } }).then(r => r.json()); users.push(session.user.id);
    const { rows: [member] } = await pool.query("insert into members(family_id,name,role) values($1,'Test cook',$2) returning id", [familyId, role]);
    await pool.query("insert into member_devices(member_id,auth_user_id) values($1,$2)", [member.id, session.user.id]);
    return { cookie, id: member.id, familyId };
  }
  let owner, editor, outsider, recipe, listId, ingredientId, rowId, prepared, command;
  try {
    for (let i = 0; ; i++) { try { if ((await fetch(origin)).ok) break; } catch {} if (server.exitCode !== null || i > 150) throw new Error("Test server startup failed"); await delay(100); }
    const f = await family(); owner = await identity(f); editor = await identity(f); outsider = await identity(await family());
    const detail = async (who = owner) => (await ok(who, `/api/recipes/${recipe.id}`)).recipe;
    await t.test("free tags are canonical, audited, family-scoped and preserved by legacy edits", async () => {
      const created = await ok(owner, "/api/recipes", "POST", { title: "Etiquetada uno", tags: ["#deVerano", "Almuerzo", "DEVERANO"] });
      const id = created.idea.id;
      let tagged = (await ok(owner, `/api/recipes/${id}`)).recipe;
      assert.deepEqual(tagged.tags.map(t => t.name), ["Almuerzo", "deVerano"]);
      assert.deepEqual(tagged.mealTypes, []);
      const unicode = await ok(owner, "/api/recipes", "POST", { title: "Unicode labels", tags: ["꟎", "ano", "año"] });
      assert.deepEqual(unicode.idea.tags.map(t => t.slug), ["ano", "año", "꟏"]);
      const noop = await ok(editor, `/api/recipes/${id}`, "PATCH", { expectedVersion: tagged.version, tags: ["deveráno", "almuerzo"] });
      assert.equal(noop.changed, false);
      await ok(owner, `/api/meals/ideas/${id}`, "PATCH", { expectedVersion: tagged.version, note: "Cambio desde Menús" });
      tagged = (await ok(owner, `/api/recipes/${id}`)).recipe;
      assert.equal(tagged.tags.length, 2);
      const changed = await ok(editor, `/api/recipes/${id}`, "PATCH", { expectedVersion: tagged.version, tags: ["deVerano", "año"] });
      assert.equal(changed.idea.version, tagged.version + 1);
      const audit = (await pool.query("select * from audit_events where entity_id=$1 order by created_at desc limit 1", [id])).rows[0];
      assert.equal(audit.before.tags.length, 2); assert.equal(audit.after.tags[0].slug, "año");
      const race = await Promise.all([ok(owner, "/api/recipes", "POST", { title: "Etiquetada dos", tags: ["nueva", "deverano"] }),
        ok(editor, "/api/recipes", "POST", { title: "Etiquetada tres", tags: ["NUEVA", "invierno"] })]);
      assert.equal(race[0].idea.tags.find(t => t.slug === "nueva").id, race[1].idea.tags.find(t => t.slug === "nueva").id);
      const foreign = await ok(outsider, "/api/recipes", "POST", { title: "Etiquetada ajena", tags: ["privada", "deVerano"] });
      assert.notEqual(foreign.idea.tags.find(t => t.slug === "deverano").id, tagged.tags.find(t => t.slug === "deverano").id);
      assert.equal((await ok(owner, "/api/recipes/tags?mode=edit")).tags.some(t => t.slug === "privada"), false);
      assert.equal((await ok(owner, "/api/recipes?tag=deverano&tag=año")).total, 1);
      const facets = await ok(owner, "/api/recipes/tags?tag=deverano");
      assert.equal(facets.tags.find(t => t.slug === "invierno").count, 0);
      assert.equal((await ok(owner, "/api/recipes?q=deVerano")).total, 0, "text search excludes tags");
      const ignored = await ok(owner, "/api/recipes?tag=privada"); assert.deepEqual(ignored.ignoredTags, ["privada"]);
      const typo = await ok(owner, "/api/recipes", "POST", { title: "Corregir etiqueta", tags: ["almuerso"] });
      await ok(owner, `/api/recipes/${typo.idea.id}`, "PATCH", { expectedVersion: 1, tags: [] });
      assert.equal((await ok(owner, "/api/recipes/tags?mode=edit")).tags.some(t => t.slug === "almuerso"), false);
      assert.ok((await pool.query("select id from recipe_tags where family_id=$1 and normalized_name='almuerso'", [f])).rowCount);
      assert.deepEqual((await ok(owner, "/api/recipes?tag=almuerso")).ignoredTags, ["almuerso"]);
      const hidden = await ok(owner, "/api/recipes", "POST", { title: "Oculta etiquetada", tags: ["soloOculta"] });
      await ok(owner, `/api/recipes/${hidden.idea.id}`, "PATCH", { expectedVersion: 1, action: "archive" });
      assert.ok((await ok(owner, "/api/recipes/tags?mode=edit")).tags.some(t => t.slug === "solooculta"));
      assert.equal((await ok(owner, "/api/recipes?archived=1&tag=solooculta")).total, 1);
      assert.equal((await request(owner, "/api/recipes", "POST", { title: "Invalid tags", tags: ["invalid/"] })).status, 400);
    });
    await t.test("sections preserve legacy content, enforce ownership, version, audit and atomic moves", async () => {
      const mainId = randomUUID(), sauceId = randomUUID(), milkId = randomUUID(), finishId = randomUUID();
      const id = (await ok(owner, "/api/recipes", "POST", { title: "Pastas con partes", preparation: "Hervir", ingredients: [{ id: mainId, name: "Pasta", quantity: "500 g" }] })).idea.id;
      const read = async () => (await ok(owner, `/api/recipes/${id}`)).recipe;
      const initial = await read();
      await ok(editor, `/api/recipes/${id}`, "PATCH", { expectedVersion: initial.version, sectionsVersion: 1, sections: [{ id: sauceId, name: "Salsa", preparation: "Mezclar" }, { id: finishId, name: "Armado" }], ingredients: [...initial.ingredients, { id: milkId, name: "Leche", quantity: "500 ml", sectionId: sauceId }] });
      let current = await read();
      assert.equal(current.preparation, initial.preparation);
      assert.deepEqual(current.ingredients[0], initial.ingredients[0]);
      assert.deepEqual(current.sections.map(s => s.name), ["Salsa", "Armado"]);
      assert.equal(current.ingredients[1].sectionId, sauceId);
      assert.equal(current.sectionsVersion, undefined, "read responses must not declare editor capabilities");
      assert.equal((await ok(owner, `/api/recipes/${id}`, "PATCH", { expectedVersion: current.version, ingredients: current.ingredients, sectionsVersion: 1, sections: current.sections })).changed, false);
      assert.equal((await request(owner, `/api/recipes/${id}`, "PATCH", { expectedVersion: current.version, ingredients: [] })).body.code, "SECTIONS_REQUIRED");
      assert.equal((await request(owner, `/api/meals/ideas/${id}`, "PATCH", { expectedVersion: current.version, preparation: "Old writer" })).status, 409);
      const oldEcho = { expectedVersion: current.version, sections: current.sections, ingredients: current.ingredients.map(({ id, name, quantity }) => ({ id, name, quantity })) };
      assert.equal((await request(owner, `/api/recipes/${id}`, "PATCH", oldEcho)).body.code, "SECTIONS_REQUIRED", "an old editor echoing unknown sections must not flatten their ingredients");
      await ok(owner, `/api/meals/ideas/${id}`, "PATCH", { expectedVersion: current.version, title: current.title, note: "Compatible metadata" });
      current = await read(); assert.equal(current.sections.length, 2);
      const version = current.version;
      assert.equal((await request(owner, `/api/recipes/${id}`, "PATCH", { expectedVersion: version, sectionsVersion: 1, sections: [], ingredients: current.ingredients })).status, 400);
      assert.equal((await read()).version, version);
      const foreignId = (await ok(outsider, "/api/recipes", "POST", { title: "Foreign parts", sectionsVersion: 1, sections: [{ id: randomUUID(), name: "Private" }] })).idea.id;
      const foreign = (await ok(outsider, `/api/recipes/${foreignId}`)).recipe;
      assert.equal((await request(owner, `/api/recipes/${id}`, "PATCH", { expectedVersion: version, sectionsVersion: 1, sections: foreign.sections, ingredients: [] })).status, 400);
      assert.equal((await request(outsider, `/api/recipes/${id}`)).status, 404);
      await ok(owner, `/api/recipes/${id}`, "PATCH", { expectedVersion: version, sectionsVersion: 1, sections: [...current.sections].reverse(), ingredients: current.ingredients.map(i => i.id === milkId ? { ...i, sectionId: finishId } : i) });
      current = await read(); assert.equal(current.sections[0].id, finishId); assert.equal(current.ingredients[1].sectionId, finishId);
      const audit = (await pool.query("select * from audit_events where entity_id=$1 order by created_at desc limit 1", [id])).rows[0];
      assert.equal(audit.before.sections[0].id, sauceId); assert.equal(audit.after.sections[0].id, finishId);
      assert.equal(audit.after.ingredients[1].sectionId, finishId);
      const racingSection = randomUUID();
      const race = await Promise.all([request(owner, "/api/recipes", "POST", { title: "Concurrent section A", sectionsVersion: 1, sections: [{ id: racingSection, name: "Family A" }] }), request(outsider, "/api/recipes", "POST", { title: "Concurrent section B", sectionsVersion: 1, sections: [{ id: racingSection, name: "Family B" }] })]);
      assert.deepEqual(race.map(r => r.status).sort(), [201, 400]);
      const winner = race.findIndex(r => r.status === 201);
      const stored = (await pool.query("select family_id, name from recipe_sections where id=$1", [racingSection])).rows[0];
      assert.equal(stored.family_id, winner === 0 ? owner.familyId : outsider.familyId);
      assert.equal(stored.name, winner === 0 ? "Family A" : "Family B");
      const list = (await ok(owner, "/api/shopping", "POST", { name: "Solo salsa" })).id;
      const command = { recipeId: id, destination: { listId: list }, rows: [{ ingredientId: milkId, name: "Leche", quantity: "500 ml", action: "add", observed: [] }] };
      const prepared = await ok(owner, "/api/shopping/recipe-transfer", "POST", { ...command, action: "prepare" });
      await ok(owner, "/api/shopping/recipe-transfer", "POST", { ...command, action: "confirm", token: prepared.token });
      assert.equal((await pool.query("select count(*)::int n from shopping_items where list_id=$1", [list])).rows[0].n, 1);
      await ok(owner, `/api/recipes/${id}`, "PATCH", { expectedVersion: current.version, sectionsVersion: 1, sections: [], ingredients: [{ ...current.ingredients[0] }, { id: milkId, name: "Leche", quantity: "500 ml" }] });
      current = await read(); assert.deepEqual(current.sections, []); assert.equal(current.ingredients[1].id, milkId); assert.equal(current.ingredients[1].sectionId, undefined);
      assert.equal((await request(owner, `/api/recipes/${id}`, "PATCH", { expectedVersion: version, sectionsVersion: 1, sections: [] })).body.code, "RECIPE_CONFLICT");
    });
    await t.test("keyset pages keep full timestamp precision and stop when catalog revision changes", async () => {
      for (let n = 0; n < 7; n++) await ok(owner, "/api/recipes", "POST", { title: `Cursor ${n}` });
      // Exercise tied values, null last-use and microseconds that JavaScript Date would truncate.
      await pool.query("update meal_ideas set updated_at='2026-11-10 10:00:00.123456+00', created_at='2026-11-10 09:00:00+00' where family_id=$1 and title like 'Cursor %'", [f]);
      await pool.query("update meal_ideas set last_used_at='2026-11-10 11:00:00.123456+00' where family_id=$1 and title in ('Cursor 0','Cursor 1')", [f]);
      let page = await ok(owner, "/api/recipes?q=Cursor&limit=2"), ids = page.ideas.map(i => i.id), cursor = page.nextCursor;
      const firstCursor = cursor;
      while (cursor) { page = await ok(owner, `/api/recipes?q=Cursor&limit=2&cursor=${encodeURIComponent(cursor)}`); ids.push(...page.ideas.map(i => i.id)); cursor = page.nextCursor; }
      assert.equal(ids.length, 7); assert.equal(new Set(ids).size, 7);
      assert.equal((await request(owner, `/api/recipes?q=Other&cursor=${encodeURIComponent(firstCursor)}`)).body.code, "INVALID_CURSOR");
      assert.equal((await request(outsider, `/api/recipes?q=Cursor&cursor=${encodeURIComponent(firstCursor)}`)).body.code, "INVALID_CURSOR");
      assert.equal((await request(owner, "/api/recipes?cursor=broken")).body.code, "INVALID_CURSOR");
      const target = (await ok(owner, `/api/recipes/${ids[0]}`)).recipe;
      await ok(owner, `/api/recipes/${target.id}`, "PATCH", { expectedVersion: target.version, tags: ["modificada"] });
      assert.equal((await request(owner, `/api/recipes?q=Cursor&cursor=${encodeURIComponent(firstCursor)}`)).body.code, "CATALOG_CHANGED");
      const legacy = await ok(owner, "/api/recipes?q=Cursor&limit=2&offset=2"); assert.equal(legacy.ideas.length, 2); assert.equal(legacy.nextOffset, 4);
    });
    await t.test("numbered catalog pages clamp to filtered totals and reject stale revisions without writes", async () => {
      const first = await ok(owner, "/api/recipes?q=Cursor&limit=2&page=1");
      assert.equal(first.total, 7); assert.equal(first.page, 1); assert.equal(first.pageCount, 4); assert.equal(first.ideas.length, 2);
      const second = await ok(owner, `/api/recipes?q=Cursor&limit=2&page=2&expectedRevision=${first.revision}`);
      assert.equal(second.page, 2); assert.equal(second.revision, first.revision); assert.equal(second.ideas.length, 2);
      assert.equal(second.ideas.some(i => first.ideas.some(p => p.id === i.id)), false);
      const last = await ok(owner, "/api/recipes?q=Cursor&limit=2&page=9007199254740991");
      assert.equal(last.page, 4); assert.equal(last.pageCount, 4); assert.equal(last.ideas.length, 1);
      const foreign = await ok(outsider, "/api/recipes?q=Cursor&page=3");
      assert.equal(foreign.total, 0); assert.equal(foreign.page, 1); assert.deepEqual(foreign.ideas, []);
      for (const raw of ["0", "-1", "1.5", "Infinity", "9007199254740992"]) assert.equal((await request(owner, `/api/recipes?page=${raw}`)).body.code, "INVALID_PAGE");
      assert.equal((await request(owner, `/api/recipes?page=2&cursor=${encodeURIComponent(first.nextCursor)}`)).body.code, "INVALID_PAGE");
      assert.equal((await request(owner, "/api/recipes?page=2&expectedRevision=invalid")).body.code, "INVALID_REVISION");
      await ok(owner, "/api/recipes", "POST", { title: "Cursor additional" });
      const stale = await request(owner, `/api/recipes?q=Cursor&limit=2&page=2&expectedRevision=${first.revision}`);
      assert.equal(stale.status, 409); assert.equal(stale.body.code, "CATALOG_CHANGED"); assert.equal(stale.body.familyId, owner.familyId);
      const refreshed = await ok(owner, "/api/recipes?q=Cursor&limit=2&page=2");
      assert.equal(refreshed.page, 2); assert.equal(refreshed.total, 8);
    });
    await t.test("partial recipe, SQL normalization, literal search and rename collision", async () => {
      recipe = (await ok(owner, "/api/recipes", "POST", { title: "Caña familiar" })).idea;
      assert.equal(recipe.version, 1); assert.deepEqual((await detail()).ingredients, []);
      assert.equal((await request(owner, "/api/recipes", "POST", { title: " CANA\t familiar " })).body.code, "DUPLICATE_NAME");
      const other = (await ok(owner, "/api/recipes", "POST", { title: "Otra receta" })).idea;
      const collision = await request(owner, `/api/recipes/${other.id}`, "PATCH", { title: "Caña familiar", expectedVersion: other.version });
      assert.equal(collision.status, 409); assert.equal(collision.body.existing.id, recipe.id);
      const search = await ok(owner, "/api/recipes?q=cana"); assert.ok(search.ideas.some(i => i.id === recipe.id));
      assert.equal((await ok(owner, "/api/recipes?q=%25")).ideas.length, 0);
      assert.equal((await request(outsider, `/api/recipes/${recipe.id}`)).status, 404);
      const { rows: [normalized] } = await pool.query("select normalize_name_v1($1) as value", ["  CAÑA\n Café  "]); assert.equal(normalized.value, "cana cafe");
    });
    await t.test("collaborative edits, stable ingredient ids, complete audit and legacy partial updates", async () => {
      ingredientId = randomUUID(); const second = randomUUID();
      await ok(editor, `/api/recipes/${recipe.id}`, "PATCH", { expectedVersion: 1, yieldText: "4 personas", preparation: "Mezclar\r\nCocinar", ingredients: [{ id: ingredientId, name: " Harina ", quantity: "½ taza" }, { id: second, name: "Sal", quantity: "a gusto" }] });
      let current = await detail(); assert.equal(current.preparation, "Mezclar\nCocinar"); assert.equal(current.updatedByMemberId, editor.id);
      const noop = await ok(owner, `/api/recipes/${recipe.id}`, "PATCH", { expectedVersion: current.version, ingredients: current.ingredients }); assert.equal(noop.changed, false); assert.equal(noop.idea.version, current.version);
      await ok(owner, `/api/meals/ideas/${recipe.id}`, "PATCH", { title: current.title, note: "Una nota", expectedVersion: current.version });
      current = await detail(); assert.equal(current.ingredients.length, 2); assert.equal(current.yieldText, "4 personas");
      const stale = await request(editor, `/api/recipes/${recipe.id}`, "PATCH", { title: "Stale", expectedVersion: 1 }); assert.equal(stale.body.code, "RECIPE_CONFLICT");
      const { rows: [audit] } = await pool.query("select * from audit_events where entity_id=$1 and action='updated' order by created_at desc limit 1", [recipe.id]);
      assert.equal(audit.before.ingredients.length, 2); assert.equal(audit.after.ingredients.length, 2);
      const race = await Promise.all([request(owner, `/api/recipes/${recipe.id}`, "PATCH", { expectedVersion: current.version, note: "Concurrent A" }), request(editor, `/api/recipes/${recipe.id}`, "PATCH", { expectedVersion: current.version, note: "Concurrent B" })]);
      assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
      const foreign = (await ok(outsider, "/api/recipes", "POST", { title: "Foreign", ingredients: [{ id: randomUUID(), name: "Secret" }] })).idea;
      const foreignDetail = (await ok(outsider, `/api/recipes/${foreign.id}`)).recipe;
      assert.equal((await request(owner, `/api/recipes/${recipe.id}`, "PATCH", { expectedVersion: (await detail()).version, ingredients: foreignDetail.ingredients })).status, 400);
    });
    await t.test("private ETag and calendar confirmation preserve content version and snapshots", async () => {
      const response = await request(owner, `/api/recipes/${recipe.id}`); assert.equal((await request(owner, `/api/recipes/${recipe.id}`, "GET", undefined, { "If-None-Match": response.etag })).status, 304);
      const planner = await ok(owner, "/api/meals/planner"), meal = planner.meals.find(m => m.date === planner.today && m.mealType === "lunch");
      const before = await detail();
      const catalogBeforeMenu = await ok(owner, "/api/recipes?limit=1");
      await ok(owner, "/api/meals/planner", "PUT", { date: planner.today, mealType: "lunch", action: "propose", catalogIdeaId: recipe.id, expectedVersion: meal.version });
      const fresh = await ok(owner, "/api/meals/planner"), currentMeal = fresh.meals.find(m => m.date === planner.today && m.mealType === "lunch"), suggestion = currentMeal.suggestions[0];
      await ok(owner, "/api/meals/planner", "PUT", { date: planner.today, mealType: "lunch", action: "confirm", suggestionId: suggestion.id, menu: 1, expectedVersion: currentMeal.version });
      assert.equal((await request(owner, `/api/recipes?limit=1&cursor=${encodeURIComponent(catalogBeforeMenu.nextCursor)}`)).body.code, "CATALOG_CHANGED");
      assert.equal((await detail()).version, before.version); assert.equal((await detail()).updatedAt, before.updatedAt);
      await ok(editor, `/api/recipes/${recipe.id}`, "PATCH", { expectedVersion: before.version, title: "Caña renombrada" });
      const after = await ok(owner, "/api/meals/planner"); assert.equal(after.meals.find(m => m.date === planner.today && m.mealType === "lunch").plan.menus[0].selection.title, before.title);
    });
    await t.test("hidden recipes require explicit restoration for new calendar uses", async () => {
      let current = await detail();
      assert.equal((await request(editor, `/api/recipes/${recipe.id}`, "PATCH", { action: "archive", expectedVersion: current.version })).status, 403);
      await ok(owner, `/api/recipes/${recipe.id}`, "PATCH", { action: "archive", expectedVersion: current.version }); current = await detail();
      await ok(editor, `/api/recipes/${recipe.id}`, "PATCH", { expectedVersion: current.version, preparation: "Oculta, corregida" });
      const duplicate = await request(owner, "/api/recipes", "POST", { title: "Caña renombrada" }); assert.equal(duplicate.body.code, "DUPLICATE_HIDDEN");
      const planner = await ok(owner, "/api/meals/planner"), breakfast = planner.meals.find(m => m.date === planner.today && m.mealType === "breakfast");
      assert.equal((await request(owner, "/api/meals/planner", "PUT", { date: planner.today, mealType: "breakfast", action: "confirm", catalogIdeaId: recipe.id, menu: 1, expectedVersion: breakfast.version })).status, 400);
      assert.ok((await detail()).archivedAt);
    });
    await t.test("review matches purchased state, preserves it and adds pending independently", async () => {
      listId = (await ok(owner, "/api/shopping", "POST", { name: "Semana" })).id;
      rowId = (await ok(owner, `/api/shopping/${listId}/items`, "POST", { name: "HARINA", quantity: "1 paquete", brand: "Marca" })).id;
      await ok(owner, `/api/shopping/${listId}/items/${rowId}/purchased`, "PUT", { purchased: true });
      command = { recipeId: recipe.id, destination: { listId }, rows: [{ ingredientId, name: "Harina", quantity: "2 paquetes", brand: null, action: "add", itemId: null, observed: [] }] };
      prepared = await ok(owner, "/api/shopping/recipe-transfer", "POST", { ...command, action: "prepare" });
      assert.equal(prepared.observations[0].observed[0].purchased, true); command.rows[0].observed = prepared.observations[0].observed;
      await ok(owner, `/api/shopping/${listId}/items/${rowId}/purchased`, "PUT", { purchased: false });
      const changed = await request(owner, "/api/shopping/recipe-transfer", "POST", { ...command, action: "confirm", token: prepared.token });
      assert.equal(changed.body.code, "REVIEW_CHANGED"); assert.equal(changed.body.observations[0].observed[0].version, command.rows[0].observed[0].version);
      command.rows[0].observed = changed.body.observations[0].observed;
      const sent = await ok(owner, "/api/shopping/recipe-transfer", "POST", { ...command, action: "confirm", token: prepared.token }); assert.equal(sent.added, 1);
      const replay = await ok(owner, "/api/shopping/recipe-transfer", "POST", { rows: command.rows, destination: command.destination, recipeId: command.recipeId, token: prepared.token, action: "confirm" }); assert.deepEqual(replay, sent);
      assert.equal((await request(owner, "/api/shopping/recipe-transfer", "POST", { ...command, rows: [{ ...command.rows[0], quantity: "3 paquetes" }], action: "confirm", token: prepared.token })).body.code, "IDEMPOTENCY_MISMATCH");
      const { rows: [count] } = await pool.query("select count(*)::int as n from shopping_items where list_id=$1", [listId]); assert.equal(count.n, 2);
      assert.equal((await detail()).ingredients[0].quantity, "½ taza");
    });
    await t.test("permission loss, new coincidences and expired operation cannot write", async () => {
      const other = await request(editor, "/api/shopping/recipe-transfer", "POST", { ...command, action: "prepare" }); assert.equal(other.body.code, "LIST_NOT_EDITABLE");
      const next = await ok(owner, "/api/shopping/recipe-transfer", "POST", { ...command, action: "prepare" }); command.rows[0].observed = next.observations[0].observed;
      await ok(owner, `/api/shopping/${listId}/items`, "POST", { name: "Harina" });
      const result = await request(owner, "/api/shopping/recipe-transfer", "POST", { ...command, token: next.token, action: "confirm" }); assert.equal(result.body.code, "REVIEW_CHANGED");
      const expired = issueOperation(secret, owner.familyId, owner.id, Date.now() - OPERATION_TTL - 1);
      assert.equal((await request(owner, "/api/shopping/recipe-transfer", "POST", { ...command, token: expired, action: "confirm" })).body.code, "OPERATION_EXPIRED");
    });
    await t.test("legacy recipe transfer cannot overwrite a structured purchase quantity", async () => {
      const destinationId = (await ok(owner, "/api/shopping", "POST", { name: "Structured recipe test" })).id;
      const spec = { version: 1, kind: "container", amount: "2", container: "package", content: { amount: "500", unit: "g" } };
      const productId = (await ok(owner, `/api/shopping/${destinationId}/items`, "POST", { name: "Harina", quantitySpec: spec })).id;
      const make = quantity => ({ recipeId: recipe.id, destination: { listId: destinationId }, rows: [{ ingredientId, name: "Harina", quantity, brand: "Marca sintética", action: "edit", itemId: productId, observed: [] }] });
      async function send(quantity) {
        const transfer = make(quantity);
        const preview = await ok(owner, "/api/shopping/recipe-transfer", "POST", { ...transfer, action: "prepare" });
        transfer.rows[0].observed = preview.observations[0].observed;
        return request(owner, "/api/shopping/recipe-transfer", "POST", { ...transfer, action: "confirm", token: preview.token });
      }
      assert.equal((await send("Otra cantidad")).status, 409);
      assert.equal((await send(" 2 paquetes de 500 g ")).status, 409, "legacy parsing must not normalize before the compatibility comparison");
      assert.equal((await send("2 paquetes de 500 g")).status, 200);
      const saved = (await pool.query("SELECT quantity,quantity_spec_version,quantity_amount FROM shopping_items WHERE id=$1", [productId])).rows[0];
      assert.equal(saved.quantity, "2 paquetes de 500 g"); assert.equal(saved.quantity_spec_version, 1); assert.equal(saved.quantity_amount, "2.000");
      await pool.query("UPDATE shopping_items SET quantity=' Descripción histórica ',quantity_amount=3 WHERE id=$1", [productId]);
      assert.equal((await send(" Descripción histórica ")).status, 200);
      assert.equal((await pool.query("SELECT quantity FROM shopping_items WHERE id=$1", [productId])).rows[0].quantity, " Descripción histórica ");
    });
    await t.test("concurrent confirmations create exactly one new list and receipts survive row deletion", async () => {
      const nextCommand = { ...command, destination: { newListName: "Nueva" }, rows: [{ ...command.rows[0], observed: [] }] };
      const preview = await ok(owner, "/api/shopping/recipe-transfer", "POST", { ...nextCommand, action: "prepare" });
      const send = () => request(owner, "/api/shopping/recipe-transfer", "POST", { ...nextCommand, action: "confirm", token: preview.token });
      const results = await Promise.all([send(), send()]); assert.deepEqual(results[0].body, results[1].body); assert.equal(results[0].status, 200);
      const { rows: [item] } = await pool.query("select id, version from shopping_items where list_id=$1", [results[0].body.listId]);
      await ok(owner, `/api/shopping/${results[0].body.listId}/items/${item.id}`, "DELETE", { expectedVersion: item.version });
      assert.equal((await detail()).ingredients.length, 2); assert.deepEqual((await send()).body, results[0].body);
    });
    await t.test("editing a purchased match retains its state and keep leaves content unchanged", async () => {
      await ok(owner, `/api/shopping/${listId}/items/${rowId}/purchased`, "PUT", { purchased: true });
      const editing = { ...command, rows: [{ ...command.rows[0], action: "edit", itemId: rowId, quantity: "3 paquetes" }] };
      const preview = await ok(owner, "/api/shopping/recipe-transfer", "POST", { ...editing, action: "prepare" }); editing.rows[0].observed = preview.observations[0].observed;
      const saved = await ok(owner, "/api/shopping/recipe-transfer", "POST", { ...editing, action: "confirm", token: preview.token }); assert.equal(saved.edited, 1);
      const item = (await pool.query("select purchased, quantity from shopping_items where id=$1", [rowId])).rows[0]; assert.equal(item.purchased, true); assert.equal(item.quantity, "3 paquetes");
      const keeping = { ...editing, rows: [{ ...editing.rows[0], action: "keep", quantity: "No debe cambiar" }] };
      const keepPreview = await ok(owner, "/api/shopping/recipe-transfer", "POST", { ...keeping, action: "prepare" }); keeping.rows[0].observed = keepPreview.observations[0].observed;
      assert.equal((await ok(owner, "/api/shopping/recipe-transfer", "POST", { ...keeping, token: keepPreview.token, action: "confirm" })).edited, 0);
      assert.equal((await pool.query("select quantity from shopping_items where id=$1", [rowId])).rows[0].quantity, "3 paquetes");
    });
    await t.test("failure during a batch rolls back new list, prior row, audit and receipt; same operation can retry", async () => {
      const current = await detail(), functionName = `recipes_fail_${randomUUID().replaceAll("-", "")}`;
      const marker = `Forced-${functionName}`;
      const batch = { recipeId: recipe.id, destination: { newListName: marker }, rows: current.ingredients.map((ingredient, index) => ({ ingredientId: ingredient.id, name: index ? marker : "Valid first row", brand: null, quantity: null, action: "add", itemId: null, observed: [] })) };
      const preview = await ok(owner, "/api/shopping/recipe-transfer", "POST", { ...batch, action: "prepare" });
      await pool.query(`CREATE FUNCTION ${functionName}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.name = '${marker}' THEN RAISE EXCEPTION 'fixture failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER ${functionName} BEFORE INSERT ON shopping_items FOR EACH ROW EXECUTE FUNCTION ${functionName}()`);
      try {
        assert.equal((await request(owner, "/api/shopping/recipe-transfer", "POST", { ...batch, action: "confirm", token: preview.token })).status, 500);
        assert.equal((await pool.query("select count(*)::int as n from shopping_lists where family_id=$1 and name=$2", [owner.familyId, marker])).rows[0].n, 0);
      } finally { await pool.query(`DROP TRIGGER ${functionName} ON shopping_items; DROP FUNCTION ${functionName}()`); }
      assert.equal((await ok(owner, "/api/shopping/recipe-transfer", "POST", { ...batch, action: "confirm", token: preview.token })).added, 2);
    });
    await t.test("revoked list permission is revalidated after preparation", async () => {
      let list = (await ok(owner, "/api/shopping")).lists.find(l => l.id === listId);
      await ok(owner, `/api/shopping/${listId}/editors`, "PUT", { expectedVersion: list.version, memberIds: [editor.id] });
      const preview = await ok(editor, "/api/shopping/recipe-transfer", "POST", { ...command, action: "prepare" });
      const reviewed = { ...command, rows: [{ ...command.rows[0], observed: preview.observations[0].observed }] };
      list = (await ok(owner, "/api/shopping")).lists.find(l => l.id === listId);
      await ok(owner, `/api/shopping/${listId}/editors`, "PUT", { expectedVersion: list.version, memberIds: [] });
      assert.equal((await request(editor, "/api/shopping/recipe-transfer", "POST", { ...reviewed, action: "confirm", token: preview.token })).body.code, "LIST_NOT_EDITABLE");
    });
    await t.test("revoked device cannot receive a cached detail", async () => {
      const previous = await request(editor, `/api/recipes/${recipe.id}`);
      await pool.query("update member_devices set revoked_at=now() where member_id=$1", [editor.id]);
      assert.equal((await request(editor, `/api/recipes/${recipe.id}`, "GET", undefined, { "If-None-Match": previous.etag })).status, 403);
    });
  } finally {
    server.kill("SIGTERM");
    for (const familyId of familyIds) {
      for (const table of ["meal_daily_plans", "meal_groups", "meal_selections", "meal_suggestions"]) await pool.query(`delete from ${table} where slot_id in(select id from meal_slots where family_id=$1)`, [familyId]);
      await pool.query("delete from recipe_shopping_operations where family_id=$1", [familyId]);
      await pool.query("delete from shopping_lists where family_id=$1", [familyId]);
      await pool.query("delete from families where id=$1", [familyId]);
    }
    if (users.length) await pool.query('delete from "user" where id=any($1::text[])', [users]); await pool.end();
  }
});
