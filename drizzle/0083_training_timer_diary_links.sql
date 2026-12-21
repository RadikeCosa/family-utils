CREATE TABLE "training_timer_diary_links" (
	"session_id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"owner_member_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"source_id" uuid,
	"source_version" integer,
	"review" jsonb NOT NULL,
	"summary" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "timer_diary_link_version" CHECK ("training_timer_diary_links"."version">0),
	CONSTRAINT "timer_diary_source_pair" CHECK (("training_timer_diary_links"."source_id" IS NULL AND "training_timer_diary_links"."source_version" IS NULL) OR ("training_timer_diary_links"."source_id" IS NOT NULL AND "training_timer_diary_links"."source_version">0))
);
--> statement-breakpoint
ALTER TABLE "training_timer_diary_links" ADD CONSTRAINT "training_timer_diary_links_owner_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("owner_member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_timer_diary_links" ADD CONSTRAINT "training_timer_diary_links_entry_id_owner_member_id_family_id_training_entries_id_owner_member_id_family_id_fk" FOREIGN KEY ("entry_id","owner_member_id","family_id") REFERENCES "public"."training_entries"("id","owner_member_id","family_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "timer_diary_entry_unique" ON "training_timer_diary_links" USING btree ("entry_id");--> statement-breakpoint
CREATE INDEX "timer_diary_compare_idx" ON "training_timer_diary_links" USING btree ("owner_member_id","family_id","source_id","source_version","created_at" DESC NULLS LAST);--> statement-breakpoint
DO $$
DECLARE r text;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('family_utils_app','family_utils_backup_reader') LOOP
    IF r='family_utils_app' THEN
      EXECUTE format('GRANT SELECT,INSERT,UPDATE ON training_timer_diary_links TO %I',r);
    ELSE
      EXECUTE format('GRANT SELECT ON training_timer_diary_links TO %I',r);
    END IF;
  END LOOP;
  REVOKE ALL ON training_timer_diary_links FROM PUBLIC;
END $$;
