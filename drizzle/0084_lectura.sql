CREATE TABLE "reading_days" (
	"member_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"day" date NOT NULL,
	"minutes" integer NOT NULL,
	"book" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "reading_days_minutes_check" CHECK ("reading_days"."minutes"=0 OR ("reading_days"."minutes" BETWEEN 15 AND 180 AND "reading_days"."minutes"%5=0))
);
--> statement-breakpoint
CREATE TABLE "reading_profiles" (
	"member_id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"book" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reading_days" ADD CONSTRAINT "reading_days_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reading_profiles" ADD CONSTRAINT "reading_profiles_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reading_days_member_day_unique" ON "reading_days" USING btree ("member_id","day");--> statement-breakpoint
CREATE INDEX "reading_days_family_idx" ON "reading_days" USING btree ("family_id");