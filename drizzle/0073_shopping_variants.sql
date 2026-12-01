CREATE TABLE "shopping_variants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family_id" uuid NOT NULL,
	"name" varchar(160) NOT NULL,
	"brand" varchar(160),
	"normalized_name" text GENERATED ALWAYS AS (normalize_name_v1(name)) STORED NOT NULL,
	"normalized_brand" text GENERATED ALWAYS AS (coalesce(normalize_name_v1(brand), '')) STORED NOT NULL,
	"container" text NOT NULL,
	"content_amount" numeric(12, 3),
	"content_unit" text,
	"hidden" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shopping_variants_presentation_check" CHECK ((length(trim(name)) > 0 AND version > 0 AND container IN ('package','jar','bottle','can','bag','box','bulk') AND (
    (content_amount IS NULL AND content_unit IS NULL) OR
    (container <> 'bulk' AND content_amount BETWEEN 0.001 AND 999999999.999 AND content_unit IN ('g','kg','ml','litre','unit') AND (content_unit <> 'unit' OR content_amount = trunc(content_amount)))
  )) IS TRUE)
);
--> statement-breakpoint
ALTER TABLE "shopping_variants" ADD CONSTRAINT "shopping_variants_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shopping_variants" ADD CONSTRAINT "shopping_variants_product_family_fk" FOREIGN KEY ("family_id","normalized_name") REFERENCES "public"."shopping_suggestions"("family_id","normalized_name") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "shopping_variants_identity_unique" ON "shopping_variants" USING btree ("family_id","normalized_name","normalized_brand","container",coalesce("content_amount", 0::numeric),coalesce("content_unit", ''));