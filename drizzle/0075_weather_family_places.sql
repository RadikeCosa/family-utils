INSERT INTO weather_places(id,name,province,country,country_code,latitude,longitude,timezone) VALUES
(3862883,'Canals','Provincia de Córdoba','Argentina','AR',-33.56224,-62.88509,'America/Argentina/Cordoba'),
(3860259,'Córdoba','Provincia de Córdoba','Argentina','AR',-31.40648,-64.18853,'America/Argentina/Cordoba') ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint
CREATE TABLE "weather_family_places" (
	"family_id" uuid NOT NULL,
	"place_id" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "weather_preferences" (
	"member_id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"place_id" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "weather_search_cache" (
	"key" text PRIMARY KEY NOT NULL,
	"places" jsonb NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "weather_search_limits" (
	"member_id" uuid PRIMARY KEY NOT NULL,
	"window_started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "weather_family_place_unique" ON "weather_family_places" USING btree ("family_id","place_id");
--> statement-breakpoint
ALTER TABLE "weather_family_places" ADD CONSTRAINT "weather_family_places_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weather_family_places" ADD CONSTRAINT "weather_family_places_place_id_weather_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."weather_places"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weather_preferences" ADD CONSTRAINT "weather_preference_member_family_fk" FOREIGN KEY ("member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weather_preferences" ADD CONSTRAINT "weather_preference_family_place_fk" FOREIGN KEY ("family_id","place_id") REFERENCES "public"."weather_family_places"("family_id","place_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weather_search_limits" ADD CONSTRAINT "weather_search_limits_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
LOCK TABLE families IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
INSERT INTO weather_family_places(family_id,place_id) SELECT f.id,p.id FROM families f CROSS JOIN weather_places p WHERE p.id IN (3843123,3862883,3860259) ON CONFLICT DO NOTHING;
--> statement-breakpoint
CREATE FUNCTION weather_seed_family() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO weather_family_places(family_id,place_id) VALUES(NEW.id,3843123),(NEW.id,3862883),(NEW.id,3860259) ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION weather_seed_family() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER weather_new_family AFTER INSERT ON families FOR EACH ROW EXECUTE FUNCTION weather_seed_family();
