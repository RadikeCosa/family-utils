import { footballEventInput, isRiverMatch, isSportsDate, sportsNowDay, ufcCardInput, type FootballEventInput, type UfcCardInput } from "./rules.ts";

export type CuratedProvider = "espn" | "ufc_official";
export type CuratedSource = {
  primary: string;
  checkedAt: string;
  [key: string]: unknown;
};
export type CuratedFootballEvent = { kind: "football_match"; sourceProvider: "espn"; externalReference: string; source: CuratedSource; payload: FootballEventInput };
export type CuratedUfcEvent = { kind: "ufc_card"; sourceProvider: "ufc_official"; externalReference: string; source: CuratedSource; payload: UfcCardInput; location: Record<string, string | null> };
export type CuratedEvent = CuratedFootballEvent | CuratedUfcEvent;
export type SportsCuratedBundle = {
  schemaVersion: 1;
  status: string;
  checkedAt: string;
  timezone: "America/Argentina/Buenos_Aires";
  curation: {
    completeHorizon: {
      river: { from: string; through: string; complete: boolean };
      ufc: { from: string; through: string; complete: boolean };
    };
  };
  events: CuratedEvent[];
};

const allowedHosts = new Set(["www.ligaprofesional.ar", "ligaprofesional.ar", "belgrano.com.ar", "www.belgrano.com.ar", "www.ufc.com", "ufc.com", "site.api.espn.com", "www.espn.com"]);

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function safeSourceUrl(value: unknown) {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && allowedHosts.has(url.hostname);
  } catch {
    return false;
  }
}

function validInstant(value: unknown, now: Date) {
  if (typeof value !== "string") return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && parsed <= now.getTime() + 10 * 60_000 && parsed >= now.getTime() - 30 * 86400_000;
}

function validCoverage(value: unknown, today: string): value is { from: string; through: string; complete: boolean } {
  if (!record(value) || typeof value.from !== "string" || typeof value.through !== "string" || value.complete !== true) return false;
  return isSportsDate(value.from) && isSportsDate(value.through) && value.from <= today && value.through >= today && value.from <= value.through;
}

function pairKey(first: string, second: string) {
  return [first, second].map(name => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "")).sort().join("|");
}

export type SingleRiverImport = {
  schemaVersion: 1; importMode: "single_river_match"; status: string; checkedAt: string;
  timezone: "America/Argentina/Buenos_Aires"; event: CuratedFootballEvent;
};

export function parseSingleRiverImport(value: unknown, now = new Date()): { ok: true; bundle: SingleRiverImport } | { ok: false; error: string } {
  const invalid = () => ({ ok: false as const, error: "El archivo no tiene un formato válido para un partido de River." });
  if (!record(value) || value.schemaVersion !== 1 || value.importMode !== "single_river_match" ||
      value.timezone !== "America/Argentina/Buenos_Aires" || !validInstant(value.checkedAt, now) ||
      !["curated", "example"].includes(String(value.status)) || !record(value.event) ||
      Object.hasOwn(value, "events") || Object.hasOwn(value, "curation")) return invalid();
  const raw = value.event;
  if (raw.kind !== "football_match" || (raw.footballCategory != null && raw.footballCategory !== "river") ||
      raw.sourceProvider !== "espn" || typeof raw.externalReference !== "string" || !/^\d{1,40}$/.test(raw.externalReference) ||
      !record(raw.source) || !safeSourceUrl(raw.source.primary) || !validInstant(raw.source.checkedAt, now)) return invalid();
  const payload = footballEventInput(raw);
  if (!payload || !isRiverMatch(payload.firstParticipant, payload.secondParticipant) || !payload.eventDate || payload.status !== "scheduled") return invalid();
  return { ok: true, bundle: { schemaVersion: 1, importMode: "single_river_match", status: String(value.status),
    checkedAt: String(value.checkedAt), timezone: "America/Argentina/Buenos_Aires",
    event: { kind: "football_match", sourceProvider: "espn", externalReference: raw.externalReference,
      source: raw.source as CuratedSource, payload } } };
}

export type SingleUfcCardImport = {
  schemaVersion: 1;
  importMode: "single_ufc_card";
  status: string;
  checkedAt: string;
  timezone: "America/Argentina/Buenos_Aires";
  event: CuratedUfcEvent;
};

function parseCuratedUfcEvent(raw: Record<string, unknown>, now: Date): CuratedUfcEvent | null {
  const externalReference = typeof raw.externalReference === "string" ? raw.externalReference.trim() : "";
  if (raw.kind !== "ufc_card" || !record(raw.source) || !safeSourceUrl(raw.source.primary) || !validInstant(raw.source.checkedAt, now)) return null;
  if (raw.sourceProvider !== "ufc_official" || !/^[a-z0-9-]{1,160}$/.test(externalReference)) return null;
  const payload = ufcCardInput(raw);
  if (!payload || !record(raw.source.validation) || raw.source.validation.officialCardComplete !== true || raw.source.validation.officialFightCount !== payload.fights.length) return null;
  const pairs = new Set<string>();
  for (const fight of payload.fights) {
    const key = pairKey(fight.firstFighter, fight.secondFighter);
    if (pairs.has(key)) return null;
    pairs.add(key);
  }
  const location: Record<string, string | null> = {};
  for (const field of ["venue", "city", "country", "eventType"]) {
    if (!Object.hasOwn(raw, field)) continue;
    const value = raw[field];
    if (value !== null && (typeof value !== "string" || !value.trim() || value.length > (field === "venue" ? 200 : 160))) return null;
    if (field === "eventType" && value !== null && !["numerado", "fight_night", "otro"].includes(String(value))) return null;
    location[field] = typeof value === "string" ? value.trim() : null;
  }
  return { kind: "ufc_card", sourceProvider: "ufc_official", externalReference, source: raw.source as CuratedSource, payload, location };
}

export function parseSingleUfcCardImport(value: unknown, now = new Date()): { ok: true; bundle: SingleUfcCardImport } | { ok: false; error: string } {
  const invalid = () => ({ ok: false as const, error: "El archivo no tiene un formato válido para importar una cartelera UFC." });
  if (!record(value) || value.schemaVersion !== 1 || value.importMode !== "single_ufc_card" || value.timezone !== "America/Argentina/Buenos_Aires" || !validInstant(value.checkedAt, now) || !["curated", "example"].includes(String(value.status)) || !record(value.event) || Object.hasOwn(value, "events") || Object.hasOwn(value, "curation")) return invalid();
  const event = parseCuratedUfcEvent(value.event, now);
  if (!event) return invalid();
  return { ok: true, bundle: { schemaVersion: 1, importMode: "single_ufc_card", status: String(value.status), checkedAt: String(value.checkedAt), timezone: "America/Argentina/Buenos_Aires", event } };
}

export type UfcCardChanges = {
  title: string;
  eventDate: string;
  action: "inserted" | "updated" | "protected";
  retained: string[];
  added: string[];
  removed: string[];
  warnings: string[];
};

export function parseSportsCuratedBundle(value: unknown, now = new Date()): { ok: true; bundle: SportsCuratedBundle } | { ok: false; error: string } {
  const invalid = (): { ok: false; error: string } => ({ ok: false, error: "El archivo no tiene un formato válido para importar." });
  if (!record(value) || Object.hasOwn(value, "importMode") || value.schemaVersion !== 1 || !Array.isArray(value.events) || value.events.length < 2 || value.events.length > 20) return invalid();
  if (typeof value.checkedAt !== "string" || !validInstant(value.checkedAt, now) || value.timezone !== "America/Argentina/Buenos_Aires") return invalid();
  if (!record(value.curation) || !record(value.curation.completeHorizon)) return invalid();
  const today = sportsNowDay(now);
  const horizon = value.curation.completeHorizon as Record<string, unknown>;
  if (!validCoverage(horizon.river, today) || !validCoverage(horizon.ufc, today)) return invalid();

  const references = new Set<string>();
  let riverCount = 0;
  let ufcCount = 0;
  const events: CuratedEvent[] = [];
  for (const raw of value.events) {
    if (!record(raw) || (raw.kind !== "football_match" && raw.kind !== "ufc_card")) return invalid();
    const externalReference = typeof raw.externalReference === "string" ? raw.externalReference.trim() : "";
    const referenceKey = `${raw.kind}:${raw.sourceProvider}:${externalReference}`;
    if (!externalReference || externalReference.length > 200 || references.has(referenceKey)) return invalid();
    references.add(referenceKey);

    if (!record(raw.source) || !safeSourceUrl(raw.source.primary) || !validInstant(raw.source.checkedAt, now)) return invalid();
    if (raw.kind === "football_match") {
      if (raw.footballCategory != null && raw.footballCategory !== "river") return invalid();
      if (raw.sourceProvider !== "espn" || !/^\d{1,40}$/.test(externalReference)) return invalid();
      const payload = footballEventInput(raw);
      if (!payload || payload.eventDate === null || payload.status !== "scheduled") return invalid();
      riverCount++;
      events.push({ kind: "football_match", sourceProvider: "espn", externalReference, source: raw.source as CuratedSource, payload });
    } else {
      const event = parseCuratedUfcEvent(raw, now);
      if (!event) return invalid();
      ufcCount++;
      events.push(event);
    }
  }
  if (riverCount === 0 || ufcCount === 0) return invalid();
  const riverHorizon = horizon.river as SportsCuratedBundle["curation"]["completeHorizon"]["river"];
  const ufcHorizon = horizon.ufc as SportsCuratedBundle["curation"]["completeHorizon"]["ufc"];
  if (events.some(event => event.kind === "football_match" && event.payload.eventDate !== null && event.payload.eventDate > riverHorizon.through) || events.some(event => event.kind === "ufc_card" && event.payload.eventDate > ufcHorizon.through)) return invalid();
  return { ok: true, bundle: { schemaVersion: 1, status: String(value.status ?? "curated"), checkedAt: value.checkedAt, timezone: "America/Argentina/Buenos_Aires", curation: { completeHorizon: { river: riverHorizon, ufc: ufcHorizon } }, events } };
}

export function sportsBundleSummary(bundle: SportsCuratedBundle) {
  const river = bundle.events.filter(event => event.kind === "football_match").length;
  const cards = bundle.events.filter(event => event.kind === "ufc_card");
  return { riverMatches: river, ufcCards: cards.length, ufcFights: cards.reduce((count, event) => count + (event.kind === "ufc_card" ? event.payload.fights.length : 0), 0), through: { river: bundle.curation.completeHorizon.river.through, ufc: bundle.curation.completeHorizon.ufc.through } };
}
