import { getPool } from "@/db";
import { getMemberContext } from "@/lib/auth/context";
import { dayInZone } from "@/lib/calendar/civil";
import { validDay, validMinutes, type ReadingDay } from "./rules";

export async function readingHandler(request: Request) {
  const actor = await getMemberContext(request.headers);
  if (!actor) return Response.json({ error: "Iniciá sesión." }, { status: 401 });
  const today = dayInZone(new Date(), actor.familyTimeZone);
  const pool = getPool();
  if (request.method === "GET") {
    const { rows } = await pool.query(`SELECT m.id, m.name, coalesce(r.book,'') AS book, coalesce(r.books,'[]'::jsonb) AS books, coalesce(r.version,0) AS version
      FROM members m LEFT JOIN reading_profiles r ON r.member_id=m.id AND r.family_id=m.family_id
      WHERE m.family_id=$1 AND m.archived_at IS NULL ORDER BY m.name`, [actor.familyId]);
    const { rows: entries } = await pool.query(`SELECT member_id, day::text AS date, minutes, book, version FROM reading_days WHERE family_id=$1 ORDER BY day`, [actor.familyId]);
    const readers = rows.map(r => ({ memberId: r.id, name: r.name, book: r.book, books: r.books, version: r.version,
      days: entries.filter(e => e.member_id === r.id).map(({ date, minutes, book, version }): ReadingDay => ({ date, minutes, book, version })) }));
    return Response.json({ scope: `family-navigation:v1:${actor.familyId}:${actor.memberId}`, memberId: actor.memberId, today, timeZone: actor.familyTimeZone, readers }, { headers: { "Cache-Control": "no-store" } });
  }
  let body;
  try { body = await request.json(); } catch { return Response.json({ error: "Solicitud inválida." }, { status: 400 }); }
  if (body?.scope !== `family-navigation:v1:${actor.familyId}:${actor.memberId}`) return Response.json({ error: "Perfil distinto." }, { status: 403 });
  if (!body || typeof body !== "object" || !Number.isInteger(body.version) || body.version < 0)
    return Response.json({ error: "Solicitud inválida." }, { status: 400 });
  const book = typeof body.book === "string" ? body.book.trim() : null;
  if (book === null || book.length > 200) return Response.json({ error: "Libro inválido." }, { status: 400 });
  let result;
  if (body.kind === "library") {
    const books = body.books;
    if (!Array.isArray(books) || books.length > 200 || books.some(b => !b || typeof b.title !== "string" || !b.title.trim() || b.title.length > 200 || typeof b.finished !== "boolean")
      || new Set(books.map(b => b.title.trim())).size !== books.length || (book && !books.some(b => b.title === book && !b.finished)))
      return Response.json({ error: "Biblioteca inválida." }, { status: 400 });
    const args = [actor.familyId, actor.memberId, book, JSON.stringify(books)];
    result = body.version === 0
      ? await pool.query(`INSERT INTO reading_profiles(family_id,member_id,book,books,version) VALUES($1,$2,$3,$4::jsonb,1) ON CONFLICT(member_id) DO NOTHING RETURNING version`, args)
      : await pool.query(`UPDATE reading_profiles SET book=$3,books=$4::jsonb,version=version+1 WHERE family_id=$1 AND member_id=$2 AND version=$5 RETURNING version`, [...args, body.version]);
  } else if (body.kind === "book") {
    result = body.version === 0
      ? await pool.query(`INSERT INTO reading_profiles(family_id,member_id,book,version) VALUES($1,$2,$3,1) ON CONFLICT(member_id) DO NOTHING RETURNING version`, [actor.familyId, actor.memberId, book])
      : await pool.query(`UPDATE reading_profiles SET book=$3,version=version+1 WHERE family_id=$1 AND member_id=$2 AND version=$4 RETURNING version`, [actor.familyId, actor.memberId, book, body.version]);
  } else if (body.kind === "day" && validDay(body.date, today) && (body.minutes === 0 || (validMinutes(body.minutes) && !!book))) {
    const args = [actor.familyId, actor.memberId, body.date, body.minutes, book];
    result = body.version === 0
      ? await pool.query(`INSERT INTO reading_days(family_id,member_id,day,minutes,book,version) VALUES($1,$2,$3,$4,$5,1) ON CONFLICT(member_id,day) DO NOTHING RETURNING version`, args)
      : await pool.query(`UPDATE reading_days SET minutes=$4,book=$5,version=version+1 WHERE family_id=$1 AND member_id=$2 AND day=$3 AND version=$6 RETURNING version`, [...args, body.version]);
  } else return Response.json({ error: "Registro inválido." }, { status: 400 });
  if (!result.rowCount) return Response.json({ error: "El registro cambió en otro dispositivo." }, { status: 409 });
  return Response.json({ version: result.rows[0].version });
}
