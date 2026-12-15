ALTER TABLE "training_routine_drafts" ADD COLUMN "source_version" integer;--> statement-breakpoint
ALTER TABLE "training_routine_drafts" ADD CONSTRAINT "training_routine_drafts_source_version" CHECK ("training_routine_drafts"."source_version" IS NULL OR ("training_routine_drafts"."source_id" IS NOT NULL AND "training_routine_drafts"."source_version">0));
--> statement-breakpoint
ALTER TABLE "training_routine_drafts" ADD COLUMN "cleared_at" timestamp with time zone;
