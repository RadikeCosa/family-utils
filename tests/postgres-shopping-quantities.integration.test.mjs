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
test("quantity migration preserves legacy data, accepts legacy SQL and guards structured text", { skip: !connectionString && "requires isolated PostgreSQL", timeout: 60000 }, async () => {
  const source = new URL(connectionString);
  assert.ok(["127.0.0.1", "localhost"].includes(source.hostname)); assert.equal(source.pathname, "/champions_test");
  const admin = new pg.Pool({ connectionString }), name = `shopping_upgrade_${randomUUID().replaceAll("-", "")}`;
  const folder = await mkdtemp(join(tmpdir(), "shopping-upgrade-")); let pool;
  try {
    assert.equal((await admin.query("SHOW server_version_num")).rows[0].server_version_num.slice(0, 2), "18");
    await admin.query(`CREATE DATABASE "${name}"`);
    source.pathname = `/${name}`; pool = new pg.Pool({ connectionString: source.toString() });
    const journal = JSON.parse(await readFile("drizzle/meta/_journal.json", "utf8")); await mkdir(join(folder, "meta"));
    async function through(tag) {
      const index = journal.entries.findIndex(entry => entry.tag === tag); assert.ok(index >= 0);
      const entries = journal.entries.slice(0, index + 1);
      await writeFile(join(folder, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
      for (const entry of entries) await writeFile(join(folder, `${entry.tag}.sql`), await readFile(`drizzle/${entry.tag}.sql`));
      await migrate(drizzle(pool), { migrationsFolder: folder });
    }
    const index = journal.entries.findIndex(entry => entry.tag === "0072_shopping_quantities");
    await through(journal.entries[index - 1].tag);
    const f = (await pool.query("INSERT INTO families(name) VALUES('Synthetic upgrade') RETURNING id")).rows[0].id;
    const m = (await pool.query("INSERT INTO members(family_id,name) VALUES($1,'Cook') RETURNING id", [f])).rows[0].id;
    const l = (await pool.query("INSERT INTO shopping_lists(family_id,name,created_by_member_id,owner_member_id) VALUES($1,'Synthetic',$2,$2) RETURNING id", [f, m])).rows[0].id;
    const before = (await pool.query("INSERT INTO shopping_items(list_id,name,quantity,updated_by_member_id) VALUES($1,'Flour','½ taza',$2) RETURNING *", [l, m])).rows[0];
    await through("0072_shopping_quantities");
    const after = (await pool.query("SELECT * FROM shopping_items WHERE id=$1", [before.id])).rows[0];
    for (const key of Object.keys(before)) assert.deepEqual(after[key], before[key], key);
    for (const key of Object.keys(after).filter(key => !(key in before))) assert.equal(after[key], null, key);
    // Statements emitted by the previous application omit every new column.
    await pool.query("UPDATE shopping_items SET quantity='1 taza', brand='Test' WHERE id=$1", [before.id]);
    const structured = (await pool.query("INSERT INTO shopping_items(list_id,name,quantity,updated_by_member_id,quantity_spec_version,quantity_kind,quantity_amount,quantity_unit) VALUES($1,'Milk','Saved historical format',$2,1,'measure',1,'litre') RETURNING id", [l, m])).rows[0].id;
    await pool.query("UPDATE shopping_items SET brand='Other',quantity='Saved historical format',purchased=true WHERE id=$1", [structured]);
    assert.equal((await pool.query("SELECT quantity_amount FROM shopping_items WHERE id=$1", [structured])).rows[0].quantity_amount, "1.000");
    await assert.rejects(pool.query("UPDATE shopping_items SET quantity='2 litros' WHERE id=$1", [structured]), /SHOPPING_QUANTITY_CONFLICT/);
    await pool.query("UPDATE shopping_items SET quantity='2 litros',quantity_amount=2 WHERE id=$1", [structured]);
    for (const assignment of ["quantity_amount=0", "quantity_amount=-1", "quantity_amount='NaN'", "quantity_unit=NULL", "quantity_kind=NULL", "quantity_spec_version=2", "quantity_content_unit='g'", "quantity_amount='Infinity'"]) {
      await assert.rejects(pool.query(`UPDATE shopping_items SET ${assignment} WHERE id=$1`, [structured]));
    }
    await pool.query("UPDATE shopping_items SET quantity='jar de 450 g',quantity_kind='container',quantity_unit=NULL,quantity_amount=NULL,quantity_container='jar',quantity_content_amount=450,quantity_content_unit='g' WHERE id=$1", [structured]);
    await assert.rejects(pool.query("UPDATE shopping_items SET quantity_container='bulk' WHERE id=$1", [structured]));
    await assert.rejects(pool.query("UPDATE shopping_items SET quantity_content_unit='unit',quantity_content_amount=1.5 WHERE id=$1", [structured]));
    const snapshot = (await pool.query("SELECT * FROM shopping_items ORDER BY id")).rows;
    await through("0072_shopping_quantities");
    assert.deepEqual((await pool.query("SELECT * FROM shopping_items ORDER BY id")).rows, snapshot);
    await pool.query("UPDATE shopping_items SET quantity='a gusto',quantity_spec_version=NULL,quantity_kind=NULL,quantity_amount=NULL,quantity_unit=NULL,quantity_container=NULL,quantity_content_amount=NULL,quantity_content_unit=NULL WHERE id=$1", [structured]);
  } finally {
    await pool?.end(); await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`); await admin.end(); await rm(folder, { recursive: true, force: true });
  }
});
