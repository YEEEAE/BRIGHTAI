BEGIN;
ALTER TABLE public.aigas_trial_workspaces ADD COLUMN IF NOT EXISTS original_read_only_until timestamptz;
-- Only approved billing operators can settle a contract. No checkout callback
-- or tenant membership grants this role. Provisioning stays outside runtime.
CREATE TABLE IF NOT EXISTS public.aigas_billing_operators (
  contract_ref text PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.aigas_tenants(id),
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  approval_reference text NOT NULL CHECK(length(trim(approval_reference)) BETWEEN 2 AND 120),
  expires_at timestamptz NOT NULL,
  retention_reference text,
  retain_until timestamptz,
  CHECK ((retention_reference IS NULL AND retain_until IS NULL) OR
         (retention_reference IS NOT NULL AND length(trim(retention_reference)) BETWEEN 2 AND 120
          AND retain_until IS NOT NULL AND isfinite(retain_until))),
  revoked_at timestamptz
);
CREATE TABLE IF NOT EXISTS public.aigas_contract_events (
  tenant_id uuid NOT NULL REFERENCES public.aigas_tenants(id),
  event_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  request jsonb NOT NULL,
  result jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,event_id)
);
ALTER TABLE public.aigas_billing_operators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aigas_contract_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aigas_billing_operators, public.aigas_contract_events FROM PUBLIC, aigas_runtime;

-- A batch contains only changed lines. Every line must match the latest
-- version, even when the entitlement was issued through the older operator path.
CREATE OR REPLACE FUNCTION public.aigas_apply_contract(eid uuid, decision text, contract text, lines jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE
  t uuid;
  retention_end timestamptz;
  trial public.aigas_trial_workspaces;
  actor uuid := public.aigas_actor();
  payload jsonb := jsonb_build_object('decision',decision,'contract',contract,'lines',lines);
  prior public.aigas_contract_events;
  line jsonb;
  old public.aigas_product_entitlements;
  op text;
  item record;
  results jsonb := '[]';
BEGIN
  SELECT b.tenant_id,b.retain_until INTO t,retention_end FROM public.aigas_billing_operators b
    JOIN public.aigas_trial_operators o ON o.user_id=b.user_id
    JOIN neon_auth."user" u ON u.id=b.user_id
    WHERE b.contract_ref=contract AND b.user_id=actor AND b.revoked_at IS NULL AND b.expires_at>clock_timestamp()
      AND o.status='ACTIVE' AND u.banned IS NOT TRUE FOR SHARE OF b,o,u;
  IF NOT FOUND THEN RAISE EXCEPTION 'BILLING_OPERATOR_REQUIRED' USING ERRCODE='42501'; END IF;
  IF t IS NULL OR eid IS NULL OR nullif(trim(contract),'') IS NULL OR decision IS NULL
    OR lines IS NULL OR jsonb_typeof(lines)<>'array' OR jsonb_array_length(lines) NOT BETWEEN 1 AND 5
    OR (SELECT count(DISTINCT x->>'product') FROM jsonb_array_elements(lines) x)<>jsonb_array_length(lines)
  THEN RAISE EXCEPTION 'INVALID_CONTRACT' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text,72));
  PERFORM pg_advisory_xact_lock(hashtextextended('human-gate:'||t::text,0));
  SELECT * INTO prior FROM public.aigas_contract_events WHERE tenant_id=t AND event_id=eid;
  IF FOUND THEN
    IF prior.request<>payload OR prior.actor_id<>actor THEN RAISE EXCEPTION 'EVENT_CONFLICT'; END IF;
    RETURN jsonb_build_object('duplicate',true,'lines',prior.result);
  END IF;
  SELECT * INTO trial FROM public.aigas_trial_workspaces WHERE tenant_id=t FOR UPDATE;
  FOR line IN SELECT value FROM jsonb_array_elements(lines) ORDER BY value->>'product' LOOP
    op := line->>'action';
    SELECT * INTO old FROM public.aigas_product_entitlements
      WHERE tenant_id=t AND product_slug=line->>'product' FOR UPDATE;
    IF (line->>'version')::integer IS DISTINCT FROM coalesce(old.version,0)
      OR op IS NULL OR op NOT IN ('ACTIVATE','RENEW','SUSPEND','RESUME','EXPIRE','REVOKE')
      OR (op='ACTIVATE' AND (old.state IN ('ACTIVE','PENDING','SUSPENDED') OR old.contract_reference IS DISTINCT FROM contract AND old.version IS NOT NULL))
      OR (op<>'ACTIVATE' AND (old.version IS NULL OR old.contract_reference IS DISTINCT FROM trim(contract)
          OR old.state='REVOKED'))
      OR (op='RENEW' AND (old.state NOT IN ('ACTIVE','EXPIRED') OR old.ends_at IS NULL
          OR line->>'endsAt' IS NULL OR (line->>'endsAt')::timestamptz<=greatest(old.ends_at,clock_timestamp())))
    THEN RAISE EXCEPTION 'CONTRACT_TRANSITION_REFUSED'; END IF;
    IF op='ACTIVATE' AND (line->>'kind' IS NULL OR line->>'startsAt' IS NULL
      OR (line->>'startsAt')::timestamptz>clock_timestamp()
      OR (line->>'endsAt')::timestamptz<=clock_timestamp())
    THEN RAISE EXCEPTION 'INVALID_ACTIVATION' USING ERRCODE='22023'; END IF;
    IF trial.tenant_id IS NOT NULL AND op IN ('ACTIVATE','RENEW','RESUME') THEN
      IF trial.state IN ('purged','pending_verification') OR trial.read_only_until<=clock_timestamp()
        OR retention_end IS NULL OR retention_end<=clock_timestamp()
        OR coalesce(CASE WHEN op='RESUME' THEN old.ends_at ELSE (line->>'endsAt')::timestamptz END,'infinity'::timestamptz)>retention_end
      THEN RAISE EXCEPTION 'TRIAL_RETENTION_DECISION_REQUIRED'; END IF;
      -- Only an independently provisioned, finite retention decision may
      -- move the purge deadline. Never restart or extend the trial clock.
      UPDATE public.aigas_trial_workspaces SET original_read_only_until=coalesce(original_read_only_until,read_only_until),
        read_only_until=greatest(read_only_until,retention_end)
        WHERE tenant_id=t;
    END IF;
    SELECT * INTO item FROM public.aigas_set_product_entitlement(t,line->>'product',
      CASE WHEN op='RENEW' THEN 'ACTIVATE' ELSE op END,
      CASE WHEN op='ACTIVATE' THEN line->>'kind' ELSE old.entitlement_kind END,
      decision,contract,CASE WHEN op='RENEW' THEN old.starts_at ELSE (line->>'startsAt')::timestamptz END,
      (line->>'endsAt')::timestamptz,'Contract event '||eid);
    results := results || jsonb_build_array(jsonb_build_object('product',line->>'product','state',item.state,'version',item.version));
  END LOOP;
  INSERT INTO public.aigas_contract_events(tenant_id,event_id,actor_id,request,result) VALUES(t,eid,actor,payload,results);
  RETURN jsonb_build_object('duplicate',false,'lines',results);
END $$;
REVOKE ALL ON FUNCTION public.aigas_apply_contract(uuid,text,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aigas_apply_contract(uuid,text,text,jsonb) TO aigas_runtime;
DO $$
DECLARE client_role name;
BEGIN
  FOR client_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('authenticated','anonymous','authenticator') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.aigas_apply_contract(uuid,text,text,jsonb) FROM %I',client_role);
    EXECUTE format('REVOKE ALL ON TABLE public.aigas_billing_operators, public.aigas_contract_events FROM %I',client_role);
  END LOOP;
END $$;
COMMIT;
