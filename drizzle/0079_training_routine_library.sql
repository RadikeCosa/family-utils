CREATE TABLE "training_exercise_library" (
	"id" text NOT NULL,
	"family_id" uuid NOT NULL,
	"exercise" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"creation_hash" text NOT NULL,
	"deleted_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "training_exercise_library_version" CHECK ("training_exercise_library"."version">0)
);
--> statement-breakpoint
CREATE TABLE "training_routine_drafts" (
	"owner_member_id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"config" jsonb NOT NULL,
	"source_id" text,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "training_routine_drafts_version" CHECK ("training_routine_drafts"."version">0)
);
--> statement-breakpoint
CREATE TABLE "training_routine_library" (
	"id" text NOT NULL,
	"family_id" uuid NOT NULL,
	"config" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"creation_hash" text NOT NULL,
	"deleted_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "training_routine_library_version" CHECK ("training_routine_library"."version">0)
);
--> statement-breakpoint
CREATE TABLE "training_routine_notes" (
	"family_id" uuid NOT NULL,
	"owner_member_id" uuid NOT NULL,
	"routine_id" text NOT NULL,
	"notes" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "training_routine_notes_version" CHECK ("training_routine_notes"."version">0)
);
--> statement-breakpoint
CREATE TABLE "training_routine_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"owner_member_id" uuid NOT NULL,
	"source_id" text,
	"config" jsonb NOT NULL,
	"notes" jsonb NOT NULL,
	"creation_hash" text NOT NULL,
	"registration" jsonb,
	"entry_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "training_routine_library_identity" ON "training_routine_library" USING btree ("id","family_id");
--> statement-breakpoint
ALTER TABLE "training_exercise_library" ADD CONSTRAINT "training_exercise_library_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_routine_drafts" ADD CONSTRAINT "training_routine_drafts_owner_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("owner_member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_routine_library" ADD CONSTRAINT "training_routine_library_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_routine_notes" ADD CONSTRAINT "training_routine_notes_owner_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("owner_member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_routine_notes" ADD CONSTRAINT "training_routine_notes_routine_id_family_id_training_routine_library_id_family_id_fk" FOREIGN KEY ("routine_id","family_id") REFERENCES "public"."training_routine_library"("id","family_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_routine_sessions" ADD CONSTRAINT "training_routine_sessions_owner_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("owner_member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_routine_sessions" ADD CONSTRAINT "training_routine_sessions_source_id_family_id_training_routine_library_id_family_id_fk" FOREIGN KEY ("source_id","family_id") REFERENCES "public"."training_routine_library"("id","family_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_routine_sessions" ADD CONSTRAINT "training_routine_sessions_entry_id_owner_member_id_family_id_training_entries_id_owner_member_id_family_id_fk" FOREIGN KEY ("entry_id","owner_member_id","family_id") REFERENCES "public"."training_entries"("id","owner_member_id","family_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "training_exercise_library_identity" ON "training_exercise_library" USING btree ("id","family_id");--> statement-breakpoint
CREATE UNIQUE INDEX "training_routine_notes_identity" ON "training_routine_notes" USING btree ("owner_member_id","routine_id","family_id");--> statement-breakpoint
CREATE INDEX "training_routine_sessions_recent" ON "training_routine_sessions" USING btree ("owner_member_id","family_id","created_at" DESC NULLS LAST);
--> statement-breakpoint
-- Server-only library and private session tables; no browser-facing database roles.
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['PUBLIC','anon','authenticated'] LOOP
    IF role_name='PUBLIC' OR EXISTS (SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN
      EXECUTE format('REVOKE ALL ON TABLE public.training_routine_library,public.training_exercise_library,public.training_routine_notes,public.training_routine_drafts,public.training_routine_sessions FROM %s',CASE WHEN role_name='PUBLIC' THEN 'PUBLIC' ELSE quote_ident(role_name) END);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='family_utils_backup_reader') THEN
    GRANT SELECT ON training_routine_library,training_exercise_library,training_routine_notes,training_routine_drafts,training_routine_sessions TO family_utils_backup_reader;
  END IF;
END $$;
