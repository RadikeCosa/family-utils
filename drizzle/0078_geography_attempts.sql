CREATE TABLE "geography_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family_id" uuid NOT NULL,
	"owner_member_id" uuid NOT NULL,
	"region" text DEFAULT 'south-america' NOT NULL,
	"mode" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"content_version" text NOT NULL,
	"questions" jsonb NOT NULL,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"score" integer,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "geography_attempt_mode_check" CHECK ("geography_attempts"."mode" IN ('practice','exam')),
	CONSTRAINT "geography_attempt_status_check" CHECK ("geography_attempts"."status" IN ('active','completed')),
	CONSTRAINT "geography_attempt_version_check" CHECK ("geography_attempts"."version">0),
	CONSTRAINT "geography_attempt_questions_check" CHECK (jsonb_typeof("geography_attempts"."questions")='array' AND jsonb_array_length("geography_attempts"."questions") BETWEEN 1 AND 24 AND ("geography_attempts"."mode"<>'exam' OR jsonb_array_length("geography_attempts"."questions")=24)),
	CONSTRAINT "geography_attempt_answers_check" CHECK (jsonb_typeof("geography_attempts"."answers")='object'),
	CONSTRAINT "geography_attempt_completion_check" CHECK (("geography_attempts"."status"='active' AND "geography_attempts"."score" IS NULL AND "geography_attempts"."completed_at" IS NULL) OR ("geography_attempts"."status"='completed' AND "geography_attempts"."score" IS NOT NULL AND "geography_attempts"."completed_at" IS NOT NULL AND "geography_attempts"."score" BETWEEN 0 AND jsonb_array_length("geography_attempts"."questions")))
);
--> statement-breakpoint
CREATE TABLE "geography_operations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family_id" uuid NOT NULL,
	"owner_member_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"operation_id" uuid NOT NULL,
	"fingerprint" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "geography_attempt_identity_unique" ON "geography_attempts" USING btree ("id","family_id","owner_member_id");--> statement-breakpoint
ALTER TABLE "geography_attempts" ADD CONSTRAINT "geography_attempts_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "geography_attempts" ADD CONSTRAINT "geography_attempt_member_family_fk" FOREIGN KEY ("owner_member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "geography_operations" ADD CONSTRAINT "geography_operation_attempt_family_fk" FOREIGN KEY ("attempt_id","family_id","owner_member_id") REFERENCES "public"."geography_attempts"("id","family_id","owner_member_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "geography_attempt_active_unique" ON "geography_attempts" USING btree ("family_id","owner_member_id","region","mode") WHERE "geography_attempts"."status"='active';--> statement-breakpoint
CREATE INDEX "geography_attempt_owner_history_idx" ON "geography_attempts" USING btree ("family_id","owner_member_id","mode","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "geography_operation_owner_key_unique" ON "geography_operations" USING btree ("family_id","owner_member_id","operation_id");