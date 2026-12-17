-- Keep unified timer data server-only and include every new table in private backups.
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['PUBLIC','anon','authenticated'] LOOP
    IF role_name='PUBLIC' OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN
      EXECUTE format('REVOKE ALL ON TABLE public.training_timer_blocks,public.training_unified_timer_drafts,public.training_unified_timer_operations,public.training_unified_timer_library,public.training_unified_timer_notes FROM %s',CASE WHEN role_name='PUBLIC' THEN 'PUBLIC' ELSE quote_ident(role_name) END);
      EXECUTE format('REVOKE ALL ON FUNCTION public.training_legacy_timer_config(uuid,text,jsonb),public.training_mirror_legacy_timer(),public.training_mirror_legacy_routine(),public.training_mirror_legacy_notes(),public.training_guard_unified_registration() FROM %s',CASE WHEN role_name='PUBLIC' THEN 'PUBLIC' ELSE quote_ident(role_name) END);
    END IF;
  END LOOP;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='family_utils_backup_reader') THEN
    GRANT SELECT ON training_timer_blocks,training_unified_timer_drafts,training_unified_timer_operations,training_unified_timer_library,training_unified_timer_notes TO family_utils_backup_reader;
  END IF;
END $$;
