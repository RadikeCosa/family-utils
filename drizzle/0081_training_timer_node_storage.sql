CREATE TABLE "training_timer_node_checkpoints" (
	"owner_member_id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"checkpoint" jsonb NOT NULL,
	"holder_id" uuid,
	"lease_until" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "timer_node_checkpoint_version" CHECK ("training_timer_node_checkpoints"."version">0),
	CONSTRAINT "timer_node_checkpoint_lease" CHECK (("training_timer_node_checkpoints"."holder_id" IS NULL) = ("training_timer_node_checkpoints"."lease_until" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "training_timer_node_routines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "timer_node_routine_version" CHECK ("training_timer_node_routines"."version">0)
);
--> statement-breakpoint
CREATE TABLE "training_timer_node_versions" (
	"routine_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"name" text NOT NULL,
	"nodes" jsonb NOT NULL,
	"operation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "timer_node_version_number" CHECK ("training_timer_node_versions"."version">0),
	CONSTRAINT "timer_node_version_name" CHECK (char_length(btrim("training_timer_node_versions"."name")) BETWEEN 1 AND 120)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "timer_node_routine_identity" ON "training_timer_node_routines" USING btree ("id","family_id");
--> statement-breakpoint
ALTER TABLE "training_timer_node_checkpoints" ADD CONSTRAINT "training_timer_node_checkpoints_owner_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("owner_member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "training_timer_node_routines" ADD CONSTRAINT "training_timer_node_routines_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "training_timer_node_versions" ADD CONSTRAINT "training_timer_node_versions_routine_id_family_id_training_timer_node_routines_id_family_id_fk" FOREIGN KEY ("routine_id","family_id") REFERENCES "public"."training_timer_node_routines"("id","family_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "timer_node_version_identity" ON "training_timer_node_versions" USING btree ("routine_id","family_id","version");
--> statement-breakpoint
CREATE UNIQUE INDEX "timer_node_version_operation" ON "training_timer_node_versions" USING btree ("family_id","operation_id");
