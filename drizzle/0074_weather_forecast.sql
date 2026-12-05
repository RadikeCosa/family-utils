CREATE TABLE "weather_cache" (
	"key" text PRIMARY KEY NOT NULL,
	"place_id" integer NOT NULL,
	"payload" jsonb,
	"fetched_at" timestamp with time zone,
	"lease_until" timestamp with time zone,
	"lease_token" uuid,
	"retry_at" timestamp with time zone,
	"last_used_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "weather_places" (
	"id" integer PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"province" text NOT NULL,
	"country" text NOT NULL,
	"country_code" text NOT NULL,
	"latitude" numeric NOT NULL,
	"longitude" numeric NOT NULL,
	"timezone" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "weather_cache" ADD CONSTRAINT "weather_cache_place_id_weather_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."weather_places"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
INSERT INTO weather_places(id,name,province,country,country_code,latitude,longitude,timezone) VALUES (3843123,'Ciudad de Neuquén','Provincia del Neuquén','Argentina','AR',-38.95078,-68.0592,'America/Argentina/Salta') ON CONFLICT (id) DO NOTHING;
