import {
  boolean,
  check,
  foreignKey,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  bigint,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { MEAL_TYPES, type Participation, type WeeklyParticipation } from "@/lib/meals/rules";
import type { DailyPlan } from "@/lib/meals/daily";
import { FAMILY_TIME_ZONE, type CarryPolicy, type FamilyRole, type OccurrenceStatus, type TaskStatus } from "@/lib/tasks/rules";

import { genresCheckSql } from "@/lib/library/genre-schema";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const authUser = pgTable("user", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()::text`),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  isAnonymous: boolean("is_anonymous").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const authSession = pgTable("session", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()::text`),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => authUser.id, { onDelete: "cascade" }),
}, (table) => [index("session_user_id_idx").on(table.userId)]);

export const authAccount = pgTable("account", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()::text`),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => authUser.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index("account_user_id_idx").on(table.userId),
  uniqueIndex("account_google_identity_unique_idx").on(table.providerId, table.accountId)
    .where(sql`${table.providerId} = 'google'`),
]);

export const authVerification = pgTable("verification", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()::text`),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [index("verification_identifier_idx").on(table.identifier)]);

export const authRateLimit = pgTable("rateLimit", {
  id: text("id").primaryKey().default(sql`gen_random_uuid()::text`),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

export const familyRoleEnum = pgEnum("family_role", ["administrator", "member"]);
export const taskStatusEnum = pgEnum("task_status", ["active", "finalized", "archived"]);
export const occurrenceStatusEnum = pgEnum("occurrence_status", ["open", "completed", "missed", "archived"]);
export const carryPolicyEnum = pgEnum("carry_policy", ["expires_daily", "carry_forward"]);
export const identityKindEnum = pgEnum("identity_kind", ["google", "anonymous"]);
export const presenceRuleKindEnum = pgEnum("presence_rule_kind", ["weekly", "period", "exception"]);
export const accessCodePurposeEnum = pgEnum("access_code_purpose", ["invitation", "recovery"]);
export const assignmentModeEnum = pgEnum("assignment_mode", ["shared", "individual"]);
export const accessMethodEnum = pgEnum("access_method", ["google", "code"]);
export const mealTypeEnum = pgEnum("meal_type", MEAL_TYPES);
export const mealAttendanceStatusEnum = pgEnum("meal_attendance_status", ["present", "absent"]);
export const sportsEventKindEnum = pgEnum("sports_event_kind", ["football_match", "ufc_card"]);
export const galleryDrawingStatusEnum = pgEnum("gallery_drawing_status", ["pending", "processing", "ready", "failed", "archived"]);

export const families = pgTable("families", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  timeZone: text("time_zone").notNull().default(FAMILY_TIME_ZONE),
  revision: bigint("revision", { mode: "number" }).notNull().default(0),
  menusRevision: bigint("menus_revision", { mode: "number" }).notNull().default(0),
  shoppingRevision: bigint("shopping_revision", { mode: "number" }).notNull().default(0),
  libraryRevision: bigint("library_revision", { mode: "number" }).notNull().default(0),
  galleryRevision: bigint("gallery_revision", { mode: "number" }).notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const members = pgTable("members", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 100 }).notNull(),
  role: familyRoleEnum("role").notNull().default("member").$type<FamilyRole>(),
  accessMethod: accessMethodEnum("access_method").notNull().default("code"),
  googleEmail: text("google_email"),
  version: integer("version").notNull().default(1),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index("members_family_id_idx").on(table.familyId),
  uniqueIndex("members_id_family_unique").on(table.id, table.familyId),
  uniqueIndex("members_google_email_unique_idx").on(sql`lower(${table.googleEmail})`).where(sql`${table.googleEmail} IS NOT NULL`),
]);

export const memberDevices = pgTable("member_devices", {
  id: uuid("id").primaryKey().defaultRandom(),
  memberId: uuid("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
  authUserId: text("auth_user_id").notNull().unique().references(() => authUser.id, { onDelete: "cascade" }),
  identityKind: identityKindEnum("identity_kind").notNull().default("anonymous"),
  label: varchar("label", { length: 100 }),
  createdAt: createdAt(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
}, (table) => [
  index("member_devices_member_id_idx").on(table.memberId),
  uniqueIndex("member_devices_one_google_identity_per_member_idx").on(table.memberId)
    .where(sql`${table.identityKind} = 'google' AND ${table.revokedAt} IS NULL`),
]);

export const tasks = pgTable("tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 160 }).notNull(),
  description: text("description"),
  status: taskStatusEnum("status").notNull().default("active").$type<TaskStatus>(),
  assignmentMode: assignmentModeEnum("assignment_mode").notNull().default("shared"),
  repeatWeekdays: integer("repeat_weekdays").array(),
  carryPolicy: carryPolicyEnum("carry_policy").notNull().default("expires_daily").$type<CarryPolicy>(),
  scheduledDate: date("scheduled_date", { mode: "string" }),
  scheduledTime: time("scheduled_time"),
  finalizedAt: timestamp("finalized_at", { withTimezone: true }),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  version: integer("version").notNull().default(1),
  createdByMemberId: uuid("created_by_member_id").notNull().references(() => members.id),
  editedByMemberId: uuid("edited_by_member_id").notNull().references(() => members.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [index("tasks_family_status_idx").on(table.familyId, table.status)]);

export const taskAssignees = pgTable("task_assignees", {
  taskId: uuid("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  memberId: uuid("member_id").notNull().references(() => members.id),
  createdAt: createdAt(),
}, (table) => [uniqueIndex("task_assignees_pk").on(table.taskId, table.memberId), index("task_assignees_member_idx").on(table.memberId)]);

export const occurrences = pgTable("task_occurrences", {
  id: uuid("id").primaryKey().defaultRandom(),
  taskId: uuid("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  dueDate: date("due_date", { mode: "string" }),
  generationDate: date("generation_date", { mode: "string" }),
  titleSnapshot: varchar("title_snapshot", { length: 160 }).notNull(),
  descriptionSnapshot: text("description_snapshot"),
  scheduledTimeSnapshot: time("scheduled_time_snapshot"),
  assignmentModeSnapshot: assignmentModeEnum("assignment_mode_snapshot").notNull(),
  assigneeIdsSnapshot: jsonb("assignee_ids_snapshot").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  carryPolicySnapshot: carryPolicyEnum("carry_policy_snapshot").notNull().default("expires_daily"),
  carryForward: boolean("carry_forward").notNull().default(false),
  responsibilityMemberId: uuid("responsibility_member_id").references(() => members.id),
  claimedByMemberId: uuid("claimed_by_member_id").references(() => members.id),
  status: occurrenceStatusEnum("status").notNull().default("open").$type<OccurrenceStatus>(),
  completedByMemberId: uuid("completed_by_member_id").references(() => members.id),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  version: integer("version").notNull().default(1),
  createdAt: createdAt(),
}, (table) => [
  index("occurrences_family_due_id_idx").on(table.familyId, table.dueDate, table.id),
  index("occurrences_family_completed_id_idx").on(table.familyId, table.completedAt, table.id).where(sql`${table.status} = 'completed'`),
  index("occurrences_family_status_date_idx").on(table.familyId, table.status, table.dueDate),
  uniqueIndex("occurrences_shared_generation_once_idx").on(table.taskId, table.generationDate)
    .where(sql`${table.responsibilityMemberId} IS NULL AND ${table.generationDate} IS NOT NULL AND ${table.status} <> 'archived'`),
  uniqueIndex("occurrences_individual_generation_once_idx").on(table.taskId, table.generationDate, table.responsibilityMemberId)
    .where(sql`${table.responsibilityMemberId} IS NOT NULL AND ${table.generationDate} IS NOT NULL AND ${table.status} <> 'archived'`),
  uniqueIndex("occurrences_shared_no_date_once_idx").on(table.taskId)
    .where(sql`${table.responsibilityMemberId} IS NULL AND ${table.generationDate} IS NULL AND ${table.status} <> 'archived'`),
  uniqueIndex("occurrences_individual_no_date_once_idx").on(table.taskId, table.responsibilityMemberId)
    .where(sql`${table.responsibilityMemberId} IS NOT NULL AND ${table.generationDate} IS NULL AND ${table.status} <> 'archived'`),
  uniqueIndex("occurrences_shared_open_carry_once_idx").on(table.taskId)
    .where(sql`${table.responsibilityMemberId} IS NULL AND ${table.status} = 'open' AND ${table.carryForward} = true`),
  uniqueIndex("occurrences_individual_open_carry_once_idx").on(table.taskId, table.responsibilityMemberId)
    .where(sql`${table.responsibilityMemberId} IS NOT NULL AND ${table.status} = 'open' AND ${table.carryForward} = true`),
]);

export const auditEvents = pgTable("audit_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  actorMemberId: uuid("actor_member_id").references(() => members.id),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  action: text("action").notNull(),
  before: jsonb("before"),
  after: jsonb("after"),
  createdAt: createdAt(),
}, (table) => [index("audit_family_created_idx").on(table.familyId, table.createdAt.desc()), index("audit_occurrence_cause_idx").on(table.familyId, table.entityId, table.action).where(sql`${table.entityType} = 'occurrence'`)]);

export const presenceRules = pgTable("presence_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  memberId: uuid("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
  kind: presenceRuleKindEnum("kind").notNull(),
  weekday: integer("weekday"),
  startDate: date("start_date", { mode: "string" }),
  endDate: date("end_date", { mode: "string" }),
  startsAt: time("starts_at").notNull(),
  endsAt: time("ends_at").notNull(),
  isPresent: boolean("is_present").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [index("presence_member_dates_idx").on(table.memberId, table.startDate, table.endDate)]);

export const mealSlots = pgTable("meal_slots", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  mealDate: date("meal_date", { mode: "string" }).notNull(),
  mealType: mealTypeEnum("meal_type").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  uniqueIndex("meal_slots_family_date_type_unique").on(table.familyId, table.mealDate, table.mealType),
  index("meal_slots_family_date_idx").on(table.familyId, table.mealDate),
]);

export const mealSuggestions = pgTable("meal_suggestions", {
  id: uuid("id").primaryKey().defaultRandom(),
  slotId: uuid("slot_id").notNull().references(() => mealSlots.id, { onDelete: "cascade" }),
  authorMemberId: uuid("author_member_id").notNull().references(() => members.id),
  title: varchar("title", { length: 160 }).notNull(),
  note: varchar("note", { length: 1000 }),
  catalogIdeaId: uuid("catalog_idea_id").references(() => mealIdeas.id),
  version: integer("version").notNull().default(1),
  withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [index("meal_suggestions_slot_created_idx").on(table.slotId, table.createdAt)]);

export const mealAttendance = pgTable("meal_attendance", {
  slotId: uuid("slot_id").notNull().references(() => mealSlots.id, { onDelete: "cascade" }),
  memberId: uuid("member_id").notNull().references(() => members.id),
  status: mealAttendanceStatusEnum("status"),
  updatedByMemberId: uuid("updated_by_member_id").notNull().references(() => members.id),
  version: integer("version").notNull().default(1),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [uniqueIndex("meal_attendance_pk").on(table.slotId, table.memberId), index("meal_attendance_member_idx").on(table.memberId)]);

export const mealSelections = pgTable("meal_selections", {
  slotId: uuid("slot_id").primaryKey().references(() => mealSlots.id, { onDelete: "cascade" }),
  suggestionId: uuid("suggestion_id").references(() => mealSuggestions.id),
  confirmedByMemberId: uuid("confirmed_by_member_id").notNull().references(() => members.id),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }).notNull().defaultNow(),
  version: integer("version").notNull().default(1),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

// Family-scoped identities keep curated imports independent from provider naming.
export const sportsFootballSeasons = pgTable("sports_football_seasons", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  competition: varchar("competition", { length: 40 }).notNull(),
  name: varchar("name", { length: 40 }).notNull(),
}, (table) => [
  uniqueIndex("sports_football_seasons_family_id_unique").on(table.familyId, table.id),
  uniqueIndex("sports_football_seasons_name_unique").on(table.familyId, table.competition, table.name),
]);

export const sportsFootballRounds = pgTable("sports_football_rounds", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  seasonId: uuid("season_id").notNull(),
  reference: varchar("reference", { length: 80 }).notNull(),
  name: varchar("name", { length: 120 }).notNull(),
  originalFrom: date("original_from", { mode: "string" }).notNull(),
  originalThrough: date("original_through", { mode: "string" }).notNull(),
}, (table) => [
  uniqueIndex("sports_football_rounds_family_id_unique").on(table.familyId, table.id),
  uniqueIndex("sports_football_rounds_season_id_unique").on(table.familyId, table.seasonId, table.id),
  uniqueIndex("sports_football_rounds_reference_unique").on(table.familyId, table.seasonId, table.reference),
  foreignKey({ columns: [table.familyId, table.seasonId], foreignColumns: [sportsFootballSeasons.familyId, sportsFootballSeasons.id], name: "sports_rounds_family_season_fk" }),
  check("sports_football_rounds_window", sql`${table.originalFrom} <= ${table.originalThrough}`),
]);

export const sportsFootballTeams = pgTable("sports_football_teams", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 120 }).notNull(),
}, (table) => [
  uniqueIndex("sports_football_teams_family_id_unique").on(table.familyId, table.id),
  uniqueIndex("sports_football_teams_name_unique").on(table.familyId, table.name),
]);

export const sportsFootballTeamSources = pgTable("sports_football_team_sources", {
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  teamId: uuid("team_id").notNull(),
  provider: varchar("provider", { length: 40 }).notNull(),
  externalId: varchar("external_id", { length: 200 }).notNull(),
}, (table) => [
  uniqueIndex("sports_football_team_sources_reference_unique").on(table.familyId, table.provider, table.externalId),
  uniqueIndex("sports_football_team_sources_provider_unique").on(table.familyId, table.teamId, table.provider),
  foreignKey({ columns: [table.familyId, table.teamId], foreignColumns: [sportsFootballTeams.familyId, sportsFootballTeams.id], name: "sports_team_sources_family_team_fk" }),
]);

export const sportsEvents = pgTable("sports_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  kind: sportsEventKindEnum("kind").notNull(),
  footballCategory: varchar("football_category", { length: 16 }).$type<"river" | "champions">().default("river"),
  seasonId: uuid("season_id"),
  roundId: uuid("round_id"),
  firstTeamId: uuid("first_team_id"),
  secondTeamId: uuid("second_team_id"),
  // Reserved for Phase 3; no progression or qualification behavior yet.
  tieReference: varchar("tie_reference", { length: 200 }),
  nextRoundId: uuid("next_round_id"),
  nextSlot: integer("next_slot"),
  title: varchar("title", { length: 160 }).notNull(),
  competition: varchar("competition", { length: 120 }),
  firstParticipant: varchar("first_participant", { length: 120 }),
  secondParticipant: varchar("second_participant", { length: 120 }),
  eventDate: date("event_date", { mode: "string" }),
  venue: varchar("venue", { length: 200 }),
  hidden: boolean("hidden").notNull().default(false),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  channel: varchar("channel", { length: 160 }),
  status: varchar("status", { length: 20 }).notNull().default("scheduled"),
  result: varchar("result", { length: 160 }),
  earlyPreliminariesStartsAt: timestamp("early_preliminaries_starts_at", { withTimezone: true }),
  preliminaryStartsAt: timestamp("preliminary_starts_at", { withTimezone: true }),
  mainCardStartsAt: timestamp("main_card_starts_at", { withTimezone: true }),
  cardStatus: varchar("card_status", { length: 20 }),
  isCurrent: boolean("is_current").notNull().default(false),
  manuallyEdited: boolean("manually_edited").notNull().default(true),
  externalReference: varchar("external_reference", { length: 200 }),
  sourceProvider: varchar("source_provider", { length: 40 }),
  automaticData: jsonb("automatic_data").$type<Record<string, unknown>>(),
  manualOverrides: jsonb("manual_overrides").$type<string[]>().notNull().default([]),
  automaticFights: jsonb("automatic_fights").$type<Array<Record<string, unknown>>>(),
  manualFights: boolean("manual_fights").notNull().default(false),
  sourceAbsentAt: timestamp("source_absent_at", { withTimezone: true }),
  city: varchar("city", { length: 160 }),
  country: varchar("country", { length: 160 }),
  eventType: varchar("event_type", { length: 16 }).$type<"numerado" | "fight_night" | "otro">(),
  predictionCloseMode: varchar("prediction_close_mode", { length: 12 }),
  ufcPredictionClosesAt: timestamp("ufc_prediction_closes_at", { withTimezone: true }),
  ufcPredictionClosedAt: timestamp("ufc_prediction_closed_at", { withTimezone: true }),
  ufcPredictionTransitionAt: timestamp("ufc_prediction_transition_at", { withTimezone: true }),
  ufcScoringVersion: integer("ufc_scoring_version"),
  ufcMainFightId: uuid("ufc_main_fight_id"),
  ufcCoMainFightId: uuid("ufc_co_main_fight_id"),
  createdByMemberId: uuid("created_by_member_id").notNull().references(() => members.id),
  updatedByMemberId: uuid("updated_by_member_id").notNull().references(() => members.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  uniqueIndex("sports_events_family_id_unique").on(table.familyId, table.id),
  index("sports_events_family_category_date_idx").on(table.familyId, table.footballCategory, table.eventDate),
  foreignKey({ columns: [table.familyId, table.seasonId], foreignColumns: [sportsFootballSeasons.familyId, sportsFootballSeasons.id], name: "sports_events_family_season_fk" }),
  foreignKey({ columns: [table.familyId, table.roundId], foreignColumns: [sportsFootballRounds.familyId, sportsFootballRounds.id], name: "sports_events_family_round_fk" }),
  foreignKey({ columns: [table.familyId, table.seasonId, table.roundId], foreignColumns: [sportsFootballRounds.familyId, sportsFootballRounds.seasonId, sportsFootballRounds.id], name: "sports_events_round_season_fk" }),
  foreignKey({ columns: [table.familyId, table.firstTeamId], foreignColumns: [sportsFootballTeams.familyId, sportsFootballTeams.id], name: "sports_events_first_team_fk" }),
  foreignKey({ columns: [table.familyId, table.secondTeamId], foreignColumns: [sportsFootballTeams.familyId, sportsFootballTeams.id], name: "sports_events_second_team_fk" }),
  foreignKey({ columns: [table.familyId, table.nextRoundId], foreignColumns: [sportsFootballRounds.familyId, sportsFootballRounds.id], name: "sports_events_next_round_fk" }),
  check("sports_events_football_category", sql`(${table.kind} = 'football_match' AND ${table.footballCategory} IS NOT NULL AND ${table.footballCategory} IN ('river','champions')) OR (${table.kind} = 'ufc_card' AND ${table.footballCategory} IS NULL)`),
  check("sports_events_champions_shape", sql`${table.footballCategory} IS DISTINCT FROM 'champions' OR (${table.seasonId} IS NOT NULL AND ${table.roundId} IS NOT NULL AND ${table.firstTeamId} IS NOT NULL AND ${table.secondTeamId} IS NOT NULL)`),
  check("sports_events_football_metadata", sql`${table.kind} = 'football_match' OR (${table.seasonId} IS NULL AND ${table.roundId} IS NULL AND ${table.firstTeamId} IS NULL AND ${table.secondTeamId} IS NULL AND ${table.tieReference} IS NULL AND ${table.nextRoundId} IS NULL AND ${table.nextSlot} IS NULL)`),
  check("sports_events_distinct_teams", sql`${table.firstTeamId} IS NULL OR ${table.secondTeamId} IS NULL OR ${table.firstTeamId} <> ${table.secondTeamId}`),
  check("sports_events_next_slot", sql`${table.nextSlot} IS NULL OR (${table.nextSlot} > 0 AND ${table.nextRoundId} IS NOT NULL)`),
  index("sports_events_family_date_idx").on(table.familyId, table.kind, table.eventDate),
  uniqueIndex("sports_events_source_reference_unique_idx").on(table.familyId, table.kind, table.sourceProvider, table.externalReference).where(sql`${table.externalReference} IS NOT NULL AND ${table.sourceProvider} IS NOT NULL`),
  check("sports_events_event_type", sql`${table.eventType} IS NULL OR (${table.kind} = 'ufc_card' AND ${table.eventType} IN ('numerado','fight_night','otro'))`),
  check("sports_events_ufc_date", sql`${table.kind} <> 'ufc_card' OR ${table.eventDate} IS NOT NULL`),
  check("sports_events_status", sql`${table.status} IN ('scheduled', 'postponed', 'completed', 'cancelled') OR (${table.footballCategory} IS NOT DISTINCT FROM 'champions' AND ${table.status} = 'suspended')`),
  check("sports_events_card_status", sql`${table.cardStatus} IS NULL OR ${table.cardStatus} IN ('upcoming', 'finalized')`),
  check("sports_events_prediction_close_mode", sql`${table.predictionCloseMode} IS NULL OR ${table.predictionCloseMode} IN ('event', 'block', 'fight')`),
  check("sports_events_kind_shape", sql`
    (${table.kind} = 'football_match' AND ${table.competition} IS NOT NULL AND ${table.firstParticipant} IS NOT NULL AND ${table.secondParticipant} IS NOT NULL AND ${table.isCurrent} = false AND ${table.cardStatus} IS NULL)
    OR (${table.kind} = 'ufc_card' AND ${table.competition} IS NULL AND ${table.firstParticipant} IS NULL AND ${table.secondParticipant} IS NULL)`),
]);

export const sportsFootballEventSources = pgTable("sports_football_event_sources", {
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  eventId: uuid("event_id").notNull(),
  provider: varchar("provider", { length: 40 }).notNull(),
  externalId: varchar("external_id", { length: 200 }).notNull(),
}, (table) => [
  uniqueIndex("sports_football_event_sources_reference_unique").on(table.familyId, table.provider, table.externalId),
  uniqueIndex("sports_football_event_sources_provider_unique").on(table.familyId, table.eventId, table.provider),
  foreignKey({ columns: [table.familyId, table.eventId], foreignColumns: [sportsEvents.familyId, sportsEvents.id], name: "sports_event_sources_family_event_fk" }),
]);

export const sportsFormations = pgTable("sports_formations", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  eventId: uuid("event_id").notNull().references(() => sportsEvents.id, { onDelete: "restrict" }),
  memberId: uuid("member_id").notNull().references(() => members.id),
  body: varchar("body", { length: 500 }).notNull(),
  updatedAt: updatedAt(),
}, (table) => [
  uniqueIndex("sports_formations_family_event_member_unique").on(table.familyId, table.eventId, table.memberId),
  check("sports_formations_body", sql`char_length(btrim(${table.body})) BETWEEN 1 AND 500`),
]);

export const sportsWeeks = pgTable("sports_weeks", {
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  weekStart: date("week_start", { mode: "string" }).notNull(),
  noUfcEvent: boolean("no_ufc_event").notNull().default(false),
  updatedByMemberId: uuid("updated_by_member_id").notNull().references(() => members.id),
  updatedAt: updatedAt(),
}, (table) => [uniqueIndex("sports_weeks_family_week_unique").on(table.familyId, table.weekStart)]);

export const sportsAutoSyncSettings = pgTable("sports_auto_sync_settings", {
  familyId: uuid("family_id").primaryKey().references(() => families.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  updatedAt: updatedAt(),
});

// Persisted per-family kill switch. A missing row is disabled.
export const sportsChampionsSwitches = pgTable("sports_champions_switches", {
  familyId: uuid("family_id").primaryKey().references(() => families.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  updatedByMemberId: uuid("updated_by_member_id").references(() => members.id),
  updatedAt: updatedAt(),
});

export const sportsSyncState = pgTable("sports_sync_state", {
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  category: varchar("category", { length: 16 }).notNull(),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  coveredThrough: date("covered_through", { mode: "string" }),
  lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
  attemptToken: uuid("attempt_token"),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  lastError: varchar("last_error", { length: 120 }),
  updatedAt: updatedAt(),
}, (table) => [
  uniqueIndex("sports_sync_state_family_category_unique").on(table.familyId, table.category),
  check("sports_sync_state_category", sql`${table.category} IN ('river', 'ufc')`),
  check("sports_sync_state_failures", sql`${table.consecutiveFailures} >= 0`),
]);

export const sportsSyncItemState = pgTable("sports_sync_item_state", {
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  category: varchar("category", { length: 16 }).notNull(),
  externalReference: varchar("external_reference", { length: 200 }).notNull(),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
  lastError: varchar("last_error", { length: 120 }),
}, (table) => [
  uniqueIndex("sports_sync_item_state_unique").on(table.familyId, table.category, table.externalReference),
  check("sports_sync_item_state_category", sql`${table.category} = 'ufc'`),
  check("sports_sync_item_state_failures", sql`${table.consecutiveFailures} >= 0`),
]);

export const sportsFights = pgTable("sports_fights", {
  predictionClosedAt: timestamp("prediction_closed_at", {withTimezone:true}),
  firstFighterId: uuid("first_fighter_id").notNull().defaultRandom(),
  secondFighterId: uuid("second_fighter_id").notNull().defaultRandom(),
  removedAt: timestamp("removed_at", { withTimezone:true }),
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  eventId: uuid("event_id").notNull().references(() => sportsEvents.id, { onDelete: "restrict" }),
  boutOrder: integer("bout_order").notNull(),
  firstFighter: varchar("first_fighter", { length: 120 }).notNull(),
  secondFighter: varchar("second_fighter", { length: 120 }).notNull(),
  boutBlock: varchar("bout_block", { length: 32 }).notNull(),
  isMainEvent: boolean("is_main_event").notNull().default(false),
  prodeEligible: boolean("prode_eligible").notNull().default(true),
  result: varchar("result", { length: 16 }),
  externalReference: varchar("external_reference", { length: 200 }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index("sports_fights_family_event_order_idx").on(table.familyId, table.eventId, table.boutOrder),
  uniqueIndex("sports_fights_family_id_id_unique").on(table.familyId, table.id),
  uniqueIndex("sports_fights_one_main_event_idx").on(table.eventId).where(sql`${table.isMainEvent} = true`),
  check("sports_fights_bout_order", sql`${table.boutOrder} > 0`),
  check("sports_fights_bout_block", sql`${table.boutBlock} IN ('early_preliminaries', 'preliminaries', 'main')`),
  check("sports_fights_result", sql`${table.result} IS NULL OR ${table.result} IN ('first', 'second', 'draw', 'no_contest', 'cancelled')`),
]);

export const sportsComments = pgTable("sports_comments", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  authorMemberId: uuid("author_member_id").notNull().references(() => members.id),
  contextKind: varchar("context_kind", { length: 20 }).notNull(),
  contextEventId: uuid("context_event_id").references(() => sportsEvents.id, { onDelete: "restrict" }),
  contextDate: date("context_date", { mode: "string" }),
  body: varchar("body", { length: 2000 }).notNull(),
  version: integer("version").notNull().default(1),
  retiredAt: timestamp("retired_at", { withTimezone: true }),
  retiredByMemberId: uuid("retired_by_member_id").references(() => members.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index("sports_comments_family_context_created_idx").on(table.familyId, table.contextKind, table.contextDate, table.contextEventId, table.createdAt),
  check("sports_comments_context_shape", sql`
    (${table.contextKind} = 'football_day' AND ${table.contextEventId} IS NULL AND ${table.contextDate} IS NOT NULL)
    OR (${table.contextKind} = 'river_match' AND ${table.contextEventId} IS NOT NULL AND ${table.contextDate} IS NOT NULL)
    OR (${table.contextKind} = 'ufc_card' AND ${table.contextEventId} IS NOT NULL AND ${table.contextDate} IS NULL)`),
  check("sports_comments_body_length", sql`char_length(btrim(${table.body})) BETWEEN 1 AND 2000`),
  check("sports_comments_version", sql`${table.version} > 0`),
]);

// A Champions conversation belongs to the stable jornada, never to a match day.
export const sportsFootballRoundComments = pgTable("sports_football_round_comments", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  roundId: uuid("round_id").notNull(),
  authorMemberId: uuid("author_member_id").notNull(),
  body: varchar("body", { length: 2000 }).notNull(),
  version: integer("version").notNull().default(1),
  retiredAt: timestamp("retired_at", { withTimezone: true }),
  retiredByMemberId: uuid("retired_by_member_id").references(() => members.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [
  foreignKey({ columns: [table.familyId, table.roundId], foreignColumns: [sportsFootballRounds.familyId, sportsFootballRounds.id], name: "sports_round_comments_family_round_fk" }),
  foreignKey({ columns: [table.familyId, table.authorMemberId], foreignColumns: [members.familyId, members.id], name: "sports_round_comments_family_author_fk" }),
  index("sports_round_comments_thread_created_idx").on(table.familyId, table.roundId, table.createdAt, table.id),
  check("sports_round_comments_body_length", sql`char_length(btrim(${table.body})) BETWEEN 1 AND 2000`),
  check("sports_round_comments_version", sql`${table.version} > 0`),
]);

// Additive storage: legacy groups, routines and distributions remain untouched.
export const mealDailyPlans = pgTable("meal_daily_plans", {
  slotId: uuid("slot_id").primaryKey().references(() => mealSlots.id, { onDelete: "cascade" }),
  plan: jsonb("plan").$type<DailyPlan>().notNull(),
  original: jsonb("original").notNull(),
  version: integer("version").notNull().default(1),
  updatedByMemberId: uuid("updated_by_member_id").notNull().references(() => members.id),
  createdAt: createdAt(), updatedAt: updatedAt(),
});

export const accessCodes = pgTable("access_codes", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  memberId: uuid("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
  purpose: accessCodePurposeEnum("purpose").notNull(),
  digest: varchar("digest", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdByMemberId: uuid("created_by_member_id").notNull().references(() => members.id),
  consumedByAuthUserId: text("consumed_by_auth_user_id"),
  createdAt: createdAt(),
});

export const codeRateLimits = pgTable("code_rate_limits", {
  bucketKey: varchar("bucket_key", { length: 128 }).primaryKey(),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  updatedAt: updatedAt(),
});

export const shoppingLists = pgTable("shopping_lists", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 160 }).notNull(),
  createdByMemberId: uuid("created_by_member_id").notNull().references(() => members.id),
  ownerMemberId: uuid("owner_member_id").notNull().references(() => members.id),
  version: integer("version").notNull().default(1),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [index("shopping_lists_family_idx").on(table.familyId, table.createdAt)]);

export const shoppingItems = pgTable("shopping_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  listId: uuid("list_id").notNull().references(() => shoppingLists.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 160 }).notNull(),
  brand: varchar("brand", { length: 160 }),
  quantity: varchar("quantity", { length: 100 }),
  quantitySpecVersion: integer("quantity_spec_version"),
  quantityKind: text("quantity_kind"),
  quantityAmount: numeric("quantity_amount", { precision: 12, scale: 3 }),
  quantityUnit: text("quantity_unit"),
  quantityContainer: text("quantity_container"),
  quantityContentAmount: numeric("quantity_content_amount", { precision: 12, scale: 3 }),
  quantityContentUnit: text("quantity_content_unit"),
  version: integer("version").notNull().default(1),
  purchased: boolean("purchased").notNull().default(false),
  purchasedByMemberId: uuid("purchased_by_member_id").references(() => members.id),
  purchasedAt: timestamp("purchased_at", { withTimezone: true }),
  updatedByMemberId: uuid("updated_by_member_id").notNull().references(() => members.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [index("shopping_items_list_idx").on(table.listId, table.createdAt, table.id),
  check("shopping_items_quantity_check", sql`(
    (quantity_spec_version IS NULL AND quantity_kind IS NULL AND quantity_amount IS NULL AND quantity_unit IS NULL AND quantity_container IS NULL AND quantity_content_amount IS NULL AND quantity_content_unit IS NULL)
    OR (quantity_spec_version = 1 AND quantity IS NOT NULL AND (
      (quantity_kind = 'unit' AND quantity_amount IS NOT NULL AND quantity_amount = trunc(quantity_amount) AND quantity_unit IS NULL AND quantity_container IS NULL AND quantity_content_amount IS NULL AND quantity_content_unit IS NULL)
      OR (quantity_kind = 'measure' AND quantity_amount IS NOT NULL AND quantity_unit IN ('g','kg','ml','litre') AND quantity_container IS NULL AND quantity_content_amount IS NULL AND quantity_content_unit IS NULL)
      OR (quantity_kind = 'container' AND quantity_unit IS NULL AND quantity_container IN ('package','jar','bottle','can','bag','box','bulk') AND (quantity_amount IS NULL OR quantity_amount = trunc(quantity_amount)) AND (
        (quantity_content_amount IS NULL AND quantity_content_unit IS NULL)
        OR (quantity_container <> 'bulk' AND quantity_content_amount IS NOT NULL AND quantity_content_unit IN ('g','kg','ml','litre','unit') AND (quantity_content_unit <> 'unit' OR quantity_content_amount = trunc(quantity_content_amount)))
      ))
    ) AND (quantity_amount IS NULL OR quantity_amount BETWEEN 0.001 AND 999999999.999)
      AND (quantity_content_amount IS NULL OR quantity_content_amount BETWEEN 0.001 AND 999999999.999))
  ) IS TRUE`),
]);

export const shoppingEditors = pgTable("shopping_editors", {
  listId: uuid("list_id").notNull().references(() => shoppingLists.id, { onDelete: "cascade" }),
  memberId: uuid("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
}, (table) => [uniqueIndex("shopping_editors_unique").on(table.listId, table.memberId)]);

export const shoppingSuggestions = pgTable("shopping_suggestions", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 160 }).notNull(),
  normalizedName: text("normalized_name").notNull(),
  hidden: boolean("hidden").notNull().default(false),
  version: integer("version").notNull().default(1),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [uniqueIndex("shopping_suggestions_family_name_unique").on(table.familyId, table.normalizedName)]);


export const shoppingVariants = pgTable("shopping_variants", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 160 }).notNull(),
  brand: varchar("brand", { length: 160 }),
  normalizedName: text("normalized_name").notNull().generatedAlwaysAs(sql`normalize_name_v1(name)`),
  normalizedBrand: text("normalized_brand").notNull().generatedAlwaysAs(sql`coalesce(normalize_name_v1(brand), '')`),
  container: text("container").notNull(),
  contentAmount: numeric("content_amount", { precision: 12, scale: 3 }),
  contentUnit: text("content_unit"),
  hidden: boolean("hidden").notNull().default(false),
  version: integer("version").notNull().default(1),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [
  foreignKey({ columns: [table.familyId, table.normalizedName], foreignColumns: [shoppingSuggestions.familyId, shoppingSuggestions.normalizedName], name: "shopping_variants_product_family_fk" }).onDelete("cascade"),
  uniqueIndex("shopping_variants_identity_unique").on(table.familyId, table.normalizedName, table.normalizedBrand, table.container, sql`coalesce(${table.contentAmount}, 0::numeric)`, sql`coalesce(${table.contentUnit}, '')`),
  check("shopping_variants_presentation_check", sql`(length(trim(name)) > 0 AND version > 0 AND container IN ('package','jar','bottle','can','bag','box','bulk') AND (
    (content_amount IS NULL AND content_unit IS NULL) OR
    (container <> 'bulk' AND content_amount BETWEEN 0.001 AND 999999999.999 AND content_unit IN ('g','kg','ml','litre','unit') AND (content_unit <> 'unit' OR content_amount = trunc(content_amount)))
  )) IS TRUE`),
]);


export const libraryWorks = pgTable("library_works", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id),
  title: text("title").notNull(),
  normalizedTitle: text("titulo_normalizado").notNull(),
  kind: text("kind").notNull(),
  cineWithCami: boolean("cine_with_cami").notNull().default(false),
  genres: text("genres").array().notNull().default(sql`'{}'::text[]`),
  creator: text("creator"),
  normalizedCreator: text("creador_normalizado").notNull().default(""),
  year: integer("year"),
  referenceUrl: text("reference_url"),
  runtimeMinutes: integer("runtime_minutes"),
  cast: text("cast").array().notNull().default(sql`'{}'::text[]`),
  synopsis: text("synopsis"),
  createdByMemberId: uuid("created_by_member_id").notNull(),
  updatedByMemberId: uuid("updated_by_member_id").notNull(),
  version: integer("version").notNull().default(1),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("library_works_id_family_unique").on(t.id, t.familyId),
  index("library_works_duplicate_idx").on(t.familyId, t.kind, t.normalizedTitle),
  index("library_works_family_created_idx").on(t.familyId, t.createdAt, t.id),
  foreignKey({ columns: [t.createdByMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }),
  foreignKey({ columns: [t.updatedByMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }),
  check("library_works_title_length", sql`char_length(btrim(${t.title})) BETWEEN 1 AND 200`),
  check("library_works_creator_length", sql`${t.creator} IS NULL OR char_length(${t.creator}) BETWEEN 1 AND 200`),
  check("library_works_url", sql`${t.referenceUrl} IS NULL OR (char_length(${t.referenceUrl}) BETWEEN 1 AND 2048 AND ${t.referenceUrl} ~* '^https?://[^[:space:]]+$')`),
  check("library_works_year", sql`${t.year} IS NULL OR ${t.year} BETWEEN 1 AND 9999`),
  check("library_works_runtime", sql`${t.runtimeMinutes} IS NULL OR ${t.runtimeMinutes} BETWEEN 1 AND 1440`),
  check("library_works_synopsis", sql`${t.synopsis} IS NULL OR char_length(${t.synopsis}) BETWEEN 1 AND 5000`),
  check("library_works_cast", sql`library_cast_is_valid(${t.cast})`),
  check("library_works_genres", sql.raw(genresCheckSql())),
  check("library_works_kind", sql`${t.kind} = 'movie'`),
  check("library_works_version", sql`${t.version} > 0`),
]);

export const libraryPersonal = pgTable("library_personal", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull(),
  workId: uuid("work_id").notNull(),
  memberId: uuid("member_id").notNull(),
  status: text("status"),
  rating: integer("rating"),
  version: integer("version").notNull().default(1),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("library_personal_work_member_unique").on(t.workId, t.memberId),
  index("library_personal_member_status_idx").on(t.familyId, t.memberId, t.status),
  foreignKey({ columns: [t.workId, t.familyId], foreignColumns: [libraryWorks.id, libraryWorks.familyId] }),
  foreignKey({ columns: [t.memberId, t.familyId], foreignColumns: [members.id, members.familyId] }),
  check("library_personal_status", sql`${t.status} IS NULL OR ${t.status} IN ('pending', 'in_progress', 'finished')`),
  check("library_personal_rating", sql`${t.rating} IS NULL OR ${t.rating} BETWEEN 1 AND 5`),
  check("library_personal_version", sql`${t.version} > 0`),
]);

export const libraryContributions = pgTable("library_contributions", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull(),
  workId: uuid("work_id").notNull(),
  authorMemberId: uuid("author_member_id").notNull(),
  body: text("body").notNull(),
  spoiler: boolean("spoiler").notNull().default(false),
  experienceYear: integer("experience_year"),
  experienceMonth: integer("experience_month"),
  experienceDay: integer("experience_day"),
  version: integer("version").notNull().default(1),
  retiredAt: timestamp("retired_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("library_contributions_id_family_unique").on(t.id, t.familyId),
  index("library_contributions_work_created_idx").on(t.workId, t.createdAt, t.id),
  foreignKey({ columns: [t.workId, t.familyId], foreignColumns: [libraryWorks.id, libraryWorks.familyId] }),
  foreignKey({ columns: [t.authorMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }),
  check("library_contributions_body_length", sql`char_length(btrim(${t.body})) BETWEEN 1 AND 5000`),
  check("library_contributions_version", sql`${t.version} > 0`),
  check("library_contributions_experience", sql`
    (${t.experienceYear} IS NULL AND ${t.experienceMonth} IS NULL AND ${t.experienceDay} IS NULL)
    OR (${t.experienceYear} BETWEEN 1 AND 9999 AND
      ((${t.experienceMonth} IS NULL AND ${t.experienceDay} IS NULL) OR
       (${t.experienceMonth} BETWEEN 1 AND 12 AND (${t.experienceDay} IS NULL OR
        CASE WHEN ${t.experienceYear} BETWEEN 1 AND 9999 AND ${t.experienceMonth} BETWEEN 1 AND 12
        THEN ${t.experienceDay} BETWEEN 1 AND extract(day from (make_date(${t.experienceYear}, ${t.experienceMonth}, 1) + interval '1 month - 1 day'))
        ELSE false END)))) IS TRUE`),
]);

export const libraryCompanions = pgTable("library_companions", {
  familyId: uuid("family_id").notNull(),
  contributionId: uuid("contribution_id").notNull(),
  memberId: uuid("member_id").notNull(),
}, (t) => [
  uniqueIndex("library_companions_unique").on(t.contributionId, t.memberId),
  foreignKey({ columns: [t.contributionId, t.familyId], foreignColumns: [libraryContributions.id, libraryContributions.familyId] }),
  foreignKey({ columns: [t.memberId, t.familyId], foreignColumns: [members.id, members.familyId] }),
]);


export const mealGroupKindEnum = pgEnum("meal_group_kind", ["home", "packed", "shared"]);
export const mealParticipationEnum = pgEnum("meal_participation", ["home", "packed", "away", "unknown"]);

export const mealGroups = pgTable("meal_groups", {
  id: uuid("id").primaryKey().defaultRandom(),
  slotId: uuid("slot_id").notNull().references(() => mealSlots.id, { onDelete: "cascade" }),
  kind: mealGroupKindEnum("kind").notNull(),
  name: varchar("name", { length: 80 }).notNull(),
  isDefault: boolean("is_default").notNull().default(false),
  followsHome: boolean("follows_home").notNull().default(false),
  suggestionId: uuid("suggestion_id").references(() => mealSuggestions.id),
  confirmedByMemberId: uuid("confirmed_by_member_id").references(() => members.id),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  version: integer("version").notNull().default(0),
  createdAt: createdAt(), updatedAt: updatedAt(),
}, table => [index("meal_groups_slot_idx").on(table.slotId), uniqueIndex("meal_groups_default_unique").on(table.slotId, table.kind).where(sql`${table.isDefault} = true`)]);

export const mealDistributions = pgTable("meal_distributions", {
  slotId: uuid("slot_id").primaryKey().references(() => mealSlots.id, { onDelete: "cascade" }),
  participants: jsonb("participants").$type<Participation[]>().notNull(),
  adjusted: boolean("adjusted").notNull().default(false),
  updatedByMemberId: uuid("updated_by_member_id").references(() => members.id),
  createdAt: createdAt(), updatedAt: updatedAt(),
});

export const mealExceptions = pgTable("meal_exceptions", {
  slotId: uuid("slot_id").notNull().references(() => mealSlots.id, { onDelete: "cascade" }),
  memberId: uuid("member_id").notNull().references(() => members.id),
  status: mealParticipationEnum("status").notNull(),
  groupId: uuid("group_id").references(() => mealGroups.id, { onDelete: "set null" }),
  updatedByMemberId: uuid("updated_by_member_id").notNull().references(() => members.id),
  updatedAt: updatedAt(),
}, table => [uniqueIndex("meal_exceptions_unique").on(table.slotId, table.memberId)]);

export const mealRoutines = pgTable("meal_routines", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  memberId: uuid("member_id").notNull().references(() => members.id),
  mealType: mealTypeEnum("meal_type").notNull(),
  startsOn: date("starts_on", { mode: "string" }).notNull(),
  name: varchar("name", { length: 80 }).notNull().default("Rutina habitual"),
  weekdays: jsonb("weekdays").$type<WeeklyParticipation>().notNull(),
  updatedByMemberId: uuid("updated_by_member_id").notNull().references(() => members.id),
  createdAt: createdAt(), updatedAt: updatedAt(),
}, table => [uniqueIndex("meal_routines_version_unique").on(table.memberId, table.mealType, table.startsOn), index("meal_routines_family_idx").on(table.familyId, table.startsOn)]);


export const mealIdeas = pgTable("meal_ideas", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  authorMemberId: uuid("author_member_id").notNull().references(() => members.id),
  title: varchar("title", { length: 160 }).notNull(),
  normalizedTitle: varchar("normalized_title", { length: 160 }).notNull().default(""),
  note: varchar("note", { length: 1000 }),
  mealTypes: jsonb("meal_types").$type<(typeof MEAL_TYPES)[number][]>().notNull().default([]),
  packedSuitable: boolean("packed_suitable").notNull().default(false),
  yieldText: varchar("yield_text", { length: 100 }),
  preparation: text("preparation"),
  updatedByMemberId: uuid("updated_by_member_id").references(() => members.id),
  version: integer("version").notNull().default(1),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  mergedIntoId: uuid("merged_into_id"),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  createdAt: createdAt(), updatedAt: updatedAt(),
}, table => [foreignKey({ columns: [table.updatedByMemberId, table.familyId], foreignColumns: [members.id, members.familyId], name: "meal_ideas_editor_family_fk" }), uniqueIndex("meal_ideas_family_id_unique").on(table.familyId, table.id), index("meal_ideas_family_idx").on(table.familyId, table.archivedAt), index("meal_ideas_catalog_order_idx").on(table.familyId, table.lastUsedAt), index("meal_ideas_merged_idx").on(table.mergedIntoId)]);

export const sportsFootballResults = pgTable("sports_football_results", {
  eventId: uuid("event_id").primaryKey().references(() => sportsEvents.id, { onDelete: "restrict" }),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  homeGoals: integer("home_goals").notNull(),
  awayGoals: integer("away_goals").notNull(),
  source: varchar("source", { length: 1000 }).notNull(),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
  updatedByMemberId: uuid("updated_by_member_id").notNull().references(() => members.id),
  updatedAt: updatedAt(),
}, table => [check("sports_football_results_score", sql`${table.homeGoals} >= 0 AND ${table.awayGoals} >= 0`)]);

export const sportsFootballResolutions = pgTable("sports_football_resolutions", {
  eventId: uuid("event_id").primaryKey(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  kind: varchar("kind", { length: 24 }).notNull().$type<"official_result" | "void_for_prode">(),
  reason: varchar("reason", { length: 500 }),
  source: varchar("source", { length: 1000 }),
  actorMemberId: uuid("actor_member_id").notNull(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  foreignKey({ columns: [table.familyId, table.eventId], foreignColumns: [sportsEvents.familyId, sportsEvents.id], name: "sports_football_resolutions_event_fk" }),
  foreignKey({ columns: [table.actorMemberId, table.familyId], foreignColumns: [members.id, members.familyId], name: "sports_football_resolutions_actor_fk" }),
  check("sports_football_resolutions_shape", sql`(${table.kind} = 'official_result' AND ${table.reason} IS NULL AND ${table.source} IS NOT NULL) OR (${table.kind} = 'void_for_prode' AND length(btrim(${table.reason})) > 0 AND ${table.source} IS NULL)`),
]);

export const sportsFootballResultCorrections = pgTable("sports_football_result_corrections", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  eventId: uuid("event_id").notNull(),
  previousHomeGoals: integer("previous_home_goals").notNull(),
  previousAwayGoals: integer("previous_away_goals").notNull(),
  newHomeGoals: integer("new_home_goals").notNull(),
  newAwayGoals: integer("new_away_goals").notNull(),
  previousSource: varchar("previous_source", { length: 1000 }).notNull(),
  newSource: varchar("new_source", { length: 1000 }).notNull(),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
  actorMemberId: uuid("actor_member_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  foreignKey({ columns: [table.familyId, table.eventId], foreignColumns: [sportsEvents.familyId, sportsEvents.id], name: "sports_football_result_corrections_event_fk" }),
  foreignKey({ columns: [table.actorMemberId, table.familyId], foreignColumns: [members.id, members.familyId], name: "sports_football_result_corrections_actor_fk" }),
  check("sports_football_result_corrections_score", sql`${table.previousHomeGoals} >= 0 AND ${table.previousAwayGoals} >= 0 AND ${table.newHomeGoals} >= 0 AND ${table.newAwayGoals} >= 0`),
]);

export const sportsBlockClosures = pgTable("sports_block_closures", {
  eventId: uuid("event_id").notNull().references(() => sportsEvents.id, {onDelete:"restrict"}),
  familyId: uuid("family_id").notNull().references(() => families.id, {onDelete:"cascade"}),
  block: varchar("block", {length:32}).notNull(),
  closedAt: timestamp("closed_at", {withTimezone:true}).notNull(),
}, table => [uniqueIndex("sports_block_closures_unique").on(table.eventId,table.block),check("sports_block_closures_block",sql`${table.block} IN ('main','preliminaries','early_preliminaries')`)]);
export const sportsPredictions = pgTable("sports_predictions", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, {onDelete:"cascade"}),
  eventId: uuid("event_id").notNull().references(() => sportsEvents.id, {onDelete:"restrict"}),
  fightId: uuid("fight_id").notNull().references(() => sportsFights.id, {onDelete:"restrict"}),
  memberId: uuid("member_id").notNull().references(() => members.id, {onDelete:"restrict"}),
  winnerId: uuid("winner_id").notNull(),
  updatedAt: updatedAt(),
}, table => [uniqueIndex("sports_predictions_member_fight_unique").on(table.familyId,table.memberId,table.fightId)]);
export const sportsFightResults = pgTable("sports_fight_results", {
  fightId: uuid("fight_id").primaryKey().references(() => sportsFights.id, {onDelete:"restrict"}),
  familyId: uuid("family_id").notNull().references(() => families.id, {onDelete:"cascade"}),
  eventId: uuid("event_id").notNull().references(() => sportsEvents.id, {onDelete:"restrict"}),
  outcome: varchar("outcome", {length:16}).notNull().$type<"winner"|"draw"|"no_contest"|"cancelled">(),
  winnerId: uuid("winner_id"),
  source: varchar("source", {length:1000}).notNull(),
  checkedAt: timestamp("checked_at", {withTimezone:true}).notNull(),
  updatedByMemberId: uuid("updated_by_member_id").notNull().references(() => members.id),
  updatedAt: updatedAt(),
}, table => [check("sports_fight_results_outcome",sql`(${table.outcome} = 'winner' AND ${table.winnerId} IS NOT NULL) OR (${table.outcome} IN ('draw','no_contest','cancelled') AND ${table.winnerId} IS NULL)`)]);
export const sportsUfcOdds = pgTable("sports_ufc_odds", {
  familyId: uuid("family_id").notNull(),
  eventId: uuid("event_id").notNull(),
  fightId: uuid("fight_id").primaryKey().notNull(),
  firstDecimalOdds: numeric("first_decimal_odds", { precision: 9, scale: 4 }).notNull(),
  secondDecimalOdds: numeric("second_decimal_odds", { precision: 9, scale: 4 }).notNull(),
  bookmaker: varchar("bookmaker", { length: 120 }).notNull(),
  source: varchar("source", { length: 1000 }).notNull(),
  referenceAt: timestamp("reference_at", { withTimezone: true }).notNull(),
  updatedByMemberId: uuid("updated_by_member_id").notNull(),
  updatedAt: updatedAt(),
}, table => [
  foreignKey({ columns: [table.familyId, table.eventId], foreignColumns: [sportsEvents.familyId, sportsEvents.id], name: "sports_ufc_odds_event_family_fk" }),
  foreignKey({ columns: [table.familyId, table.fightId], foreignColumns: [sportsFights.familyId, sportsFights.id], name: "sports_ufc_odds_fight_family_fk" }),
  foreignKey({ columns: [table.updatedByMemberId, table.familyId], foreignColumns: [members.id, members.familyId], name: "sports_ufc_odds_updated_by_family_fk" }),
  index("sports_ufc_odds_family_event_idx").on(table.familyId, table.eventId),
  check("sports_ufc_odds_decimal_check", sql`${table.firstDecimalOdds} > 1 AND ${table.secondDecimalOdds} > 1`),
]);

// Champions football choices are accessed through session-validating SQL functions.
export const sportsFootballClosures = pgTable("sports_football_closures", {
  eventId: uuid("event_id").primaryKey(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  closedAt: timestamp("closed_at", { withTimezone: true }).notNull(),
}, table => [
  foreignKey({ columns: [table.familyId, table.eventId], foreignColumns: [sportsEvents.familyId, sportsEvents.id], name: "sports_football_closures_event_fk" }),
]);
export const sportsFootballPredictions = pgTable("sports_football_predictions", {
  eventId: uuid("event_id").notNull(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  memberId: uuid("member_id").notNull(),
  choice: varchar("choice", { length: 4 }).notNull().$type<"home" | "draw" | "away">(),
  updatedAt: updatedAt(),
}, table => [
  uniqueIndex("sports_football_predictions_member_event_unique").on(table.eventId, table.memberId),
  foreignKey({ columns: [table.familyId, table.eventId], foreignColumns: [sportsEvents.familyId, sportsEvents.id], name: "sports_football_predictions_event_fk" }),
  foreignKey({ columns: [table.memberId, table.familyId], foreignColumns: [members.id, members.familyId], name: "sports_football_predictions_member_fk" }),
  check("sports_football_predictions_choice", sql`${table.choice} IN ('home','draw','away')`),
]);

export const sportsRiverLineups = pgTable("sports_river_lineups", {
  eventId: uuid("event_id").primaryKey(),
  familyId: uuid("family_id").notNull(),
  body: text("body").notNull(),
  source: varchar("source", { length: 1000 }).notNull(),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
  updatedByMemberId: uuid("updated_by_member_id").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [
  foreignKey({ columns: [table.familyId, table.eventId], foreignColumns: [sportsEvents.familyId, sportsEvents.id], name: "sports_river_lineups_event_family_fk" }).onDelete("restrict"),
  foreignKey({ columns: [table.updatedByMemberId, table.familyId], foreignColumns: [members.id, members.familyId], name: "sports_river_lineups_author_family_fk" }).onDelete("restrict"),
  check("sports_river_lineups_body", sql`char_length(btrim(${table.body})) BETWEEN 1 AND 4000`),
  check("sports_river_lineups_source", sql`${table.source} ~ '^https://'`),
]);

export const sportsRiverInsights = pgTable("sports_river_insights", {
  eventId: uuid("event_id").primaryKey(),
  familyId: uuid("family_id").notNull(),
  statistics: jsonb("statistics").$type<import("@/lib/sports/river-insights-rules").RiverStatistics>(),
  curiosities: jsonb("curiosities").$type<import("@/lib/sports/river-insights-rules").RiverCuriosities>(),
  updatedByMemberId: uuid("updated_by_member_id").notNull(),
  updatedAt: updatedAt(),
}, table => [
  foreignKey({columns:[table.familyId,table.eventId],foreignColumns:[sportsEvents.familyId,sportsEvents.id],name:"sports_river_insights_event_family_fk"}).onDelete("restrict"),
  foreignKey({columns:[table.updatedByMemberId,table.familyId],foreignColumns:[members.id,members.familyId],name:"sports_river_insights_author_family_fk"}).onDelete("restrict"),
]);

// Training ownership follows the family profile across devices and recovery.
export const trainingRoutines = pgTable("training_routines", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id),
  ownerMemberId: uuid("owner_member_id").notNull(),
  name: text("name").notNull(),
  blocks: jsonb("blocks").$type<import("@/lib/training/types").TrainingBlock[]>().notNull(),
  operationKey: uuid("operation_key").notNull(),
  creationHash: varchar("creation_hash", { length: 64 }).notNull(),
  version: integer("version").notNull().default(1),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: createdAt(), updatedAt: updatedAt(),
}, (t) => [
  foreignKey({ columns: [t.ownerMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }),
  uniqueIndex("training_routines_owner_operation_unique").on(t.ownerMemberId, t.operationKey),
  uniqueIndex("training_routines_identity_unique").on(t.id, t.ownerMemberId, t.familyId),
  index("training_routines_active_page_idx").on(t.ownerMemberId, t.familyId, t.createdAt.desc(), t.id.desc()).where(sql`${t.archivedAt} IS NULL`),
  index("training_routines_archived_page_idx").on(t.ownerMemberId, t.familyId, t.createdAt.desc(), t.id.desc()).where(sql`${t.archivedAt} IS NOT NULL`),
  check("training_routines_name", sql`char_length(btrim(${t.name})) BETWEEN 1 AND 120`),
  check("training_routines_blocks", sql`public.training_blocks_valid(${t.blocks})`),
  check("training_routines_version", sql`${t.version} > 0`),
  check("training_routines_hash", sql`${t.creationHash} ~ '^[0-9a-f]{64}$'`),
]);
export const trainingSessions = pgTable("training_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id),
  ownerMemberId: uuid("owner_member_id").notNull(),
  sourceRoutineId: uuid("source_routine_id").notNull(),
  name: text("name").notNull(),
  blocks: jsonb("blocks").$type<import("@/lib/training/types").TrainingBlock[]>().notNull(),
  performedOn: date("performed_on", { mode: "string" }).notNull(),
  durationSeconds: integer("duration_seconds"),
  effort: integer("effort"),
  note: text("note").notNull().default(""),
  operationKey: uuid("operation_key").notNull(),
  creationHash: varchar("creation_hash", { length: 64 }).notNull(),
  version: integer("version").notNull().default(1),
  createdAt: createdAt(), updatedAt: updatedAt(),
}, (t) => [
  foreignKey({ columns: [t.ownerMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }),
  foreignKey({ columns: [t.sourceRoutineId, t.ownerMemberId, t.familyId], foreignColumns: [trainingRoutines.id, trainingRoutines.ownerMemberId, trainingRoutines.familyId] }),
  uniqueIndex("training_sessions_owner_operation_unique").on(t.ownerMemberId, t.operationKey),
  index("training_sessions_page_idx").on(t.ownerMemberId, t.familyId, t.performedOn.desc(), t.createdAt.desc(), t.id.desc()),
  check("training_sessions_name", sql`char_length(btrim(${t.name})) BETWEEN 1 AND 120`),
  check("training_sessions_blocks", sql`public.training_blocks_valid(${t.blocks})`),
  check("training_sessions_duration", sql`${t.durationSeconds} BETWEEN 1 AND 86400`),
  check("training_sessions_effort", sql`${t.effort} BETWEEN 1 AND 10`),
  check("training_sessions_note", sql`char_length(${t.note}) <= 2000`),
  check("training_sessions_date", sql`${t.performedOn} BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'`),
  check("training_sessions_version", sql`${t.version} > 0`),
  check("training_sessions_hash", sql`${t.creationHash} ~ '^[0-9a-f]{64}$'`),
]);


export const recipeSections = pgTable("recipe_sections", {
  id: uuid("id").primaryKey(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  ideaId: uuid("idea_id").notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  preparation: text("preparation"),
  position: integer("position").notNull(),
}, table => [
  foreignKey({ columns: [table.familyId, table.ideaId], foreignColumns: [mealIdeas.familyId, mealIdeas.id], name: "recipe_sections_family_idea_fk" }).onDelete("cascade"),
  uniqueIndex("recipe_sections_family_idea_id_unique").on(table.familyId, table.ideaId, table.id),
  index("recipe_sections_idea_order_idx").on(table.ideaId, table.position),
  check("recipe_sections_position_check", sql`${table.position} >= 0 AND ${table.position} < 20`),
  check("recipe_sections_name_check", sql`length(trim(${table.name})) > 0`),
  check("recipe_sections_preparation_check", sql`${table.preparation} IS NULL OR length(${table.preparation}) <= 20000`),
]);

export const recipeIngredients = pgTable("recipe_ingredients", {
  sectionId: uuid("section_id"),
  id: uuid("id").primaryKey(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  ideaId: uuid("idea_id").notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  quantity: varchar("quantity", { length: 100 }),
  position: integer("position").notNull(),
}, table => [
  foreignKey({ columns: [table.familyId, table.ideaId], foreignColumns: [mealIdeas.familyId, mealIdeas.id], name: "recipe_ingredients_family_idea_fk" }).onDelete("cascade"),
  foreignKey({ columns: [table.familyId, table.ideaId, table.sectionId], foreignColumns: [recipeSections.familyId, recipeSections.ideaId, recipeSections.id], name: "recipe_ingredients_section_fk" }),
  index("recipe_ingredients_idea_order_idx").on(table.ideaId, table.position),
  check("recipe_ingredients_position_check", sql`${table.position} >= 0 AND ${table.position} < 100`),
  check("recipe_ingredients_name_check", sql`length(trim(${table.name})) > 0`),
]);

export const recipeShoppingOperations = pgTable("recipe_shopping_operations", {
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  operationId: uuid("operation_id").notNull(),
  memberId: uuid("member_id").notNull().references(() => members.id),
  listId: uuid("list_id").notNull(),
  fingerprint: varchar("fingerprint", { length: 64 }).notNull(),
  result: jsonb("result").$type<{ listId: string; added: number; edited: number }>().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, table => [foreignKey({ columns: [table.memberId, table.familyId], foreignColumns: [members.id, members.familyId], name: "recipe_shopping_operations_member_family_fk" }).onDelete("cascade"), uniqueIndex("recipe_shopping_operations_unique").on(table.familyId, table.operationId), index("recipe_shopping_operations_expiry_idx").on(table.expiresAt)]);


export const recipeTags = pgTable("recipe_tags", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  normalizedName: text("normalized_name").notNull(),
}, table => [
  uniqueIndex("recipe_tags_family_name_unique").on(table.familyId, table.normalizedName),
  uniqueIndex("recipe_tags_family_id_unique").on(table.familyId, table.id),
  check("recipe_tags_name_check", sql`char_length(${table.name}) between 1 and 40`),
]);
export const recipeTagLinks = pgTable("recipe_tag_links", {
  familyId: uuid("family_id").notNull(),
  recipeId: uuid("recipe_id").notNull(),
  tagId: uuid("tag_id").notNull(),
}, table => [
  uniqueIndex("recipe_tag_links_unique").on(table.familyId, table.recipeId, table.tagId),
  index("recipe_tag_links_tag_recipe_idx").on(table.familyId, table.tagId, table.recipeId),
  foreignKey({ columns: [table.familyId, table.recipeId], foreignColumns: [mealIdeas.familyId, mealIdeas.id], name: "recipe_tag_links_family_recipe_fk" }).onDelete("cascade"),
  foreignKey({ columns: [table.familyId, table.tagId], foreignColumns: [recipeTags.familyId, recipeTags.id], name: "recipe_tag_links_family_tag_fk" }).onDelete("cascade"),
]);

// Diary tables are additive: the legacy session contract remains unchanged.
export const trainingDiaryState = pgTable("training_diary_state", {
  singleton: boolean("singleton").primaryKey().default(true),
  transitionedAt: timestamp("transitioned_at", { withTimezone: true }),
}, t => [check("training_diary_singleton", sql`${t.singleton} = true`)]);
export const trainingDiaryRevisions = pgTable("training_diary_revisions", {
  ownerMemberId: uuid("owner_member_id").primaryKey(), familyId: uuid("family_id").notNull(),
  revision: bigint("revision", { mode: "bigint" }).notNull().default(sql`0`),
}, t => [foreignKey({ columns: [t.ownerMemberId, t.familyId], foreignColumns: [members.id, members.familyId] })]);
export const trainingEntries = pgTable("training_entries", {
  id: uuid("id").primaryKey().defaultRandom(), familyId: uuid("family_id").notNull(), ownerMemberId: uuid("owner_member_id").notNull(),
  date: date("date", { mode: "string" }).notNull(), kind: text("kind").$type<"training" | "rest">().notNull(),
  plan: jsonb("plan").$type<import("@/lib/training/diary").DiaryContent | null>(),
  result: jsonb("result").$type<import("@/lib/training/diary").DiaryContent | null>(),
  disposition: text("disposition").notNull().default("open"), sourceRoutineId: uuid("source_routine_id"),
  version: integer("version").notNull().default(1), archivedAt: timestamp("archived_at", { withTimezone: true }),
  searchText: text("search_text").notNull().default(""), createdAt: createdAt(), updatedAt: updatedAt(),
}, t => [
  check("training_activity_date", sql`public.training_activity_date_valid(${t.date},${t.plan},${t.result})`),
  foreignKey({ columns: [t.ownerMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }),
  foreignKey({ columns: [t.sourceRoutineId, t.ownerMemberId, t.familyId], foreignColumns: [trainingRoutines.id, trainingRoutines.ownerMemberId, trainingRoutines.familyId] }).onDelete("restrict"),
  uniqueIndex("training_entries_identity_unique").on(t.id, t.ownerMemberId, t.familyId),
  uniqueIndex("training_entries_rest_unique").on(t.ownerMemberId, t.familyId, t.date).where(sql`${t.kind}='rest' AND ${t.archivedAt} IS NULL`),
  index("training_entries_page_idx").on(t.ownerMemberId, t.familyId, t.date.desc(), t.id.desc()),
  index("training_entries_search_idx").using("gin", t.searchText.op("gin_trgm_ops")),
  check("training_entries_date", sql`${t.date} BETWEEN DATE '1900-01-01' AND DATE '2200-12-31'`),
  check("training_entries_kind", sql`${t.kind} IN ('training','rest')`),
  check("training_entries_content", sql`(${t.plan} IS NOT NULL OR ${t.result} IS NOT NULL) AND public.training_diary_content_valid(${t.plan},${t.kind}) AND public.training_diary_content_valid(${t.result},${t.kind})`),
  check("training_entries_disposition", sql`${t.disposition} IN ('open','skipped') AND (${t.disposition}='open' OR (${t.plan} IS NOT NULL AND ${t.result} IS NULL))`),
  check("training_entries_version", sql`${t.version}>0`),
]);
export const trainingDiaryOperations = pgTable("training_diary_operations", {
  id: uuid("id").primaryKey().defaultRandom(), familyId: uuid("family_id").notNull(), ownerMemberId: uuid("owner_member_id").notNull(),
  operationKey: uuid("operation_key").notNull(), hash: varchar("hash", { length: 64 }).notNull(),
  entryId: uuid("entry_id").notNull(), action: text("action").notNull(), confirmedVersion: integer("confirmed_version").notNull(), createdAt: createdAt(),
}, t => [
  foreignKey({ columns: [t.entryId, t.ownerMemberId, t.familyId], foreignColumns: [trainingEntries.id, trainingEntries.ownerMemberId, trainingEntries.familyId] }).onDelete("restrict"),
  uniqueIndex("training_diary_operation_unique").on(t.ownerMemberId, t.operationKey),
  check("training_diary_operation_hash", sql`${t.hash} ~ '^[0-9a-f]{64}$'`),
]);

// Gallery metadata only. Private object paths never leave server handlers.
export const galleryDrawings = pgTable("gallery_drawings", {
  id: uuid("id").primaryKey().defaultRandom(), familyId: uuid("family_id").notNull(), authorMemberId: uuid("author_member_id").notNull(),
  status: galleryDrawingStatusEnum("status").notNull().default("pending"), originalName: varchar("original_name", { length: 255 }).notNull(),
  originalSha256: varchar("original_sha256", { length: 64 }), originalBytes: bigint("original_bytes", { mode: "number" }).notNull(),
  pendingPath: text("pending_path"),
  sourceMimeType: varchar("source_mime_type", { length: 32 }).notNull(), width: integer("width"), height: integer("height"),
  displayPath: text("display_path"), thumbnailPath: text("thumbnail_path"), displayBytes: bigint("display_bytes", { mode: "number" }),
  thumbnailBytes: bigint("thumbnail_bytes", { mode: "number" }), version: integer("version").notNull().default(1),
  archivedAt: timestamp("archived_at", { withTimezone: true }), createdAt: createdAt(), updatedAt: updatedAt(),
}, t => [
  foreignKey({ columns: [t.authorMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }).onDelete("cascade"),
  uniqueIndex("gallery_drawings_id_family_author_unique").on(t.id, t.familyId, t.authorMemberId),
  uniqueIndex("gallery_drawings_family_hash_unique").on(t.familyId, t.originalSha256).where(sql`${t.originalSha256} IS NOT NULL`),
  index("gallery_drawings_author_page_idx").on(t.familyId, t.authorMemberId, t.createdAt.desc(), t.id.desc()),
  check("gallery_drawings_hash_format", sql`${t.originalSha256} IS NULL OR ${t.originalSha256} ~ '^[0-9a-f]{64}$'`),
  check("gallery_drawings_input_bytes", sql`${t.originalBytes} > 0 AND ${t.originalBytes} <= 26214400`),
  check("gallery_drawings_mime", sql`${t.sourceMimeType} IN ('image/png','image/jpeg')`),
  check("gallery_drawings_dimensions", sql`(${t.width} IS NULL AND ${t.height} IS NULL) OR (${t.width} BETWEEN 1 AND 40000000 AND ${t.height} BETWEEN 1 AND 40000000 AND ${t.width}::bigint * ${t.height} <= 40000000)`),
  check("gallery_drawings_derived_paths", sql`(${t.status} <> 'ready' OR (${t.displayPath} IS NOT NULL AND ${t.thumbnailPath} IS NOT NULL AND ${t.displayBytes} > 0 AND ${t.thumbnailBytes} > 0 AND ${t.width} IS NOT NULL AND ${t.height} IS NOT NULL))`),
  check("gallery_drawings_version", sql`${t.version} > 0`),
]);

export const galleryCollections = pgTable("gallery_collections", {
  id: uuid("id").primaryKey().defaultRandom(), familyId: uuid("family_id").notNull(), ownerMemberId: uuid("owner_member_id").notNull(),
  title: varchar("title", { length: 120 }).notNull(), description: varchar("description", { length: 500 }).notNull().default(""),
  version: integer("version").notNull().default(1), archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdAt: createdAt(), updatedAt: updatedAt(),
}, t => [
  foreignKey({ columns: [t.ownerMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }).onDelete("cascade"),
  uniqueIndex("gallery_collections_id_family_owner_unique").on(t.id, t.familyId, t.ownerMemberId),
  index("gallery_collections_owner_page_idx").on(t.familyId, t.ownerMemberId, t.updatedAt.desc(), t.id.desc()),
  check("gallery_collections_title_nonempty", sql`length(btrim(${t.title})) BETWEEN 1 AND 120`),
  check("gallery_collections_description_length", sql`length(${t.description}) <= 500`),
  check("gallery_collections_version", sql`${t.version} > 0`),
]);

export const galleryCollectionDrawings = pgTable("gallery_collection_drawings", {
  familyId: uuid("family_id").notNull(), ownerMemberId: uuid("owner_member_id").notNull(),
  collectionId: uuid("collection_id").notNull(), drawingId: uuid("drawing_id").notNull(), createdAt: createdAt(),
}, t => [
  foreignKey({ columns: [t.collectionId, t.familyId, t.ownerMemberId], foreignColumns: [galleryCollections.id, galleryCollections.familyId, galleryCollections.ownerMemberId] }).onDelete("cascade"),
  foreignKey({ columns: [t.drawingId, t.familyId, t.ownerMemberId], foreignColumns: [galleryDrawings.id, galleryDrawings.familyId, galleryDrawings.authorMemberId] }).onDelete("cascade"),
  uniqueIndex("gallery_collection_drawings_unique").on(t.collectionId, t.drawingId),
  index("gallery_collection_drawings_page_idx").on(t.collectionId, t.createdAt, t.drawingId),
]);

export const galleryInvitations = pgTable("gallery_invitations", {
  id: uuid("id").primaryKey().defaultRandom(), familyId: uuid("family_id").notNull(), ownerMemberId: uuid("owner_member_id").notNull(),
  collectionId: uuid("collection_id").notNull(), createdByMemberId: uuid("created_by_member_id").notNull(),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(), expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  redeemedAt: timestamp("redeemed_at", { withTimezone: true }), revokedAt: timestamp("revoked_at", { withTimezone: true }), createdAt: createdAt(),
}, t => [
  foreignKey({ columns: [t.collectionId, t.familyId, t.ownerMemberId], foreignColumns: [galleryCollections.id, galleryCollections.familyId, galleryCollections.ownerMemberId] }).onDelete("cascade"),
  foreignKey({ columns: [t.createdByMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }).onDelete("cascade"),
  uniqueIndex("gallery_invitations_id_family_collection_unique").on(t.id, t.familyId, t.collectionId),
  index("gallery_invitations_owner_active_idx").on(t.familyId, t.ownerMemberId, t.createdAt.desc()),
  check("gallery_invitations_token_hash", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
]);

export const galleryGuestSessions = pgTable("gallery_guest_sessions", {
  id: uuid("id").primaryKey().defaultRandom(), familyId: uuid("family_id").notNull(), collectionId: uuid("collection_id").notNull(),
  invitationId: uuid("invitation_id").notNull(), sessionHash: varchar("session_hash", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(), revokedAt: timestamp("revoked_at", { withTimezone: true }), createdAt: createdAt(),
}, t => [
  foreignKey({ columns: [t.invitationId, t.familyId, t.collectionId], foreignColumns: [galleryInvitations.id, galleryInvitations.familyId, galleryInvitations.collectionId] }).onDelete("cascade"),
  index("gallery_guest_sessions_invitation_idx").on(t.invitationId, t.expiresAt),
  check("gallery_guest_sessions_hash", sql`${t.sessionHash} ~ '^[0-9a-f]{64}$'`),
]);

export const galleryShares = pgTable("gallery_shares", {
  id: uuid("id").primaryKey().defaultRandom(), familyId: uuid("family_id").notNull(),
  createdByMemberId: uuid("created_by_member_id").notNull(), collectionId: uuid("collection_id"), collectionOwnerMemberId: uuid("collection_owner_member_id"),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(), expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }), createdAt: createdAt(),
}, t => [
  foreignKey({ columns: [t.createdByMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }).onDelete("cascade"),
  foreignKey({ columns: [t.collectionId, t.familyId, t.collectionOwnerMemberId], foreignColumns: [galleryCollections.id, galleryCollections.familyId, galleryCollections.ownerMemberId] }).onDelete("cascade"),
  uniqueIndex("gallery_shares_id_family_unique").on(t.id, t.familyId),
  index("gallery_shares_family_created_idx").on(t.familyId, t.createdAt.desc()),
  check("gallery_shares_scope_owner", sql`(${t.collectionId} IS NULL AND ${t.collectionOwnerMemberId} IS NULL) OR (${t.collectionId} IS NOT NULL AND ${t.collectionOwnerMemberId} IS NOT NULL)`),
  check("gallery_shares_token_hash", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
]);

export const galleryShareDrawings = pgTable("gallery_share_drawings", {
  shareId: uuid("share_id").notNull(), familyId: uuid("family_id").notNull(), authorMemberId: uuid("author_member_id").notNull(), drawingId: uuid("drawing_id").notNull(),
  position: integer("position").notNull(), invalidatedAt: timestamp("invalidated_at", { withTimezone: true }), createdAt: createdAt(),
}, t => [
  foreignKey({ columns: [t.shareId, t.familyId], foreignColumns: [galleryShares.id, galleryShares.familyId] }).onDelete("cascade"),
  foreignKey({ columns: [t.drawingId, t.familyId, t.authorMemberId], foreignColumns: [galleryDrawings.id, galleryDrawings.familyId, galleryDrawings.authorMemberId] }).onDelete("cascade"),
  uniqueIndex("gallery_share_drawings_unique").on(t.shareId, t.drawingId),
  uniqueIndex("gallery_share_drawings_position_unique").on(t.shareId, t.position),
  index("gallery_share_drawings_page_idx").on(t.shareId, t.position, t.drawingId),
  check("gallery_share_drawings_position", sql`${t.position} >= 0`),
]);

export const galleryShareSessions = pgTable("gallery_share_sessions", {
  id: uuid("id").primaryKey().defaultRandom(), familyId: uuid("family_id").notNull(), shareId: uuid("share_id").notNull(),
  sessionHash: varchar("session_hash", { length: 64 }).notNull().unique(), expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }), createdAt: createdAt(),
}, t => [
  foreignKey({ columns: [t.shareId, t.familyId], foreignColumns: [galleryShares.id, galleryShares.familyId] }).onDelete("cascade"),
  index("gallery_share_sessions_share_idx").on(t.shareId, t.expiresAt),
  check("gallery_share_sessions_hash", sql`${t.sessionHash} ~ '^[0-9a-f]{64}$'`),
]);

// Public forecast data; membership and personal preferences live separately.
export const weatherPlaces = pgTable("weather_places", {
  id: integer("id").primaryKey(),
  name: text("name").notNull(),
  province: text("province").notNull(),
  country: text("country").notNull(),
  countryCode: text("country_code").notNull(),
  latitude: numeric("latitude").notNull(),
  longitude: numeric("longitude").notNull(),
  timezone: text("timezone").notNull(),
});
export const weatherCache = pgTable("weather_cache", {
  key: text("key").primaryKey(),
  placeId: integer("place_id").notNull().references(() => weatherPlaces.id),
  payload: jsonb("payload").$type<import("@/lib/weather/types").Forecast>(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  leaseToken: uuid("lease_token"),
  retryAt: timestamp("retry_at", { withTimezone: true }),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull().defaultNow(),
});

export const weatherFamilyPlaces = pgTable("weather_family_places", {
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  placeId: integer("place_id").notNull().references(() => weatherPlaces.id),
}, table => [uniqueIndex("weather_family_place_unique").on(table.familyId, table.placeId)]);
export const weatherPreferences = pgTable("weather_preferences", {
  memberId: uuid("member_id").primaryKey(),
  familyId: uuid("family_id").notNull(),
  placeId: integer("place_id").notNull(),
}, table => [
  foreignKey({ columns: [table.memberId, table.familyId], foreignColumns: [members.id, members.familyId], name: "weather_preference_member_family_fk" }).onDelete("cascade"),
  foreignKey({ columns: [table.familyId, table.placeId], foreignColumns: [weatherFamilyPlaces.familyId, weatherFamilyPlaces.placeId], name: "weather_preference_family_place_fk" }).onDelete("cascade"),
]);
export const weatherSearchCache = pgTable("weather_search_cache", {
  key: text("key").primaryKey(),
  places: jsonb("places").$type<import("@/lib/weather/types").WeatherPlace[]>().notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});
export const weatherSearchLimits = pgTable("weather_search_limits", {
  memberId: uuid("member_id").primaryKey().references(() => members.id, { onDelete: "cascade" }),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull().defaultNow(),
  attempts: integer("attempts").notNull().default(0),
});

// Personal timer configuration, independent of diary entries and routine snapshots.
export const trainingTimerPreferences = pgTable("training_timer_preferences", {
  ownerMemberId: uuid("owner_member_id").primaryKey(), familyId: uuid("family_id").notNull(),
  mode: text("mode").$type<import("@/lib/training/timer-config").TimerMode>().notNull().default("hiit"), sound: boolean("sound").notNull().default(true),
}, t => [foreignKey({ columns: [t.ownerMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }), check("training_timer_mode", sql`${t.mode} IN ('hiit','blocks','strength')`)]);
export const trainingTimerDrafts = pgTable("training_timer_drafts", {
  ownerMemberId: uuid("owner_member_id").primaryKey(), familyId: uuid("family_id").notNull(),
  config: jsonb("config").$type<import("@/lib/training/timer-config").BlockTimerDraftConfig>().notNull(),
  // Deliberately not a foreign key: deleting a saved circuit must preserve drafts.
  sourceSaved: jsonb("source_saved").$type<import("@/lib/training/timer-config").TimerSource>(),
  version: integer("version").notNull().default(1),
}, t => [foreignKey({ columns: [t.ownerMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }), check("training_timer_draft_version", sql`${t.version}>0`)]);
export const trainingTimerSaved = pgTable("training_timer_saved", {
  id: uuid("id").primaryKey().defaultRandom(), ownerMemberId: uuid("owner_member_id").notNull(), familyId: uuid("family_id").notNull(),
  name: text("name").notNull(), config: jsonb("config").$type<import("@/lib/training/block-timer").BlockTimerConfig>().notNull(),
  version: integer("version").notNull().default(1), updatedAt: updatedAt(),
}, t => [foreignKey({ columns: [t.ownerMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }),
  index("training_timer_saved_page_idx").on(t.ownerMemberId, t.familyId, t.updatedAt.desc(), t.id.desc()),
  check("training_timer_saved_version", sql`${t.version}>0`), check("training_timer_saved_name", sql`char_length(btrim(${t.name})) BETWEEN 1 AND 120`)]);
export const trainingTimerRecent = pgTable("training_timer_recent", {
  id: uuid("id").primaryKey().defaultRandom(), ownerMemberId: uuid("owner_member_id").notNull(), familyId: uuid("family_id").notNull(),
  config: jsonb("config").$type<import("@/lib/training/block-timer").BlockTimerConfig>().notNull(), schemaVersion: integer("schema_version").notNull(),
  fingerprint: varchar("fingerprint", { length: 64 }).notNull(), usedAt: timestamp("used_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [foreignKey({ columns: [t.ownerMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }),
  uniqueIndex("training_timer_recent_fingerprint_unique").on(t.ownerMemberId, t.fingerprint),
  index("training_timer_recent_page_idx").on(t.ownerMemberId, t.familyId, t.usedAt.desc(), t.id.desc()),
  check("training_timer_recent_schema", sql`${t.schemaVersion}>0`), check("training_timer_recent_hash", sql`${t.fingerprint} ~ '^[0-9a-f]{64}$'`)]);
export const trainingTimerOperations = pgTable("training_timer_operations", {
  ownerMemberId: uuid("owner_member_id").notNull(), familyId: uuid("family_id").notNull(), operationId: uuid("operation_id").notNull(),
  fingerprint: varchar("fingerprint", { length: 64 }).notNull(), acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [foreignKey({ columns: [t.ownerMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }),
  uniqueIndex("training_timer_operation_unique").on(t.ownerMemberId, t.operationId), index("training_timer_operation_expiry_idx").on(t.ownerMemberId, t.familyId, t.acceptedAt),
  check("training_timer_operation_hash", sql`${t.fingerprint} ~ '^[0-9a-f]{64}$'`)]);

// Legacy geography tables retained after moving the feature to Juegos Familiares.
// Historical migrations and stored data remain unchanged.
export const geographyAttempts = pgTable("geography_attempts", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull().references(() => families.id, { onDelete: "cascade" }),
  ownerMemberId: uuid("owner_member_id").notNull(),
  region: text("region").notNull().default("south-america"),
  mode: text("mode").notNull().$type<"practice" | "exam">(),
  status: text("status").notNull().default("active").$type<"active" | "completed">(),
  contentVersion: text("content_version").notNull(),
  questions: jsonb("questions").notNull().$type<Record<string, unknown>[]>(),
  answers: jsonb("answers").notNull().default({}).$type<Record<string, string>>(),
  version: integer("version").notNull().default(1),
  score: integer("score"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [
  foreignKey({ columns: [table.ownerMemberId, table.familyId], foreignColumns: [members.id, members.familyId], name: "geography_attempt_member_family_fk" }).onDelete("cascade"),
  uniqueIndex("geography_attempt_identity_unique").on(table.id, table.familyId, table.ownerMemberId),
  uniqueIndex("geography_attempt_active_unique").on(table.familyId, table.ownerMemberId, table.region, table.mode).where(sql`${table.status}='active'`),
  index("geography_attempt_owner_history_idx").on(table.familyId, table.ownerMemberId, table.mode, table.createdAt),
  check("geography_attempt_mode_check", sql`${table.mode} IN ('practice','exam')`),
  check("geography_attempt_status_check", sql`${table.status} IN ('active','completed')`),
  check("geography_attempt_version_check", sql`${table.version}>0`),
  check("geography_attempt_questions_check", sql`jsonb_typeof(${table.questions})='array' AND jsonb_array_length(${table.questions}) BETWEEN 1 AND 24 AND (${table.mode}<>'exam' OR jsonb_array_length(${table.questions})=24)`),
  check("geography_attempt_answers_check", sql`jsonb_typeof(${table.answers})='object'`),
  check("geography_attempt_completion_check", sql`(${table.status}='active' AND ${table.score} IS NULL AND ${table.completedAt} IS NULL) OR (${table.status}='completed' AND ${table.score} IS NOT NULL AND ${table.completedAt} IS NOT NULL AND ${table.score} BETWEEN 0 AND jsonb_array_length(${table.questions}))`),
]);

export const geographyOperations = pgTable("geography_operations", {
  id: uuid("id").primaryKey().defaultRandom(),
  familyId: uuid("family_id").notNull(),
  ownerMemberId: uuid("owner_member_id").notNull(),
  attemptId: uuid("attempt_id").notNull(),
  operationId: uuid("operation_id").notNull(),
  fingerprint: text("fingerprint").notNull(),
  createdAt: createdAt(),
}, table => [
  foreignKey({ columns: [table.attemptId, table.familyId, table.ownerMemberId], foreignColumns: [geographyAttempts.id, geographyAttempts.familyId, geographyAttempts.ownerMemberId], name: "geography_operation_attempt_family_fk" }).onDelete("cascade"),
  uniqueIndex("geography_operation_owner_key_unique").on(table.familyId, table.ownerMemberId, table.operationId),
]);

// V2 family library is separate from historical training_routines and personal v1 timers.
export const trainingRoutineLibrary = pgTable("training_routine_library", {
  id: text("id").notNull(), familyId: uuid("family_id").notNull().references(() => families.id),
  config: jsonb("config").$type<import("@/lib/training/routine-timer").RoutineTimerConfig>().notNull(),
  version: integer("version").notNull().default(1), creationHash: text("creation_hash").notNull(), deletedAt: timestamp("deleted_at", { withTimezone: true }), updatedAt: updatedAt(),
}, t => [uniqueIndex("training_routine_library_identity").on(t.id, t.familyId), check("training_routine_library_version", sql`${t.version}>0`)]);
export const trainingExerciseLibrary = pgTable("training_exercise_library", {
  id: text("id").notNull(), familyId: uuid("family_id").notNull().references(() => families.id),
  exercise: jsonb("exercise").$type<import("@/lib/training/routine-timer").TimerExercise>().notNull(),
  version: integer("version").notNull().default(1), creationHash: text("creation_hash").notNull(), deletedAt: timestamp("deleted_at", { withTimezone: true }), updatedAt: updatedAt(),
}, t => [uniqueIndex("training_exercise_library_identity").on(t.id, t.familyId), check("training_exercise_library_version", sql`${t.version}>0`)]);
export const trainingRoutineNotes = pgTable("training_routine_notes", {
  familyId: uuid("family_id").notNull(), ownerMemberId: uuid("owner_member_id").notNull(), routineId: text("routine_id").notNull(),
  notes: jsonb("notes").$type<import("@/lib/training/routine-library").PersonalRoutineNote[]>().notNull(), version: integer("version").notNull().default(1),
}, t => [uniqueIndex("training_routine_notes_identity").on(t.ownerMemberId, t.routineId, t.familyId), foreignKey({ columns: [t.ownerMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }), foreignKey({ columns: [t.routineId, t.familyId], foreignColumns: [trainingRoutineLibrary.id, trainingRoutineLibrary.familyId] }), check("training_routine_notes_version", sql`${t.version}>0`)]);
export const trainingRoutineDrafts = pgTable("training_routine_drafts", {
  ownerMemberId: uuid("owner_member_id").primaryKey(), familyId: uuid("family_id").notNull(), config: jsonb("config").$type<import("@/lib/training/routine-timer").RoutineTimerConfig>().notNull(), sourceId: text("source_id"), sourceVersion: integer("source_version"), clearedAt: timestamp("cleared_at", { withTimezone: true }), version: integer("version").notNull().default(1),
}, t => [foreignKey({ columns: [t.ownerMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }), check("training_routine_drafts_version", sql`${t.version}>0`), check("training_routine_drafts_source_version", sql`${t.sourceVersion} IS NULL OR (${t.sourceId} IS NOT NULL AND ${t.sourceVersion}>0)` )]);
export const trainingRoutineSessions = pgTable("training_routine_sessions", {
  id: uuid("id").primaryKey(), familyId: uuid("family_id").notNull(), ownerMemberId: uuid("owner_member_id").notNull(), sourceId: text("source_id"),
  config: jsonb("config").$type<import("@/lib/training/routine-timer").RoutineTimerConfig>().notNull(), notes: jsonb("notes").$type<import("@/lib/training/routine-library").PersonalRoutineNote[]>().notNull(),
  creationHash: text("creation_hash").notNull(), registration: jsonb("registration").$type<import("@/lib/training/routine-library").RoutineRegistration>(),
  entryId: uuid("entry_id"), createdAt: createdAt(),
}, t => [foreignKey({ columns: [t.ownerMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }), foreignKey({ columns: [t.sourceId, t.familyId], foreignColumns: [trainingRoutineLibrary.id, trainingRoutineLibrary.familyId] }), foreignKey({ columns: [t.entryId, t.ownerMemberId, t.familyId], foreignColumns: [trainingEntries.id, trainingEntries.ownerMemberId, trainingEntries.familyId] }).onDelete("restrict"), index("training_routine_sessions_recent").on(t.ownerMemberId, t.familyId, t.createdAt.desc())]);

// TimerNode routines have their own contract. Existing routine libraries remain unchanged.
export const timerNodeRoutines = pgTable("training_timer_node_routines", {
  id: uuid("id").primaryKey(), familyId: uuid("family_id").notNull().references(() => families.id),
  version: integer("version").notNull().default(1), createdAt: createdAt(), updatedAt: updatedAt(),
}, t => [uniqueIndex("timer_node_routine_identity").on(t.id, t.familyId), check("timer_node_routine_version", sql`${t.version}>0`)]);
export const timerNodeVersions = pgTable("training_timer_node_versions", {
  routineId: uuid("routine_id").notNull(), familyId: uuid("family_id").notNull(),
  version: integer("version").notNull(), name: text("name").notNull(),
  nodes: jsonb("nodes").$type<import("@/lib/training/simple-timer").TimerNode[]>().notNull(),
  operationId: uuid("operation_id").notNull(), createdAt: createdAt(),
}, t => [uniqueIndex("timer_node_version_identity").on(t.routineId, t.familyId, t.version),
  uniqueIndex("timer_node_version_operation").on(t.familyId, t.operationId),
  foreignKey({ columns: [t.routineId, t.familyId], foreignColumns: [timerNodeRoutines.id, timerNodeRoutines.familyId] }),
  check("timer_node_version_number", sql`${t.version}>0`), check("timer_node_version_name", sql`char_length(btrim(${t.name})) BETWEEN 1 AND 120`)]);
export const timerNodeCheckpoints = pgTable("training_timer_node_checkpoints", {
  ownerMemberId: uuid("owner_member_id").primaryKey(), familyId: uuid("family_id").notNull(),
  sessionId: uuid("session_id").notNull(), version: integer("version").notNull(),
  checkpoint: jsonb("checkpoint").$type<import("@/lib/training/timer-storage-contract").CheckpointInput>().notNull(),
  holderId: uuid("holder_id"), leaseUntil: timestamp("lease_until", { withTimezone: true }),
  updatedAt: updatedAt(),
}, t => [foreignKey({ columns: [t.ownerMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }),
  check("timer_node_checkpoint_version", sql`${t.version}>0`),
  check("timer_node_checkpoint_lease", sql`(${t.holderId} IS NULL) = (${t.leaseUntil} IS NULL)`)]);

export const timerNodeSessions = pgTable("training_timer_node_sessions", {
  id: uuid("id").primaryKey(), ownerMemberId: uuid("owner_member_id").notNull(), familyId: uuid("family_id").notNull(),
  checkpoint: jsonb("checkpoint").$type<import("@/lib/training/timer-storage-contract").CheckpointInput>().notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [foreignKey({ columns: [t.ownerMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }),
  index("timer_node_sessions_owner").on(t.ownerMemberId, t.familyId, t.completedAt.desc())]);

// Private link between a frozen timer session and its single diary entry.
export const trainingTimerDiaryLinks = pgTable("training_timer_diary_links", {
  sessionId: uuid("session_id").primaryKey(), familyId: uuid("family_id").notNull(),
  ownerMemberId: uuid("owner_member_id").notNull(), entryId: uuid("entry_id").notNull(),
  sourceId: uuid("source_id"), sourceVersion: integer("source_version"),
  review: jsonb("review").$type<import("@/lib/training/timer-diary-contract").TimerDiaryReview>().notNull(),
  summary: jsonb("summary").$type<import("@/lib/training/timer-diary-summary").SessionSummary>().notNull(),
  version: integer("version").notNull().default(1), createdAt: createdAt(), updatedAt: updatedAt(),
}, t => [
  foreignKey({ columns: [t.ownerMemberId, t.familyId], foreignColumns: [members.id, members.familyId] }),
  foreignKey({ columns: [t.entryId, t.ownerMemberId, t.familyId], foreignColumns: [trainingEntries.id, trainingEntries.ownerMemberId, trainingEntries.familyId] }).onDelete("restrict"),
  uniqueIndex("timer_diary_entry_unique").on(t.entryId),
  index("timer_diary_compare_idx").on(t.ownerMemberId, t.familyId, t.sourceId, t.sourceVersion, t.createdAt.desc()),
  check("timer_diary_link_version", sql`${t.version}>0`),
  check("timer_diary_source_pair", sql`(${t.sourceId} IS NULL AND ${t.sourceVersion} IS NULL) OR (${t.sourceId} IS NOT NULL AND ${t.sourceVersion}>0)`),
]);

export const readingProfiles = pgTable("reading_profiles", {
  memberId: uuid("member_id").primaryKey(),
  familyId: uuid("family_id").notNull(),
  book: text("book").notNull(),
  books: jsonb("books").$type<{ title: string; finished: boolean }[]>().notNull().default([]),
  version: integer("version").notNull().default(1),
}, t => [foreignKey({ columns: [t.memberId, t.familyId], foreignColumns: [members.id, members.familyId] }).onDelete("cascade")]);
export const readingDays = pgTable("reading_days", {
  memberId: uuid("member_id").notNull(),
  familyId: uuid("family_id").notNull(),
  day: date("day").notNull(),
  minutes: integer("minutes").notNull(),
  book: text("book").notNull(),
  version: integer("version").notNull().default(1),
}, t => [
  uniqueIndex("reading_days_member_day_unique").on(t.memberId,t.day),
  index("reading_days_family_idx").on(t.familyId),
  foreignKey({ columns: [t.memberId,t.familyId], foreignColumns: [members.id,members.familyId] }).onDelete("cascade"),
  check("reading_days_minutes_check", sql`${t.minutes}=0 OR (${t.minutes} BETWEEN 15 AND 180 AND ${t.minutes}%5=0)`),
]);
