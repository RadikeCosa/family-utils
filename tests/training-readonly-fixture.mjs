import pg from "pg";
import { randomUUID } from "node:crypto";
import { diaryDatabase, diaryServer, diaryProfile, diaryCall } from "./training-diary-fixture.mjs";

export async function trainingReadonlyFixture({ timerStorage = false, timerDiary = false } = {}) {
  const prepared = process.env.FAMILY_UTILS_TRAINING_FAST_DATABASE_URL;
  if (prepared) {
    const url = new URL(prepared);
    if (!["localhost", "127.0.0.1"].includes(url.hostname) || !/^\/diary_[a-f0-9]+_test$/.test(url.pathname) || url.search || url.hash) throw new Error("Se requiere la base local aislada preparada por el ejecutor");
  }
  const owned = prepared ? null : await diaryDatabase();
  const pool = owned?.pool ?? new pg.Pool({ connectionString: prepared });
  let server;
  try {
    server = await diaryServer(prepared ?? owned.url, true, true, false, true, false, false, {
      TRAINING_TIMER_NODE_STORAGE_ENABLED: String(timerStorage), TRAINING_TIMER_DIARY_ENABLED: String(timerDiary),
    });
    await pool.query("SELECT public.training_diary_transition()");
    const profile = await diaryProfile(server, "Integrante de prueba", pool);
    const context = await diaryCall(server, profile, "entries");
    if (context.status !== 200) throw new Error("No se pudo consultar el diario autenticado");
    const today = context.body.today;
    const created = await diaryCall(server, profile, "entries", "POST", { input: { date: today, kind: "training", plan: null, result: { title: "Actividad ficticia", text: "Caminata de prueba", durationSeconds: 600 }, disposition: "open", sourceRoutineId: null }, operationKey: randomUUID() });
    if (created.status !== 201) throw new Error("No se pudo preparar la actividad ficticia");
    return {
      server, pool, profile, today, entryId: created.body.item.id,
      cookies: profile.cookie.split("; ").map(item => { const [name, ...parts] = item.split("="); return { name, value: parts.join("="), url: server.origin }; }),
      async snapshot() {
        const result = {};
        for (const table of ["training_entries", "training_diary_revisions", "training_diary_operations", "training_routines", "training_sessions", "audit_events"]) {
          const { rows } = await pool.query(`SELECT md5(coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text)::text,'')) AS fingerprint FROM ${table} t WHERE family_id=$1`, [profile.familyId]);
          result[table] = rows[0].fingerprint;
        }
        return result;
      },
      async close() { await server.close(); if (owned) await owned.close(); else await pool.end(); },
    };
  } catch (error) {
    await server?.close();
    if (owned) await owned.close(); else await pool.end();
    throw error;
  }
}
