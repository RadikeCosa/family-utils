CREATE TABLE "training_timer_node_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_member_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"checkpoint" jsonb NOT NULL,
	"completed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "training_timer_node_sessions" ADD CONSTRAINT "training_timer_node_sessions_owner_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("owner_member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "timer_node_sessions_owner" ON "training_timer_node_sessions" USING btree ("owner_member_id","family_id","completed_at" DESC NULLS LAST);