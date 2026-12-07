CREATE TABLE "training_timer_drafts" (
	"owner_member_id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"config" jsonb NOT NULL,
	"source_saved" jsonb,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "training_timer_draft_version" CHECK ("training_timer_drafts"."version">0)
);
--> statement-breakpoint
CREATE TABLE "training_timer_operations" (
	"owner_member_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"operation_id" uuid NOT NULL,
	"fingerprint" varchar(64) NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "training_timer_operation_hash" CHECK ("training_timer_operations"."fingerprint" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "training_timer_preferences" (
	"owner_member_id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"mode" text DEFAULT 'hiit' NOT NULL,
	"sound" boolean DEFAULT true NOT NULL,
	CONSTRAINT "training_timer_mode" CHECK ("training_timer_preferences"."mode" IN ('hiit','blocks','strength'))
);
--> statement-breakpoint
CREATE TABLE "training_timer_recent" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_member_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"config" jsonb NOT NULL,
	"schema_version" integer NOT NULL,
	"fingerprint" varchar(64) NOT NULL,
	"used_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "training_timer_recent_schema" CHECK ("training_timer_recent"."schema_version">0),
	CONSTRAINT "training_timer_recent_hash" CHECK ("training_timer_recent"."fingerprint" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "training_timer_saved" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_member_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"name" text NOT NULL,
	"config" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "training_timer_saved_version" CHECK ("training_timer_saved"."version">0),
	CONSTRAINT "training_timer_saved_name" CHECK (char_length(btrim("training_timer_saved"."name")) BETWEEN 1 AND 120)
);
--> statement-breakpoint
ALTER TABLE "training_timer_drafts" ADD CONSTRAINT "training_timer_drafts_owner_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("owner_member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_timer_operations" ADD CONSTRAINT "training_timer_operations_owner_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("owner_member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_timer_preferences" ADD CONSTRAINT "training_timer_preferences_owner_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("owner_member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_timer_recent" ADD CONSTRAINT "training_timer_recent_owner_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("owner_member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_timer_saved" ADD CONSTRAINT "training_timer_saved_owner_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("owner_member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "training_timer_operation_unique" ON "training_timer_operations" USING btree ("owner_member_id","operation_id");--> statement-breakpoint
CREATE INDEX "training_timer_operation_expiry_idx" ON "training_timer_operations" USING btree ("owner_member_id","family_id","accepted_at");--> statement-breakpoint
CREATE UNIQUE INDEX "training_timer_recent_fingerprint_unique" ON "training_timer_recent" USING btree ("owner_member_id","fingerprint");--> statement-breakpoint
CREATE INDEX "training_timer_recent_page_idx" ON "training_timer_recent" USING btree ("owner_member_id","family_id","used_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "training_timer_saved_page_idx" ON "training_timer_saved" USING btree ("owner_member_id","family_id","updated_at" DESC NULLS LAST,"id" DESC NULLS LAST);