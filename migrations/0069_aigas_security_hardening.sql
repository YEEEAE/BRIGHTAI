-- R12.8.2-B — SECURITY HARDENING (LOCAL SOURCE ONLY, NOT APPLIED TO PRODUCTION)
--
-- Closes three catalog-level gaps found in the R12.8.2-B independent review:
--
--   1. Defense-in-depth client deny was only installed on the tables that
--      existed when 0025 ran. Tables added by later migrations (0043, 0052,
--      0057, 0058, 0059, 0063, 0067, 0068) enable RLS but never received the
--      RESTRICTIVE `aigas_client_deny` policy. Client roles currently hold no
--      grant on any AIGAS table, so nothing is reachable today — but without a
--      restrictive policy a single accidental control-plane grant would open
--      the table instead of being denied. This file makes the 0025 invariant
--      true for every public.aigas_* table, catalog-driven, and asserts it.
--
--   2. `aigas_trial_ledger_reject_mutation()` is a trigger function that 0060
--      created and 0061 replaced without revoking the default PUBLIC EXECUTE.
--      PostgreSQL only refuses direct calls to a trigger function because it
--      is not in a trigger context, but least privilege requires that a client
--      role hold no EXECUTE on any internal trigger function. Revoked from
--      PUBLIC and the client roles; the owning migration role keeps EXECUTE so
--      the trigger still fires for its SECURITY DEFINER purge path.
--
--   3. Fail-closed assertion: after the grants above, refuse to commit if any
--      public.aigas_* table has RLS disabled or lacks its RESTRICTIVE deny.
--
-- This migration changes DCL/definitions only. It creates no business rows and
-- does not modify ownership, role attributes or data.

BEGIN;

-- 1. Install the RESTRICTIVE client deny on every AIGAS table that lacks it.
DO $$
DECLARE
  target record;
BEGIN
  FOR target IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND left(c.relname, 6) = 'aigas_'
      AND NOT EXISTS (
        SELECT 1 FROM pg_policy p
        WHERE p.polrelid = c.oid AND p.polname = 'aigas_client_deny'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS aigas_client_deny ON public.%I', target.relname);
    EXECUTE format(
      'CREATE POLICY aigas_client_deny ON public.%I AS RESTRICTIVE FOR ALL TO PUBLIC '
      'USING (current_user NOT IN (''authenticated'',''anonymous'',''authenticator'')) '
      'WITH CHECK (current_user NOT IN (''authenticated'',''anonymous'',''authenticator''))',
      target.relname);
  END LOOP;
END $$;

-- 2. Trigger helper functions must not be executable by client roles.
DO $$
DECLARE
  fn text;
  client_role name;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure::text
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'aigas_trial_ledger_reject_mutation'
      AND p.prorettype = 'trigger'::regtype
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn);
    FOR client_role IN SELECT rolname FROM pg_roles
      WHERE rolname IN ('authenticated','anonymous','authenticator') LOOP
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', fn, client_role);
    END LOOP;
  END LOOP;
END $$;

-- 3. Fail closed if the promised posture is not the achieved posture.
DO $$
DECLARE
  offender text;
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO offender
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p')
    AND left(c.relname, 6) = 'aigas_'
    AND c.relrowsecurity IS NOT TRUE;
  IF offender IS NOT NULL THEN
    RAISE EXCEPTION 'RLS is disabled on: %', offender;
  END IF;

  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO offender
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p')
    AND left(c.relname, 6) = 'aigas_'
    AND NOT EXISTS (
      SELECT 1 FROM pg_policy p
      WHERE p.polrelid = c.oid AND p.polname = 'aigas_client_deny' AND p.polpermissive = false
    );
  IF offender IS NOT NULL THEN
    RAISE EXCEPTION 'aigas_client_deny is missing on: %', offender;
  END IF;

  SELECT string_agg(p.oid::regprocedure::text, ', ') INTO offender
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'aigas_trial_ledger_reject_mutation'
    AND EXISTS (
      SELECT 1 FROM pg_roles r
      WHERE r.rolname IN ('authenticated','anonymous')
        AND has_function_privilege(r.oid, p.oid, 'EXECUTE')
    );
  IF offender IS NOT NULL THEN
    RAISE EXCEPTION 'client roles can still EXECUTE trigger functions: %', offender;
  END IF;
END $$;

COMMIT;
