CREATE TABLE "recipe_sections" (
	"id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"idea_id" uuid NOT NULL,
	"name" varchar(160) NOT NULL,
	"preparation" text,
	"position" integer NOT NULL,
	CONSTRAINT "recipe_sections_position_check" CHECK ("recipe_sections"."position" >= 0 AND "recipe_sections"."position" < 20),
	CONSTRAINT "recipe_sections_name_check" CHECK (length(trim("recipe_sections"."name")) > 0),
	CONSTRAINT "recipe_sections_preparation_check" CHECK ("recipe_sections"."preparation" IS NULL OR length("recipe_sections"."preparation") <= 20000)
);
--> statement-breakpoint
ALTER TABLE "recipe_ingredients" ADD COLUMN "section_id" uuid;--> statement-breakpoint
ALTER TABLE "recipe_sections" ADD CONSTRAINT "recipe_sections_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe_sections" ADD CONSTRAINT "recipe_sections_family_idea_fk" FOREIGN KEY ("family_id","idea_id") REFERENCES "public"."meal_ideas"("family_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "recipe_sections_family_idea_id_unique" ON "recipe_sections" USING btree ("family_id","idea_id","id");--> statement-breakpoint
CREATE INDEX "recipe_sections_idea_order_idx" ON "recipe_sections" USING btree ("idea_id","position");--> statement-breakpoint
ALTER TABLE "recipe_ingredients" ADD CONSTRAINT "recipe_ingredients_section_fk" FOREIGN KEY ("family_id","idea_id","section_id") REFERENCES "public"."recipe_sections"("family_id","idea_id","id") ON DELETE no action ON UPDATE no action;