BEGIN;

CREATE OR REPLACE FUNCTION public.aigas_start_trial_workspace(
  owner uuid, consent_version text, ip_hash text, active_hours integer DEFAULT 48, read_only_days integer DEFAULT 7)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE existing uuid; tenant uuid; started timestamptz; expires timestamptz; legacy_status text;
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
  PERFORM pg_advisory_xact_lock(hashtextextended(owner::text, 34));
  PERFORM 1 FROM neon_auth."user" WHERE id = owner AND "emailVerified" IS TRUE AND banned IS NOT TRUE FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'IDENTITY_NOT_VERIFIED' USING ERRCODE = '42501'; END IF;
  started := clock_timestamp();
  SELECT tenant_id INTO existing FROM public.aigas_trial_workspaces WHERE owner_user_id = owner;
  IF FOUND THEN
    PERFORM 1 FROM public.aigas_lock_member(existing, owner);
    IF NOT FOUND THEN RAISE EXCEPTION 'TRIAL_MEMBERSHIP_REVOKED' USING ERRCODE = '42501'; END IF;
    INSERT INTO public.aigas_trial_consents(id, tenant_id, user_id, text_version, accepted_at, ip_hash)
    VALUES (gen_random_uuid(), existing, owner, consent_version, started, ip_hash)
    ON CONFLICT (user_id, text_version) DO NOTHING;
    RETURN existing;
  END IF;
  -- Preserve the original tenant, membership and clock for legacy allocations.
  SELECT t.tenant_id, t.started_at, t.expires_at, t.status
    INTO tenant, started, expires, legacy_status
    FROM public.aigas_self_service_trials t WHERE t.user_id = owner;
  IF FOUND THEN
    PERFORM 1 FROM public.aigas_lock_member(tenant, owner);
    IF NOT FOUND OR legacy_status NOT IN ('ACTIVE', 'EXPIRED') THEN
      RAISE EXCEPTION 'TRIAL_MEMBERSHIP_REVOKED' USING ERRCODE = '42501';
    END IF;
  ELSE
    started := clock_timestamp();
    expires := started + make_interval(hours => active_hours);
    tenant := gen_random_uuid();
    INSERT INTO public.aigas_tenants(id, name) VALUES (tenant, 'Synthetic Pharma Trial');
    INSERT INTO public.aigas_memberships(tenant_id, user_id, role) VALUES (tenant, owner, 'ADMIN');
  END IF;
  INSERT INTO public.aigas_trial_workspaces(tenant_id, owner_user_id, state, verified_at, started_at, expires_at, expiring_at, read_only_until, config)
  VALUES (tenant, owner, CASE WHEN legacy_status = 'EXPIRED' THEN 'read_only_export' ELSE 'active' END,
    started, started, expires, expires - interval '6 hours', expires + make_interval(days => read_only_days),
    jsonb_build_object('active_hours', active_hours, 'expiring_hours', 6, 'read_only_days', read_only_days));
  INSERT INTO public.aigas_trial_consents(id, tenant_id, user_id, text_version, accepted_at, ip_hash)
  VALUES (gen_random_uuid(), tenant, owner, consent_version, clock_timestamp(), ip_hash);
  RETURN tenant;
END $$;

COMMIT;
