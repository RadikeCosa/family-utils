CREATE TABLE "training_timer_blocks" (
	"id" text NOT NULL,
	"family_id" uuid NOT NULL,
	"owner_member_id" uuid,
	"config" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "training_timer_blocks_version" CHECK ("training_timer_blocks"."version">0)
);
--> statement-breakpoint
CREATE TABLE "training_unified_timer_drafts" (
	"owner_member_id" uuid PRIMARY KEY NOT NULL,
	"family_id" uuid NOT NULL,
	"config" jsonb NOT NULL,
	"source_id" text,
	"source_version" integer,
	"cleared_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "training_unified_draft_version" CHECK ("training_unified_timer_drafts"."version">0)
);
--> statement-breakpoint
CREATE TABLE "training_unified_timer_operations" (
	"owner_member_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"operation_id" uuid NOT NULL,
	"fingerprint" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "training_routine_library" ADD COLUMN "owner_member_id" uuid;--> statement-breakpoint
ALTER TABLE "training_routine_library" ADD COLUMN "legacy_timer_id" uuid;--> statement-breakpoint
ALTER TABLE "training_routine_library" ADD COLUMN "unified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "training_timer_blocks" ADD CONSTRAINT "training_timer_blocks_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_timer_blocks" ADD CONSTRAINT "training_timer_blocks_owner_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("owner_member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_unified_timer_drafts" ADD CONSTRAINT "training_unified_timer_drafts_owner_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("owner_member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "training_unified_timer_operations" ADD CONSTRAINT "training_unified_timer_operations_owner_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("owner_member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "training_timer_blocks_identity" ON "training_timer_blocks" USING btree ("id","family_id");--> statement-breakpoint
CREATE UNIQUE INDEX "training_unified_operation_identity" ON "training_unified_timer_operations" USING btree ("owner_member_id","operation_id");--> statement-breakpoint
ALTER TABLE "training_routine_library" ADD CONSTRAINT "training_routine_library_owner_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("owner_member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "training_routine_legacy_timer_unique" ON "training_routine_library" USING btree ("legacy_timer_id");
--> statement-breakpoint
-- Stable conversion: one legacy sequence becomes one reusable group. No notes are copied.
CREATE FUNCTION public.training_legacy_timer_config(timer_id uuid, timer_name text, value jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE identity text := 'timer-v1-' || timer_id::text; steps jsonb := '[]'; selections jsonb := '{}'; rounds jsonb := '[]'; item jsonb; step_id text; n integer := 0;
BEGIN
  FOR item IN SELECT * FROM jsonb_array_elements(value->'blocks') LOOP
    step_id := identity || '-step-' || n;
    steps := steps || jsonb_build_array(item || jsonb_build_object('id', step_id));
    IF item->>'kind' = 'work' THEN
      selections := selections || jsonb_build_object(step_id,jsonb_build_object('exercise',jsonb_build_object('id',step_id,'name',item->>'name','description',item->>'name','stages','[]'::jsonb,'alternativeIds','[]'::jsonb),'stages','[]'::jsonb));
    END IF;
    n := n+1;
  END LOOP;
  FOR n IN 0..(value->>'rounds')::integer-1 LOOP
    rounds := rounds || jsonb_build_array(jsonb_build_object('id',identity || '-round-' || n,'selections',selections));
  END LOOP;
  RETURN jsonb_build_object('schemaVersion',2,'id',identity,'name',timer_name,'warmup',NULL,'cooldown',NULL,'circuits',jsonb_build_array(jsonb_build_object('id',identity || '-block','name','Bloque','blocks',steps,'rounds',rounds,'changeSeconds',value->'changeSeconds','omitFinalRest',value->'omitFinalRest')));
END $$;
--> statement-breakpoint
INSERT INTO training_routine_library(id,family_id,owner_member_id,legacy_timer_id,config,version,creation_hash,updated_at)
SELECT 'timer-v1-' || id::text,family_id,owner_member_id,id,public.training_legacy_timer_config(id,name,config),version,md5(config::text),updated_at FROM training_timer_saved
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Legacy clients keep working until a timer is edited in the unified editor.
-- An upgraded timer then requires that editor rather than silently discarding its groups.
CREATE FUNCTION public.training_mirror_legacy_timer() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE identity uuid; upgraded boolean;
BEGIN
  identity := CASE WHEN TG_OP='DELETE' THEN OLD.id ELSE NEW.id END;
  SELECT unified INTO upgraded FROM training_routine_library WHERE legacy_timer_id=identity FOR UPDATE;
  IF upgraded THEN RAISE EXCEPTION 'Use unified timer editor' USING ERRCODE='P3001'; END IF;
  IF TG_OP='DELETE' THEN
    UPDATE training_routine_library SET deleted_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() WHERE legacy_timer_id=identity;
    RETURN OLD;
  END IF;
  INSERT INTO training_routine_library(id,family_id,owner_member_id,legacy_timer_id,config,version,creation_hash,updated_at)
  VALUES('timer-v1-' || NEW.id::text,NEW.family_id,NEW.owner_member_id,NEW.id,public.training_legacy_timer_config(NEW.id,NEW.name,NEW.config),NEW.version,md5(NEW.config::text),NEW.updated_at)
  ON CONFLICT(legacy_timer_id) DO UPDATE SET config=EXCLUDED.config,version=training_routine_library.version+1,updated_at=EXCLUDED.updated_at;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER training_mirror_legacy_timer AFTER INSERT OR UPDATE OR DELETE ON training_timer_saved FOR EACH ROW EXECUTE FUNCTION public.training_mirror_legacy_timer();
