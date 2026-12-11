-- ABUSE-COUNTER RLS BACKFILL — closes the two tables 0060 created without RLS.
--
-- Why this file exists:
--   `0025_aigas_tenant_isolation_closure.sql` is catalog-driven and asserts that
--   every public.aigas_* table has RLS enabled. `0060_aigas_trial_workspace.sql`
--   then created eleven tables and enabled RLS on nine of them. The two it skipped
--   (`aigas_trial_rate_limits`, `aigas_trial_auth_events`) carry no tenant column,
--   so a tenant-scoped predicate cannot apply — but leaving RLS disabled makes any
--   policy on them inert, including the restrictive `aigas_client_deny` that 0025
--   installs everywhere else. The observable result on a clean build is exactly two
--   of 76 tables without RLS, which this file closes.
--
-- Posture chosen here:
--   * RLS is enabled on both tables, so policies take effect at all.
--   * `aigas_client_deny` denies every verb to authenticated/anonymous/authenticator.
--   * `aigas_trial_rate_limits` gets no runtime policy: it is only reached through
--     `aigas_trial_rate_limit(...)`, a SECURITY DEFINER function owned by the
--     migration role. Direct runtime access stays impossible.
--   * `aigas_trial_auth_events` keeps its append path with an INSERT-only runtime
--     policy. There is no SELECT/UPDATE/DELETE policy, so the runtime role cannot
--     read or rewrite abuse telemetry; mail/ip values are stored as keyed hashes.
--
-- FORCE ROW LEVEL SECURITY is deliberately not used, matching 0025: it does not
-- override rolbypassrls and would only complicate the owner path.
BEGIN;

-- 1. Turn RLS on where 0060 left it off. Guarded by to_regclass so the file is a
--    no-op on a database that never ran 0060.
DO $$
BEGIN
  IF to_regclass('public.aigas_trial_rate_limits') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.aigas_trial_rate_limits ENABLE ROW LEVEL SECURITY';
  END IF;
  IF to_regclass('public.aigas_trial_auth_events') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.aigas_trial_auth_events ENABLE ROW LEVEL SECURITY';
  END IF;
END $$;

-- 2. Restrictive client deny on both tables, identical to 0025's predicate.
DO $$
DECLARE
  target text;
BEGIN
  FOREACH target IN ARRAY ARRAY['aigas_trial_rate_limits','aigas_trial_auth_events'] LOOP
    IF to_regclass('public.' || target) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS aigas_client_deny ON public.%I', target);
      EXECUTE format(
        'CREATE POLICY aigas_client_deny ON public.%I AS RESTRICTIVE FOR ALL TO PUBLIC '
        'USING (current_user NOT IN (''authenticated'',''anonymous'',''authenticator'')) '
        'WITH CHECK (current_user NOT IN (''authenticated'',''anonymous'',''authenticator''))',
        target);
    END IF;
  END LOOP;
END $$;

-- 3. Append-only runtime path for abuse telemetry. No read path is granted.
DO $$
BEGIN
  IF to_regclass('public.aigas_trial_auth_events') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS aigas_runtime_append ON public.aigas_trial_auth_events';
    EXECUTE 'CREATE POLICY aigas_runtime_append ON public.aigas_trial_auth_events '
      'FOR INSERT TO aigas_runtime WITH CHECK (true)';
  END IF;
END $$;

-- 4. Fail closed if the posture this file promises is not the posture achieved.
DO $$
DECLARE
  offender text;
BEGIN
  SELECT string_agg(c.relname, ', ') INTO offender
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r'
    AND c.relname IN ('aigas_trial_rate_limits','aigas_trial_auth_events')
    AND c.relrowsecurity IS NOT TRUE;
  IF offender IS NOT NULL THEN
    RAISE EXCEPTION 'RLS is still disabled on: %', offender;
  END IF;

  SELECT string_agg(c.relname, ', ') INTO offender
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r'
    AND c.relname IN ('aigas_trial_rate_limits','aigas_trial_auth_events')
    AND NOT EXISTS (
      SELECT 1 FROM pg_policies p
      WHERE p.schemaname = 'public' AND p.tablename = c.relname
        AND p.policyname = 'aigas_client_deny' AND p.permissive = 'RESTRICTIVE'
    );
  IF offender IS NOT NULL THEN
    RAISE EXCEPTION 'client deny policy missing on: %', offender;
  END IF;
END $$;

COMMIT;
