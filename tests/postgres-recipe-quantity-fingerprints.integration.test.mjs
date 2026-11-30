import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
const connectionString = process.env.FAMILY_UTILS_TEST_DATABASE_URL;
if (process.env.CI && !connectionString) throw new Error("Isolated PostgreSQL required");
test("receipt migration preserves v1 hashes/results and defaults for old writers while accepting v2", { skip: !connectionString && "requires isolated PostgreSQL", timeout: 60000 }, async () => {
  const url = new URL(connectionString); assert.ok(["127.0.0.1", "localhost"].includes(url.hostname)); assert.equal(url.pathname, "/champions_test");
  const admin = new pg.Pool({ connectionString }), name = `fingerprints_upgrade_${randomUUID().replaceAll("-", "")}`;
  const folder = await mkdtemp(join(tmpdir(), "fingerprints-upgrade-")); let pool;
  try {
    await admin.query(`CREATE DATABASE "${name}"`); url.pathname = `/${name}`; pool = new pg.Pool({ connectionString: url.toString() });
    const journal = JSON.parse(await readFile("drizzle/meta/_journal.json", "utf8")); await mkdir(join(folder, "meta"));
    async function through(tag) {
      const index = journal.entries.findIndex(entry => entry.tag === tag); assert.ok(index >= 0);
      const entries = journal.entries.slice(0, index + 1); await writeFile(join(folder, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
      for (const entry of entries) await writeFile(join(folder, `${entry.tag}.sql`), await readFile(`drizzle/${entry.tag}.sql`));
      await migrate(drizzle(pool), { migrationsFolder: folder });
    }
    await through("0073_shopping_variants");
    const family = (await pool.query("INSERT INTO families(name) VALUES('Synthetic receipt family') RETURNING id")).rows[0].id;
    const member = (await pool.query("INSERT INTO members(family_id,name) VALUES($1,'Alex') RETURNING id", [family])).rows[0].id;
    const list = (await pool.query("INSERT INTO shopping_lists(family_id,name,created_by_member_id,owner_member_id) VALUES($1,'Synthetic list',$2,$2) RETURNING id", [family, member])).rows[0].id;
    const operation = randomUUID(), hash = 'a'.repeat(64), result = { listId: list, added: 1, edited: 0 };
    const insert = id => pool.query("INSERT INTO recipe_shopping_operations(family_id,operation_id,member_id,list_id,fingerprint,result,expires_at) VALUES($1,$2,$3,$4,$5,$6,now()+interval '1 day') RETURNING *", [family, id, member, list, hash, result]);
    const before = (await insert(operation)).rows[0];
    await through("0074_recipe_quantity_fingerprints");
    const after = (await pool.query("SELECT * FROM recipe_shopping_operations WHERE operation_id=$1", [operation])).rows[0];
    assert.equal(after.fingerprint_version, 1); delete after.fingerprint_version; assert.deepEqual(after, before);
    const oldWriter = (await insert(randomUUID())).rows[0]; assert.equal(oldWriter.fingerprint_version, 1);
    await pool.query("UPDATE recipe_shopping_operations SET fingerprint_version=2 WHERE operation_id=$1", [oldWriter.operation_id]);
    await assert.rejects(pool.query("UPDATE recipe_shopping_operations SET fingerprint_version=3 WHERE operation_id=$1", [oldWriter.operation_id]), { code: "23514" });
    await through("0074_recipe_quantity_fingerprints");
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM recipe_shopping_operations")).rows[0].n, 2);
  } finally { await pool?.end(); await admin.query(`DROP DATABASE IF EXISTS "${name}"`); await admin.end(); await rm(folder, { recursive: true, force: true }); }
});
