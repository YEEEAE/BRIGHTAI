-- Apply after 0060 on fresh and existing databases. Keep migration receipts immutable.
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aigas_trial_lifecycle') THEN
    CREATE ROLE aigas_trial_lifecycle NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO aigas_trial_lifecycle;

REVOKE INSERT, UPDATE ON public.aigas_trial_workspaces FROM aigas_runtime;
REVOKE INSERT ON public.aigas_trial_consents FROM aigas_runtime;
REVOKE SELECT, INSERT, UPDATE ON public.aigas_trial_rate_limits FROM aigas_runtime;
REVOKE SELECT ON public.aigas_trial_auth_events FROM aigas_runtime;
REVOKE ALL ON FUNCTION public.aigas_purge_trial_workspace(uuid) FROM PUBLIC, aigas_runtime;
CREATE OR REPLACE FUNCTION public.aigas_trial_rate_limit(p_bucket text, p_max_count integer, p_window_seconds integer)
RETURNS TABLE(allowed boolean, remaining integer, retry_after integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE current_row public.aigas_trial_rate_limits; now_at timestamptz;
BEGIN
  IF p_max_count < 1 OR p_window_seconds < 1 THEN
    RETURN QUERY SELECT false, 0, p_window_seconds; RETURN;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_bucket, 73));
  now_at := clock_timestamp();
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

CREATE OR REPLACE FUNCTION public.aigas_start_trial_workspace(
  owner uuid, consent_version text, ip_hash text, active_hours integer DEFAULT 48, read_only_days integer DEFAULT 7)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE existing uuid; tenant uuid; started timestamptz := clock_timestamp();
BEGIN
  IF owner IS NULL OR owner IS DISTINCT FROM public.aigas_actor() THEN
    RAISE EXCEPTION 'TRIAL_ACTOR_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF consent_version IS DISTINCT FROM 'trial-consent-v1' THEN
    RAISE EXCEPTION 'INVALID_TRIAL_REQUEST' USING ERRCODE = '22023';
  END IF;
  IF active_hours IS DISTINCT FROM 48 OR read_only_days IS DISTINCT FROM 7 THEN
    RAISE EXCEPTION 'INVALID_TRIAL_WINDOW' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM neon_auth."user" WHERE id = owner AND "emailVerified" IS TRUE AND banned IS NOT TRUE FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'IDENTITY_NOT_VERIFIED' USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(owner::text, 34));
  SELECT tenant_id INTO existing FROM public.aigas_trial_workspaces WHERE owner_user_id = owner;
  IF FOUND THEN
    INSERT INTO public.aigas_trial_consents(id, tenant_id, user_id, text_version, accepted_at, ip_hash)
    VALUES (gen_random_uuid(), existing, owner, consent_version, started, ip_hash)
    ON CONFLICT (user_id, text_version) DO NOTHING;
    RETURN existing;
  END IF;
  IF EXISTS (SELECT 1 FROM public.aigas_self_service_trials WHERE user_id = owner) THEN
    RAISE EXCEPTION 'TRIAL_ALREADY_ALLOCATED' USING ERRCODE = '23505';
  END IF;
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

CREATE OR REPLACE FUNCTION public.aigas_start_self_service_trial(requested uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid := public.aigas_actor(); wanted uuid; asset uuid; started timestamptz;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'IDENTITY_NOT_VERIFIED' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(actor::text,34));
 PERFORM 1 FROM neon_auth."user" WHERE id=actor AND "emailVerified" IS TRUE AND banned IS NOT TRUE FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'IDENTITY_NOT_VERIFIED' USING ERRCODE='42501'; END IF;
 SELECT tenant_id INTO wanted FROM public.aigas_self_service_trials WHERE user_id=actor;
 IF FOUND THEN
  PERFORM public.aigas_read_self_service_trial(requested);
  RETURN wanted;
 END IF;
 IF EXISTS (SELECT 1 FROM public.aigas_trial_workspaces WHERE owner_user_id=actor) THEN
  RAISE EXCEPTION 'TRIAL_ALREADY_ALLOCATED' USING ERRCODE='23505';
 END IF;
 IF requested IS NOT NULL THEN
  RAISE EXCEPTION 'TRIAL_WORKSPACE_MISMATCH' USING ERRCODE='42501';
 END IF;
 IF EXISTS (SELECT 1 FROM public.aigas_self_service_dependencies() WHERE NOT ready) THEN
  RAISE EXCEPTION 'TRIAL_DEPENDENCIES_UNAVAILABLE' USING ERRCODE='55000';
 END IF;
 wanted := gen_random_uuid(); started := clock_timestamp();
 INSERT INTO public.aigas_tenants(id,name) VALUES(wanted,'Synthetic Trial');
 INSERT INTO public.aigas_memberships(tenant_id,user_id,role) VALUES(wanted,actor,'MEMBER');
 INSERT INTO public.aigas_self_service_trials(user_id,tenant_id,started_at,expires_at,status,activation_source)
 VALUES(actor,wanted,started,started+interval '48 hours','ACTIVE','SELF_SERVICE');
 asset := gen_random_uuid();
 INSERT INTO public.aigas_re_assets(id,tenant_id,name,owner,purpose,data_classification,created_by)
 VALUES(asset,wanted,'SYNTHETIC — policy assistant','Synthetic team','Synthetic evaluation only; no customer data or provider','PUBLIC',actor);
 INSERT INTO public.aigas_re_asset_revisions(tenant_id,asset_id,asset_version,asset_snapshot,changed_by)
 SELECT wanted,asset,1,jsonb_build_object('name',name,'owner',owner,'purpose',purpose,'data_classification',data_classification),actor
 FROM public.aigas_re_assets WHERE tenant_id=wanted AND id=asset;
 INSERT INTO public.aigas_product_access(tenant_id,product_slug)
 SELECT wanted,unnest(ARRAY['firewall','ledger','human-gate','risk-engine','secure-chat']);
 INSERT INTO public.aigas_exploration_grants(tenant_id,product_slug,starts_at,ends_at,limit_units,approved_by,approval_reference)
 SELECT wanted,unnest(ARRAY['firewall','ledger','human-gate','risk-engine','secure-chat']),started,started+interval '48 hours',100,actor,'SELF_SERVICE_SYNTHETIC_BROWSE_V1';
 INSERT INTO public.aigas_audit_events(id,tenant_id,actor_user_id,action,created_at)
 VALUES(gen_random_uuid(),wanted,actor,'trial.synthetic.started',started);
 IF NOT FOUND THEN RAISE EXCEPTION 'EVIDENCE_UNAVAILABLE'; END IF;
 RETURN wanted;
END $$;

-- Trial members share identity and membership records with Kernel but are
-- excluded from its enterprise tenant selection.
CREATE FUNCTION public.aigas_is_trial_workspace(wanted uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT public.aigas_is_tenant_member(wanted) AND EXISTS (
    SELECT 1 FROM public.aigas_trial_workspaces WHERE tenant_id = wanted
  )
$$;
REVOKE ALL ON FUNCTION public.aigas_is_trial_workspace(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aigas_is_trial_workspace(uuid) TO aigas_runtime;

-- The ledger guard remains installed throughout the transaction. Only the purge
-- definer can delete an individual ledger row after its tenant's retention ends.
CREATE OR REPLACE FUNCTION public.aigas_trial_ledger_reject_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_user = pg_get_userbyid((SELECT proowner FROM pg_proc
      WHERE oid = 'public.aigas_purge_trial_workspace(uuid)'::regprocedure))
    AND EXISTS (SELECT 1 FROM public.aigas_trial_workspaces w
      WHERE w.tenant_id = OLD.tenant_id AND w.state IN ('active','expiring','read_only_export')
        AND w.read_only_until <= clock_timestamp()) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Trial ledger rows are append-only' USING ERRCODE = '42501';
END $$;

CREATE OR REPLACE FUNCTION public.aigas_purge_trial_workspace(wanted uuid)
RETURNS TABLE(assets integer, assessments integer, checks integer, approvals integer, ledger integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE counts jsonb; deleted_at timestamptz; workspace public.aigas_trial_workspaces;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(wanted::text, 72));
  SELECT w.* INTO workspace FROM public.aigas_trial_workspaces w WHERE w.tenant_id = wanted FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TRIAL_NOT_FOUND' USING ERRCODE = '22023';
  END IF;
  deleted_at := clock_timestamp();
  IF workspace.state = 'purged' THEN
    SELECT d.counts INTO STRICT counts FROM public.aigas_trial_deletions d
      WHERE d.tenant_id = wanted ORDER BY d.deleted_at, d.id LIMIT 1;
  ELSE
    IF workspace.state = 'pending_verification' OR workspace.read_only_until > deleted_at THEN
      RAISE EXCEPTION 'TRIAL_RETENTION_ACTIVE' USING ERRCODE = '42501';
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
    DELETE FROM public.aigas_trial_ledger WHERE tenant_id = wanted;
    INSERT INTO public.aigas_trial_deletions(id, tenant_id, deleted_at, counts, record_hash)
    VALUES (gen_random_uuid(), wanted, deleted_at, counts, encode(sha256(convert_to(counts::text || '|' || wanted::text || '|' || deleted_at::text, 'UTF8')), 'hex'));
    UPDATE public.aigas_trial_workspaces SET state = 'purged', updated_at = deleted_at WHERE tenant_id = wanted;
  END IF;
  RETURN QUERY SELECT (counts->>'assets')::integer, (counts->>'assessments')::integer,
    (counts->>'checks')::integer, (counts->>'approvals')::integer, (counts->>'ledger')::integer;
END $$;

-- The scheduler receives only a global count. Database time drives both the
-- preview and the guarded purge. A bounded batch can be safely retried.
CREATE FUNCTION public.aigas_run_trial_retention(p_apply boolean)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE wanted uuid; processed integer := 0; cutoff timestamptz := clock_timestamp();
BEGIN
  IF p_apply IS NOT TRUE THEN
    RETURN (SELECT count(*)::integer FROM public.aigas_trial_workspaces
      WHERE state IN ('active','expiring','read_only_export') AND read_only_until <= cutoff);
  END IF;
  IF NOT pg_try_advisory_xact_lock(hashtextextended('aigas_trial_retention', 72)) THEN
    RETURN 0;
  END IF;
  FOR wanted IN SELECT w.tenant_id FROM public.aigas_trial_workspaces w
    WHERE w.state IN ('active','expiring','read_only_export') AND w.read_only_until <= cutoff
    ORDER BY w.read_only_until, w.tenant_id LIMIT 100
  LOOP
    PERFORM public.aigas_purge_trial_workspace(wanted);
    processed := processed + 1;
  END LOOP;
  RETURN processed;
END $$;

-- Neon database defaults can grant explicit ACLs to API client roles.
DO $$
DECLARE client_role name;
BEGIN
  FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('authenticated','anonymous','authenticator') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.aigas_purge_trial_workspace(uuid),
      public.aigas_start_trial_workspace(uuid,text,text,integer,integer),
      public.aigas_trial_rate_limit(text,integer,integer), public.aigas_is_trial_workspace(uuid),
      public.aigas_run_trial_retention(boolean) FROM %I', client_role);
    EXECUTE format('REVOKE ALL ON TABLE public.aigas_trial_workspaces, public.aigas_trial_consents,
      public.aigas_trial_assets, public.aigas_trial_assessments, public.aigas_trial_firewall_checks,
      public.aigas_trial_approvals, public.aigas_trial_ledger, public.aigas_trial_deletions,
      public.aigas_trial_sessions, public.aigas_trial_rate_limits, public.aigas_trial_auth_events
      FROM %I', client_role);
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.aigas_run_trial_retention(boolean) FROM PUBLIC, aigas_runtime;
GRANT EXECUTE ON FUNCTION public.aigas_run_trial_retention(boolean) TO aigas_trial_lifecycle;

COMMIT;
