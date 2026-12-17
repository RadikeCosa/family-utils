CREATE TABLE "training_unified_timer_library" (
	"id" text NOT NULL,
	"family_id" uuid NOT NULL,
	"owner_member_id" uuid,
	"legacy_timer_id" uuid,
	"legacy_routine_id" text,
	"unified" boolean DEFAULT true NOT NULL,
	"config" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"creation_hash" text NOT NULL,
	"deleted_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "training_unified_library_version" CHECK ("training_unified_timer_library"."version">0)
);
--> statement-breakpoint
CREATE TABLE "training_unified_timer_notes" (
	"owner_member_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"routine_id" text NOT NULL,
	"notes" jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"unified" boolean DEFAULT false NOT NULL,
	CONSTRAINT "training_unified_notes_version" CHECK ("training_unified_timer_notes"."version">0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "training_unified_library_identity" ON "training_unified_timer_library" USING btree ("id","family_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "training_unified_legacy_timer_unique" ON "training_unified_timer_library" USING btree ("legacy_timer_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "training_unified_legacy_routine_unique" ON "training_unified_timer_library" USING btree ("legacy_routine_id","family_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "training_unified_notes_identity" ON "training_unified_timer_notes" USING btree ("owner_member_id","routine_id","family_id");
--> statement-breakpoint
ALTER TABLE "training_routine_sessions" ADD COLUMN "unified_source_id" text;
--> statement-breakpoint
ALTER TABLE "training_routine_sessions" ADD COLUMN "unified_session" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "training_unified_timer_library" ADD CONSTRAINT "training_unified_timer_library_family_id_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."families"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "training_unified_timer_library" ADD CONSTRAINT "training_unified_timer_library_owner_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("owner_member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "training_unified_timer_library" ADD CONSTRAINT "training_unified_timer_library_legacy_routine_id_family_id_training_routine_library_id_family_id_fk" FOREIGN KEY ("legacy_routine_id","family_id") REFERENCES "public"."training_routine_library"("id","family_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "training_unified_timer_notes" ADD CONSTRAINT "training_unified_timer_notes_owner_member_id_family_id_members_id_family_id_fk" FOREIGN KEY ("owner_member_id","family_id") REFERENCES "public"."members"("id","family_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "training_unified_timer_notes" ADD CONSTRAINT "training_unified_timer_notes_routine_id_family_id_training_unified_timer_library_id_family_id_fk" FOREIGN KEY ("routine_id","family_id") REFERENCES "public"."training_unified_timer_library"("id","family_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "training_routine_sessions" ADD CONSTRAINT "training_routine_sessions_unified_source_id_family_id_training_unified_timer_library_id_family_id_fk" FOREIGN KEY ("unified_source_id","family_id") REFERENCES "public"."training_unified_timer_library"("id","family_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
INSERT INTO training_unified_timer_library(id,family_id,owner_member_id,legacy_timer_id,legacy_routine_id,unified,config,version,creation_hash,deleted_at,updated_at)
SELECT id,family_id,owner_member_id,legacy_timer_id,CASE WHEN owner_member_id IS NULL THEN id END,unified,config,version,creation_hash,deleted_at,updated_at FROM training_routine_library;
INSERT INTO training_unified_timer_notes(owner_member_id,family_id,routine_id,notes,version)
SELECT owner_member_id,family_id,routine_id,notes,version FROM training_routine_notes;
UPDATE training_routine_sessions s SET unified_source_id=s.source_id,source_id=NULL,unified_session=true FROM training_routine_library r WHERE s.source_id=r.id AND s.family_id=r.family_id AND r.owner_member_id IS NOT NULL;
DELETE FROM training_routine_notes n USING training_routine_library r WHERE n.routine_id=r.id AND n.family_id=r.family_id AND r.owner_member_id IS NOT NULL;
DELETE FROM training_routine_library WHERE owner_member_id IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "training_routine_library" ADD CONSTRAINT "training_legacy_library_family_only" CHECK ("training_routine_library"."owner_member_id" IS NULL);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.training_mirror_legacy_timer() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE identity uuid; upgraded boolean;
BEGIN
  identity := CASE WHEN TG_OP='DELETE' THEN OLD.id ELSE NEW.id END;
  SELECT unified INTO upgraded FROM training_unified_timer_library WHERE legacy_timer_id=identity FOR UPDATE;
  IF upgraded THEN RAISE EXCEPTION 'Use unified timer editor' USING ERRCODE='P3001'; END IF;
  IF TG_OP='DELETE' THEN
    UPDATE training_unified_timer_library SET deleted_at=clock_timestamp(),version=version+1,updated_at=clock_timestamp() WHERE legacy_timer_id=identity;
    RETURN OLD;
  END IF;
  INSERT INTO training_unified_timer_library(id,family_id,owner_member_id,legacy_timer_id,unified,config,version,creation_hash,updated_at)
  VALUES('timer-v1-' || NEW.id::text,NEW.family_id,NEW.owner_member_id,NEW.id,false,public.training_legacy_timer_config(NEW.id,NEW.name,NEW.config),NEW.version,md5(NEW.config::text),NEW.updated_at)
  ON CONFLICT(legacy_timer_id) DO UPDATE SET config=EXCLUDED.config,version=training_unified_timer_library.version+1,updated_at=EXCLUDED.updated_at;
  RETURN NEW;
END $$;

--> statement-breakpoint
CREATE FUNCTION public.training_mirror_legacy_routine() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM training_unified_timer_library WHERE legacy_routine_id=NEW.id AND family_id=NEW.family_id AND unified) THEN
    RAISE EXCEPTION 'Use unified timer editor' USING ERRCODE='P3001';
  END IF;
  INSERT INTO training_unified_timer_library(id,family_id,legacy_routine_id,unified,config,version,creation_hash,deleted_at,updated_at)
  VALUES(NEW.id,NEW.family_id,NEW.id,false,NEW.config,NEW.version,NEW.creation_hash,NEW.deleted_at,NEW.updated_at)
  ON CONFLICT(id,family_id) DO UPDATE SET config=EXCLUDED.config,version=EXCLUDED.version,deleted_at=EXCLUDED.deleted_at,updated_at=EXCLUDED.updated_at;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER training_mirror_legacy_routine AFTER INSERT OR UPDATE ON training_routine_library FOR EACH ROW EXECUTE FUNCTION public.training_mirror_legacy_routine();
--> statement-breakpoint
CREATE FUNCTION public.training_mirror_legacy_notes() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS(SELECT 1 FROM training_unified_timer_notes WHERE owner_member_id=NEW.owner_member_id AND family_id=NEW.family_id AND routine_id=NEW.routine_id AND unified) THEN
    RAISE EXCEPTION 'Use unified timer editor' USING ERRCODE='P3001';
  END IF;
  INSERT INTO training_unified_timer_notes(owner_member_id,family_id,routine_id,notes,version)
  VALUES(NEW.owner_member_id,NEW.family_id,NEW.routine_id,NEW.notes,NEW.version)
  ON CONFLICT(owner_member_id,routine_id,family_id) DO UPDATE SET notes=EXCLUDED.notes,version=EXCLUDED.version;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER training_mirror_legacy_notes AFTER INSERT OR UPDATE ON training_routine_notes FOR EACH ROW EXECUTE FUNCTION public.training_mirror_legacy_notes();
--> statement-breakpoint
CREATE FUNCTION public.training_guard_unified_registration() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.unified_session AND NEW.registration IS DISTINCT FROM OLD.registration AND current_setting('family.training_timer_v3',true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Use unified timer editor' USING ERRCODE='P3001';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER training_guard_unified_registration BEFORE UPDATE ON training_routine_sessions FOR EACH ROW EXECUTE FUNCTION public.training_guard_unified_registration();
