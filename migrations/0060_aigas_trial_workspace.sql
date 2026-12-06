-- Trial workspace accounts and tenancy. Local review only; not applied anywhere.
--
-- This is a separate lifecycle from the operator-approved 48-hour trial in
-- 0023/0040. It reuses the same tenants, memberships, RLS helpers and runtime
-- role, but stores its own trial content so the two lifecycles cannot overwrite
-- each other. Every tenant table is scoped by aigas.tenant_id; the tenant id is
-- never accepted from a request body.
BEGIN;

-- 1. Trial roles. Existing workspaces keep OWNER/ADMIN/MEMBER.
ALTER TABLE public.aigas_memberships DROP CONSTRAINT IF EXISTS aigas_memberships_role_check;
ALTER TABLE public.aigas_memberships
  ADD CONSTRAINT aigas_memberships_role_check
  CHECK (role IN ('OWNER','ADMIN','MEMBER','APPROVER','ANALYST','VIEWER'));

-- 2. Lifecycle record. Times are stored explicitly so the state machine can be
--    replayed with an injected clock and audited after a missed job run.
CREATE TABLE public.aigas_trial_workspaces (
  tenant_id uuid PRIMARY KEY REFERENCES public.aigas_tenants(id) ON DELETE CASCADE,
  owner_user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  state text NOT NULL CHECK (state IN ('pending_verification','active','expiring','read_only_export','purged')),
  verified_at timestamptz,
  started_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  expiring_at timestamptz NOT NULL,
  read_only_until timestamptz NOT NULL,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (expires_at = started_at + interval '48 hours' OR config ? 'active_hours'),
  CHECK (expiring_at < expires_at AND read_only_until > expires_at),
  UNIQUE (owner_user_id)
);

-- 3. Consent. The raw IP is never stored; ip_hash is a keyed hash or null.
CREATE TABLE public.aigas_trial_consents (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.aigas_tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  text_version text NOT NULL CHECK (text_version ~ '^[a-z0-9.-]{3,60}$'),
  accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ip_hash text CHECK (ip_hash IS NULL OR ip_hash ~ '^[0-9a-f]{64}$'),
  UNIQUE (user_id, text_version)
);

-- 4. Trial content. The seeded rows are synthetic; customer uploads are scanned
--    before they reach these tables.
CREATE TABLE public.aigas_trial_assets (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.aigas_tenants(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 160),
  purpose text NOT NULL CHECK (char_length(btrim(purpose)) BETWEEN 2 AND 600),
  data_class text NOT NULL DEFAULT 'SYNTHETIC' CHECK (data_class IN ('SYNTHETIC','INTERNAL','CONFIDENTIAL')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX aigas_trial_assets_tenant_idx ON public.aigas_trial_assets(tenant_id, created_at DESC);

CREATE TABLE public.aigas_trial_assessments (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.aigas_tenants(id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES public.aigas_trial_assets(id) ON DELETE CASCADE,
  asset_version integer NOT NULL CHECK (asset_version > 0),
  likelihood integer NOT NULL CHECK (likelihood BETWEEN 1 AND 3),
  impact integer NOT NULL CHECK (impact BETWEEN 1 AND 3),
  score integer NOT NULL CHECK (score = likelihood * impact),
  risk_level text NOT NULL CHECK (risk_level IN ('LOW','MEDIUM','HIGH')),
  method_version text NOT NULL CHECK (method_version ~ '^[a-zA-Z0-9_.:-]{1,120}$'),
  created_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX aigas_trial_assessments_tenant_idx ON public.aigas_trial_assessments(tenant_id, created_at DESC);

CREATE TABLE public.aigas_trial_firewall_checks (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.aigas_tenants(id) ON DELETE CASCADE,
  input_digest text NOT NULL CHECK (input_digest ~ '^[0-9a-f]{64}$'),
  input_length integer NOT NULL CHECK (input_length BETWEEN 1 AND 4000),
  action text NOT NULL CHECK (action IN ('ALLOW','WARN','REDACT','ESCALATE','BLOCK')),
  rule_id text NOT NULL CHECK (rule_id ~ '^[a-z0-9-]{2,64}$'),
  rule_version integer NOT NULL CHECK (rule_version > 0),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 2 AND 500),
  text_excerpt text CHECK (text_excerpt IS NULL OR char_length(text_excerpt) <= 200),
  created_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX aigas_trial_checks_tenant_idx ON public.aigas_trial_firewall_checks(tenant_id, created_at DESC);

CREATE TABLE public.aigas_trial_approvals (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.aigas_tenants(id) ON DELETE CASCADE,
  asset_id uuid REFERENCES public.aigas_trial_assets(id) ON DELETE SET NULL,
  assessment_id uuid REFERENCES public.aigas_trial_assessments(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 200),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','EXPIRED','CANCELLED','EXECUTED')),
  requested_by uuid REFERENCES neon_auth."user"(id),
  decided_by uuid REFERENCES neon_auth."user"(id),
  decision text CHECK (decision IS NULL OR decision IN ('APPROVE','REJECT')),
  reason text CHECK (reason IS NULL OR char_length(reason) BETWEEN 2 AND 500),
  expires_at timestamptz,
  seeded boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  decided_at timestamptz,
  CHECK ((seeded AND requested_by IS NULL) OR (NOT seeded AND requested_by IS NOT NULL)),
  CHECK ((status = 'PENDING' AND decided_by IS NULL AND decision IS NULL) OR (status IN ('APPROVED','REJECTED') AND decided_by IS NOT NULL AND decision IS NOT NULL))
);
CREATE INDEX aigas_trial_approvals_tenant_idx ON public.aigas_trial_approvals(tenant_id, created_at DESC);

-- 5. Trial ledger. Append-only, tenant-scoped, hash-chained by the pure engine.
CREATE TABLE public.aigas_trial_ledger (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.aigas_tenants(id) ON DELETE CASCADE,
  sequence_no integer NOT NULL CHECK (sequence_no > 0),
  event_type text NOT NULL CHECK (event_type ~ '^[a-z][a-z0-9_.:-]{1,80}$'),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  previous_hash text CHECK (previous_hash IS NULL OR previous_hash ~ '^[0-9a-f]{64}$'),
  hash text NOT NULL CHECK (hash ~ '^[0-9a-f]{64}$'),
  hash_profile text NOT NULL CHECK (hash_profile = 'aigas-trial-ledger-sha256-chain-v1'),
  created_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  created_at timestamptz NOT NULL,
  UNIQUE (tenant_id, sequence_no),
  UNIQUE (tenant_id, hash),
  CHECK ((sequence_no = 1 AND previous_hash IS NULL) OR (sequence_no > 1 AND previous_hash IS NOT NULL))
);

CREATE FUNCTION public.aigas_trial_ledger_reject_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Trial ledger rows are append-only';
END $$;
CREATE TRIGGER aigas_trial_ledger_append_only
  BEFORE UPDATE OR DELETE ON public.aigas_trial_ledger
  FOR EACH ROW EXECUTE FUNCTION public.aigas_trial_ledger_reject_mutation();

-- 6. Deletion record. It deliberately has no content column.
CREATE TABLE public.aigas_trial_deletions (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  deleted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  counts jsonb NOT NULL CHECK (jsonb_typeof(counts) = 'object'),
  record_hash text NOT NULL CHECK (record_hash ~ '^[0-9a-f]{64}$')
);

-- 7. Trial session metadata. The provider owns the cookie; this table only
--    enforces idle and absolute limits and supports logout-everywhere.
CREATE TABLE public.aigas_trial_sessions (
  id text PRIMARY KEY CHECK (char_length(id) BETWEEN 8 AND 200),
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  tenant_id uuid NOT NULL REFERENCES public.aigas_tenants(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_seen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  absolute_expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  ip_hash text CHECK (ip_hash IS NULL OR ip_hash ~ '^[0-9a-f]{64}$')
);

-- 8. Abuse counters. Only keyed hashes are stored, never the raw IP or email.
CREATE TABLE public.aigas_trial_rate_limits (
  bucket text PRIMARY KEY CHECK (char_length(bucket) BETWEEN 3 AND 240),
  window_start timestamptz NOT NULL,
  count integer NOT NULL CHECK (count >= 0)
);

CREATE TABLE public.aigas_trial_auth_events (
  id uuid PRIMARY KEY,
  action text NOT NULL CHECK (action IN ('request','verify','denied')),
  outcome text NOT NULL CHECK (outcome ~ '^[A-Z_]{2,60}$'),
  email_hash text CHECK (email_hash IS NULL OR email_hash ~ '^[0-9a-f]{64}$'),
  ip_hash text CHECK (ip_hash IS NULL OR ip_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- 9. Atomic rate-limit bucket.
CREATE FUNCTION public.aigas_trial_rate_limit(p_bucket text, p_max_count integer, p_window_seconds integer)
RETURNS TABLE(allowed boolean, remaining integer, retry_after integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE current_row public.aigas_trial_rate_limits; now_at timestamptz := clock_timestamp();
BEGIN
  IF p_max_count < 1 OR p_window_seconds < 1 THEN
    RETURN QUERY SELECT false, 0, p_window_seconds; RETURN;
  END IF;
  SELECT * INTO current_row FROM public.aigas_trial_rate_limits r WHERE r.bucket = p_bucket FOR UPDATE;
  IF NOT FOUND OR current_row.window_start + make_interval(secs => p_window_seconds) <= now_at THEN
    INSERT INTO public.aigas_trial_rate_limits(bucket, window_start, count)
    VALUES (p_bucket, now_at, 1)
    ON CONFLICT (bucket) DO UPDATE SET window_start = excluded.window_start, count = 1;
    RETURN QUERY SELECT true, p_max_count - 1, 0; RETURN;
  END IF;
  IF current_row.count >= p_max_count THEN
    RETURN QUERY SELECT false, 0, greatest(1, ceil(extract(epoch FROM (current_row.window_start + make_interval(secs => p_window_seconds) - now_at))))::integer; RETURN;
  END IF;
  UPDATE public.aigas_trial_rate_limits r SET count = r.count + 1 WHERE r.bucket = p_bucket;
  RETURN QUERY SELECT true, p_max_count - current_row.count - 1, 0;
END $$;

-- 10. Start a workspace. One per verified account. The caller supplies the
--     consent version and keyed IP hash; no raw IP is accepted.
CREATE FUNCTION public.aigas_start_trial_workspace(
  owner uuid, consent_version text, ip_hash text, active_hours integer DEFAULT 48, read_only_days integer DEFAULT 7)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE existing uuid; tenant uuid; started timestamptz := clock_timestamp();
BEGIN
  IF owner IS NULL OR consent_version !~ '^[a-z0-9.-]{3,60}$' THEN
    RAISE EXCEPTION 'INVALID_TRIAL_REQUEST' USING ERRCODE = '22023';
  END IF;
  IF active_hours <= 6 OR active_hours > 168 OR read_only_days < 1 OR read_only_days > 30 THEN
    RAISE EXCEPTION 'INVALID_TRIAL_WINDOW' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM neon_auth."user" WHERE id = owner AND "emailVerified" IS TRUE AND banned IS NOT TRUE FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'IDENTITY_NOT_VERIFIED' USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(owner::text, 71));
  SELECT tenant_id INTO existing FROM public.aigas_trial_workspaces WHERE owner_user_id = owner;
  IF FOUND THEN RETURN existing; END IF;
  tenant := gen_random_uuid();
  INSERT INTO public.aigas_tenants(id, name) VALUES (tenant, 'Synthetic Pharma Trial');
  INSERT INTO public.aigas_memberships(tenant_id, user_id, role) VALUES (tenant, owner, 'ADMIN');
  INSERT INTO public.aigas_trial_workspaces(tenant_id, owner_user_id, state, verified_at, started_at, expires_at, expiring_at, read_only_until, config)
  VALUES (tenant, owner, 'active', started, started, started + make_interval(hours => active_hours),
    started + make_interval(hours => active_hours - 6), started + make_interval(hours => active_hours) + make_interval(days => read_only_days),
    jsonb_build_object('active_hours', active_hours, 'expiring_hours', 6, 'read_only_days', read_only_days));
  INSERT INTO public.aigas_trial_consents(id, tenant_id, user_id, text_version, accepted_at, ip_hash)
  VALUES (gen_random_uuid(), tenant, owner, consent_version, started, ip_hash);
  RETURN tenant;
END $$;

-- 11. Purge. Deletes only trial content, then writes a content-free record.
CREATE FUNCTION public.aigas_purge_trial_workspace(wanted uuid)
RETURNS TABLE(assets integer, assessments integer, checks integer, approvals integer, ledger integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE counts jsonb; deleted_at timestamptz := clock_timestamp();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.aigas_trial_workspaces w WHERE w.tenant_id = wanted) THEN
    RAISE EXCEPTION 'TRIAL_NOT_FOUND' USING ERRCODE = '22023';
  END IF;
  SELECT jsonb_build_object(
    'assets', (SELECT count(*) FROM public.aigas_trial_assets WHERE tenant_id = wanted),
    'assessments', (SELECT count(*) FROM public.aigas_trial_assessments WHERE tenant_id = wanted),
    'checks', (SELECT count(*) FROM public.aigas_trial_firewall_checks WHERE tenant_id = wanted),
    'approvals', (SELECT count(*) FROM public.aigas_trial_approvals WHERE tenant_id = wanted),
    'ledger', (SELECT count(*) FROM public.aigas_trial_ledger WHERE tenant_id = wanted)
  ) INTO counts;
  DELETE FROM public.aigas_trial_assessments WHERE tenant_id = wanted;
  DELETE FROM public.aigas_trial_firewall_checks WHERE tenant_id = wanted;
  DELETE FROM public.aigas_trial_approvals WHERE tenant_id = wanted;
  DELETE FROM public.aigas_trial_assets WHERE tenant_id = wanted;
  -- The append-only guard protects the runtime role. The purge function is owned
  -- by the migration role and is the only path allowed to remove evidence.
  ALTER TABLE public.aigas_trial_ledger DISABLE TRIGGER aigas_trial_ledger_append_only;
  DELETE FROM public.aigas_trial_ledger WHERE tenant_id = wanted;
  ALTER TABLE public.aigas_trial_ledger ENABLE TRIGGER aigas_trial_ledger_append_only;
  INSERT INTO public.aigas_trial_deletions(id, tenant_id, deleted_at, counts, record_hash)
  VALUES (gen_random_uuid(), wanted, deleted_at, counts, encode(sha256(convert_to(counts::text || '|' || wanted::text || '|' || deleted_at::text, 'UTF8')), 'hex'));
  UPDATE public.aigas_trial_workspaces SET state = 'purged', updated_at = deleted_at WHERE tenant_id = wanted;
  RETURN QUERY SELECT (counts->>'assets')::integer, (counts->>'assessments')::integer,
    (counts->>'checks')::integer, (counts->>'approvals')::integer, (counts->>'ledger')::integer;
END $$;

-- 12. RLS and grants. Tenant tables use the existing scope helper. The ledger is
--     append-only for the runtime role; the purge function is the only deleter.
ALTER TABLE public.aigas_trial_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aigas_trial_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aigas_trial_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aigas_trial_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aigas_trial_firewall_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aigas_trial_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aigas_trial_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aigas_trial_deletions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aigas_trial_sessions ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE target text;
BEGIN
  FOREACH target IN ARRAY ARRAY[
    'aigas_trial_workspaces','aigas_trial_consents','aigas_trial_assets','aigas_trial_assessments',
    'aigas_trial_firewall_checks','aigas_trial_approvals','aigas_trial_ledger','aigas_trial_sessions'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS aigas_runtime_tenant ON public.%I', target);
    EXECUTE format('DROP POLICY IF EXISTS aigas_client_deny ON public.%I', target);
    EXECUTE format('CREATE POLICY aigas_runtime_tenant ON public.%I FOR ALL TO aigas_runtime USING (public.aigas_tenant_scope(tenant_id)) WITH CHECK (public.aigas_tenant_scope(tenant_id))', target);
    EXECUTE format('CREATE POLICY aigas_client_deny ON public.%I AS RESTRICTIVE FOR ALL TO PUBLIC USING (current_user NOT IN (''authenticated'',''anonymous'',''authenticator'')) WITH CHECK (current_user NOT IN (''authenticated'',''anonymous'',''authenticator''))', target);
  END LOOP;
END $$;

-- The owner must be able to discover their workspace before a tenant scope
-- exists. This is an ownership predicate, not a client-supplied tenant id.
DROP POLICY IF EXISTS aigas_runtime_owner_read ON public.aigas_trial_workspaces;
CREATE POLICY aigas_runtime_owner_read ON public.aigas_trial_workspaces
  FOR SELECT TO aigas_runtime USING (owner_user_id = public.aigas_actor());

-- Deletion records are readable only by the owning tenant; they are inserted by
-- the purge function (SECURITY DEFINER) and never by a client.
DROP POLICY IF EXISTS aigas_runtime_tenant_read ON public.aigas_trial_deletions;
DROP POLICY IF EXISTS aigas_client_deny ON public.aigas_trial_deletions;
CREATE POLICY aigas_runtime_tenant_read ON public.aigas_trial_deletions
  FOR SELECT TO aigas_runtime USING (public.aigas_tenant_scope(tenant_id));
CREATE POLICY aigas_client_deny ON public.aigas_trial_deletions AS RESTRICTIVE FOR ALL TO PUBLIC
  USING (current_user NOT IN ('authenticated','anonymous','authenticator'))
  WITH CHECK (current_user NOT IN ('authenticated','anonymous','authenticator'));

REVOKE ALL ON public.aigas_trial_workspaces, public.aigas_trial_consents, public.aigas_trial_assets,
  public.aigas_trial_assessments, public.aigas_trial_firewall_checks, public.aigas_trial_approvals,
  public.aigas_trial_ledger, public.aigas_trial_deletions, public.aigas_trial_sessions,
  public.aigas_trial_rate_limits, public.aigas_trial_auth_events FROM PUBLIC;

GRANT SELECT, INSERT, UPDATE ON public.aigas_trial_workspaces TO aigas_runtime;
GRANT SELECT, INSERT ON public.aigas_trial_consents TO aigas_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.aigas_trial_assets TO aigas_runtime;
GRANT SELECT, INSERT ON public.aigas_trial_assessments TO aigas_runtime;
GRANT SELECT, INSERT ON public.aigas_trial_firewall_checks TO aigas_runtime;
GRANT SELECT, INSERT, UPDATE ON public.aigas_trial_approvals TO aigas_runtime;
GRANT SELECT, INSERT ON public.aigas_trial_ledger TO aigas_runtime;
GRANT SELECT ON public.aigas_trial_deletions TO aigas_runtime;
GRANT SELECT, INSERT, UPDATE ON public.aigas_trial_sessions TO aigas_runtime;
GRANT SELECT, INSERT, UPDATE ON public.aigas_trial_rate_limits TO aigas_runtime;
GRANT SELECT, INSERT ON public.aigas_trial_auth_events TO aigas_runtime;

REVOKE ALL ON FUNCTION public.aigas_trial_rate_limit(text,integer,integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.aigas_start_trial_workspace(uuid,text,text,integer,integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.aigas_purge_trial_workspace(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aigas_trial_rate_limit(text,integer,integer) TO aigas_runtime;
GRANT EXECUTE ON FUNCTION public.aigas_start_trial_workspace(uuid,text,text,integer,integer) TO aigas_runtime;
GRANT EXECUTE ON FUNCTION public.aigas_purge_trial_workspace(uuid) TO aigas_runtime;

COMMIT;
