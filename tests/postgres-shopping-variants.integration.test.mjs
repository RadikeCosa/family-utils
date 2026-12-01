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
test("variant migration preserves existing purchases and enforces normalized identity and family FK", { skip: !connectionString && "requires isolated PostgreSQL", timeout: 60000 }, async () => {
  const source = new URL(connectionString);
  assert.ok(["127.0.0.1", "localhost"].includes(source.hostname)); assert.equal(source.pathname, "/champions_test");
  const admin = new pg.Pool({ connectionString }), name = `variants_upgrade_${randomUUID().replaceAll("-", "")}`;
  const folder = await mkdtemp(join(tmpdir(), "variants-upgrade-")); let pool;
  try {
    await admin.query(`CREATE DATABASE "${name}"`); source.pathname = `/${name}`; pool = new pg.Pool({ connectionString: source.toString() });
    const journal = JSON.parse(await readFile("drizzle/meta/_journal.json", "utf8")); await mkdir(join(folder, "meta"));
    async function through(tag) {
      const index = journal.entries.findIndex(entry => entry.tag === tag); assert.ok(index >= 0);
      const entries = journal.entries.slice(0, index + 1); await writeFile(join(folder, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
      for (const entry of entries) await writeFile(join(folder, `${entry.tag}.sql`), await readFile(`drizzle/${entry.tag}.sql`));
      await migrate(drizzle(pool), { migrationsFolder: folder });
    }
    await through("0072_shopping_quantities");
    const family = (await pool.query("INSERT INTO families(name) VALUES('Synthetic variants') RETURNING id")).rows[0].id;
    const member = (await pool.query("INSERT INTO members(family_id,name) VALUES($1,'Alex') RETURNING id", [family])).rows[0].id;
    const list = (await pool.query("INSERT INTO shopping_lists(family_id,name,created_by_member_id,owner_member_id) VALUES($1,'Synthetic list',$2,$2) RETURNING id", [family, member])).rows[0].id;
    const item = (await pool.query("INSERT INTO shopping_items(list_id,name,brand,quantity,purchased,quantity_spec_version,quantity_kind,quantity_container,quantity_amount,updated_by_member_id) VALUES($1,'Caña integral','Marca','3 paquetes',true,1,'container','package',3,$2) RETURNING *", [list, member])).rows[0];
    await pool.query("INSERT INTO shopping_suggestions(family_id,name,normalized_name,hidden) VALUES($1,'Caña integral','ignored by trigger',true)", [family]);
    const suggestion = (await pool.query("SELECT * FROM shopping_suggestions WHERE family_id=$1", [family])).rows[0];
    await through("0073_shopping_variants");
    assert.deepEqual((await pool.query("SELECT * FROM shopping_items WHERE id=$1", [item.id])).rows[0], item);
    assert.deepEqual((await pool.query("SELECT * FROM shopping_suggestions WHERE family_id=$1", [family])).rows[0], suggestion);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM shopping_variants")).rows[0].n, 0, "no learning from historical purchases");
    const insert = (brand, amount, unit, product = " CAÑA  integral ") => pool.query("INSERT INTO shopping_variants(family_id,name,brand,container,content_amount,content_unit) VALUES($1,$2,$3,'package',$4,$5) ON CONFLICT DO NOTHING RETURNING *", [family, product, brand, amount, unit]);
    const concurrent = await Promise.all([insert(" MÁRCA  Ñ ", "500.000", "g"), insert("marca n", "500", "g", "Caña integral")]);
    assert.equal(concurrent.reduce((total, result) => total + result.rowCount, 0), 1);
    const variant = concurrent.flatMap(result => result.rows)[0];
    assert.equal(variant.normalized_name, "cana integral"); assert.equal(variant.normalized_brand, "marca n");
    await pool.query("UPDATE shopping_variants SET hidden=true,version=version+1 WHERE id=$1", [variant.id]);
    assert.equal((await insert("MARCA Ñ", "500.0", "g")).rowCount, 0);
    assert.equal((await pool.query("SELECT hidden FROM shopping_variants WHERE id=$1", [variant.id])).rows[0].hidden, true);
    assert.equal((await insert(null, null, null)).rowCount, 1);
    assert.equal((await insert("   ", null, null)).rowCount, 0, "null and empty brand share an identity");
    assert.equal((await insert("Otra", "1000", "g")).rowCount, 1);
    assert.equal((await insert("Otra", "1", "kg")).rowCount, 1, "units are not converted");
    for (const [amount, unit] of [["0", "g"], ["NaN", "g"], ["Infinity", "g"], ["1.5", "unit"], [null, "g"], ["5", null]]) await assert.rejects(insert("Invalid", amount, unit));
    const other = (await pool.query("INSERT INTO families(name) VALUES('Other family') RETURNING id")).rows[0].id;
    await assert.rejects(pool.query("INSERT INTO shopping_variants(family_id,name,container) VALUES($1,'Caña integral','jar')", [other]), /foreign key/);
    const before = (await pool.query("SELECT * FROM shopping_variants ORDER BY id")).rows;
    await through("0073_shopping_variants");
    assert.deepEqual((await pool.query("SELECT * FROM shopping_variants ORDER BY id")).rows, before);
  } finally {
    await pool?.end(); await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`); await admin.end(); await rm(folder, { recursive: true, force: true });
  }
});
