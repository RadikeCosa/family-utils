import { getPool } from "@/db";
import { SPORTS_UUID } from "@/lib/sports/rules";
import { resultsTemplate } from "@/lib/sports/results-server";
import { getMemberContext } from "@/lib/auth/context";
import { sportsFeatures } from "@/lib/sports/config";
import { agendaExample, singleUfcCardExample, singleRiverExample } from "@/lib/sports/templates";
import { importUfcOdds, ufcOddsTemplate } from "@/lib/sports/ufc-odds-server";
export async function GET(request: Request) {
  if (!sportsFeatures().agenda && !(process.env.SPORTS_ENABLED === "true" && new URL(request.url).searchParams.get("kind") === "ufc-card"))
    return Response.json({ error: "No encontrado." }, { status: 404 });
  if (new URL(request.url).searchParams.get("kind") === "results")
    return resultsTemplate(request);
  if (new URL(request.url).searchParams.get("kind") === "odds")
    return ufcOddsTemplate(request);
  const actor = await getMemberContext(request.headers);
  if (!actor || actor.role !== "administrator")
    return Response.json({ error: "Solo administración." }, { status: 403 });
  const params = new URL(request.url).searchParams;
  const eventId = params.get("event");
  const kind = params.get("kind");
  if (eventId && (kind === "river-match" || kind === "ufc-card")) {
    if (!SPORTS_UUID.test(eventId)) return Response.json({ error: "Evento inválido." }, { status: 400 });
    const row = (await getPool().query("SELECT *,event_date::text AS day FROM sports_events WHERE id=$1 AND family_id=$2 AND hidden=false AND ((kind='football_match' AND football_category='river' AND $3='river-match') OR (kind='ufc_card' AND $3='ufc-card'))", [eventId,actor.familyId,kind])).rows[0];
    if (!row) return Response.json({ error: "Evento no disponible." }, { status: 404 });
    const now = new Date().toISOString();
    const local = (value: Date | null) => value ? {
      date: new Intl.DateTimeFormat("en-CA", { timeZone:"America/Argentina/Buenos_Aires", year:"numeric", month:"2-digit", day:"2-digit" }).format(value),
      time: new Intl.DateTimeFormat("en-GB", { timeZone:"America/Argentina/Buenos_Aires", hour:"2-digit", minute:"2-digit", hourCycle:"h23" }).format(value)
    } : null;
    const source = row.automatic_data?.source ?? { primary: kind === "ufc-card" ? "https://www.ufc.com/events" : "https://www.espn.com", checkedAt: now };
    let event: Record<string, unknown>;
    if (kind === "river-match") {
      event = { kind:"football_match", sourceProvider:"espn", externalReference:row.external_reference ?? "", source, title:row.title, competition:row.competition, firstParticipant:row.first_participant, secondParticipant:row.second_participant, eventDate:row.day, startTime:local(row.starts_at)?.time ?? null, venue:row.venue, channel:row.channel, status:"scheduled" };
    } else {
      const fights = (await getPool().query(`SELECT first_fighter AS "firstFighter",second_fighter AS "secondFighter",bout_block AS "boutBlock",is_main_event AS "isMainEvent" FROM sports_fights WHERE family_id=$1 AND event_id=$2 AND removed_at IS NULL ORDER BY bout_order,id`, [actor.familyId,eventId])).rows;
      const early = local(row.early_preliminaries_starts_at), prelim = local(row.preliminary_starts_at), main = local(row.main_card_starts_at);
      event = { kind:"ufc_card", sourceProvider:"ufc_official", externalReference:row.external_reference ?? "", title:row.title, eventDate:row.day, venue:row.venue, city:row.city, country:row.country, eventType:row.event_type, earlyPreliminariesDate:early?.date, earlyPreliminariesTime:early?.time, preliminaryDate:prelim?.date, preliminaryTime:prelim?.time, mainCardDate:main?.date, mainCardTime:main?.time, fights, source:{...source, validation:{officialCardComplete:false, officialFightCount:fights.length}} };
    }
    return Response.json({schemaVersion:1, importMode:kind === "river-match" ? "single_river_match" : "single_ufc_card", status:"example", checkedAt:now, timezone:"America/Argentina/Buenos_Aires",event}, {headers:{"Cache-Control":"no-store"}});
  }
  return Response.json(new URL(request.url).searchParams.get("kind") === "river-match" ? singleRiverExample() : new URL(request.url).searchParams.get("kind") === "ufc-card" ? singleUfcCardExample() : agendaExample(), {
    headers: { "Cache-Control": "no-store" },
  });
}
export async function POST(request: Request) {
  return importUfcOdds(request);
}
