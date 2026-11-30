-- LOCAL PREPARATION ONLY — NOT APPLIED TO ANY TARGET.
--
-- Independent per-product commercial entitlements for AIGAS.
--
-- Kernel is deliberately absent: it is the shared foundation and never a
-- product, a licence line, or a separately priced grant. Each of the five
-- products owns its own row, so activating or suspending one product never
-- implies another product and never forces the purchase of a second product.
--
-- No price, invoice, checkout, renewal or automatic charge column exists here.
-- A row records an owner decision reference and a contract reference only; the
-- approved price itself stays in the owner decision register, not in the tenant
-- database. Writes are operator-only through the reviewed function below.

BEGIN;

CREATE TABLE public.aigas_product_entitlements (
  tenant_id uuid NOT NULL REFERENCES public.aigas_tenants(id),
  product_slug text NOT NULL CHECK (product_slug IN ('firewall','ledger','human-gate','risk-engine','secure-chat')),
  entitlement_kind text NOT NULL CHECK (entitlement_kind IN ('SUBSCRIPTION','PERPETUAL','ON_PREMISE')),
  state text NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING','ACTIVE','SUSPENDED','EXPIRED','REVOKED')),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  owner_decision_reference text NOT NULL CHECK (char_length(btrim(owner_decision_reference)) BETWEEN 2 AND 120),
  contract_reference text CHECK (contract_reference IS NULL OR char_length(btrim(contract_reference)) BETWEEN 2 AND 120),
  approved_by uuid REFERENCES neon_auth."user"(id),
  suspended_at timestamptz,
  revoked_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, product_slug),
  -- Perpetual licences have no end date. Term licences must carry a real window.
  CHECK (
    (entitlement_kind = 'PERPETUAL' AND ends_at IS NULL)
    OR (entitlement_kind <> 'PERPETUAL' AND ends_at IS NOT NULL AND ends_at > starts_at)
  ),
  CHECK (state <> 'SUSPENDED' OR suspended_at IS NOT NULL),
  CHECK (state <> 'REVOKED' OR revoked_at IS NOT NULL)
);

CREATE TABLE public.aigas_product_entitlement_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  product_slug text NOT NULL,
  action text NOT NULL CHECK (action IN ('ACTIVATE','SUSPEND','RESUME','EXPIRE','REVOKE')),
  from_state text CHECK (from_state IN ('PENDING','ACTIVE','SUSPENDED','EXPIRED','REVOKED')),
  to_state text NOT NULL CHECK (to_state IN ('PENDING','ACTIVE','SUSPENDED','EXPIRED','REVOKED')),
  actor_user_id uuid REFERENCES neon_auth."user"(id),
  reason text CHECK (reason IS NULL OR char_length(btrim(reason)) BETWEEN 3 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, product_slug) REFERENCES public.aigas_product_entitlements(tenant_id, product_slug)
);

CREATE INDEX aigas_product_entitlement_events_tenant_idx
  ON public.aigas_product_entitlement_events(tenant_id, product_slug, created_at DESC);

ALTER TABLE public.aigas_product_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aigas_product_entitlement_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.aigas_product_entitlements, public.aigas_product_entitlement_events FROM PUBLIC;

-- Tenants may read only their own entitlement. No tenant write policy exists;
-- the table is operator-provisioned.
CREATE POLICY product_entitlement_read ON public.aigas_product_entitlements
  FOR SELECT TO aigas_runtime USING (public.aigas_tenant_scope(tenant_id));
CREATE POLICY product_entitlement_event_read ON public.aigas_product_entitlement_events
  FOR SELECT TO aigas_runtime USING (public.aigas_tenant_scope(tenant_id));

-- One reviewed operator path. It requires an active named operator (the same
-- roster used by the trial channel), never a tenant role or a request field.
CREATE FUNCTION public.aigas_set_product_entitlement(
  requested_tenant uuid,
  product text,
  action text,
  kind text,
  owner_reference text,
  contract_reference text,
  starts timestamptz,
  ends timestamptz,
  reason text
) RETURNS TABLE(state text, version integer, starts_at timestamptz, ends_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,public AS $$
#variable_conflict use_column
DECLARE
  actor uuid := public.aigas_actor();
  operator_ok boolean;
  previous public.aigas_product_entitlements;
  next_state text;
  now_at timestamptz := clock_timestamp();
BEGIN
  IF requested_tenant IS NULL OR product NOT IN ('firewall','ledger','human-gate','risk-engine','secure-chat') THEN
    RAISE EXCEPTION 'INVALID_ENTITLEMENT_SCOPE' USING ERRCODE='22023';
  END IF;
  IF kind NOT IN ('SUBSCRIPTION','PERPETUAL','ON_PREMISE') OR action NOT IN ('ACTIVATE','SUSPEND','RESUME','EXPIRE','REVOKE') THEN
    RAISE EXCEPTION 'INVALID_ENTITLEMENT_INPUT' USING ERRCODE='22023';
  END IF;
  IF owner_reference IS NULL OR char_length(btrim(owner_reference)) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'OWNER_DECISION_REQUIRED' USING ERRCODE='22023';
  END IF;
  IF contract_reference IS NOT NULL AND char_length(btrim(contract_reference)) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'INVALID_CONTRACT_REFERENCE' USING ERRCODE='22023';
  END IF;
  IF action = 'ACTIVATE' AND (
       (kind = 'PERPETUAL' AND ends IS NOT NULL)
       OR (kind <> 'PERPETUAL' AND (ends IS NULL OR starts IS NULL OR ends <= starts))
     ) THEN
    RAISE EXCEPTION 'INVALID_LICENCE_WINDOW' USING ERRCODE='22023';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.aigas_trial_operators o
    JOIN neon_auth."user" u ON u.id = o.user_id
    WHERE o.user_id = actor AND o.status = 'ACTIVE' AND u.banned IS NOT TRUE
  ) INTO operator_ok;
  IF NOT operator_ok THEN
    RAISE EXCEPTION 'OPERATOR_REQUIRED' USING ERRCODE='42501';
  END IF;

  SELECT * INTO previous FROM public.aigas_product_entitlements
    WHERE tenant_id = requested_tenant AND product_slug = product FOR UPDATE;

  IF action = 'ACTIVATE' THEN
    next_state := CASE WHEN starts > now_at THEN 'PENDING' ELSE 'ACTIVE' END;
    INSERT INTO public.aigas_product_entitlements
      (tenant_id,product_slug,entitlement_kind,state,starts_at,ends_at,owner_decision_reference,
       contract_reference,approved_by,suspended_at,revoked_at)
    VALUES
      (requested_tenant,product,kind,next_state,starts,ends,btrim(owner_reference),
       NULLIF(btrim(contract_reference),''),actor,NULL,NULL)
    ON CONFLICT (tenant_id,product_slug) DO UPDATE SET
      entitlement_kind=EXCLUDED.entitlement_kind,
      state=EXCLUDED.state,
      starts_at=EXCLUDED.starts_at,
      ends_at=EXCLUDED.ends_at,
      owner_decision_reference=EXCLUDED.owner_decision_reference,
      contract_reference=EXCLUDED.contract_reference,
      approved_by=EXCLUDED.approved_by,
      suspended_at=NULL,
      revoked_at=NULL,
      version=public.aigas_product_entitlements.version+1,
      updated_at=now_at;
  ELSIF action = 'SUSPEND' THEN
    IF previous IS NULL OR previous.state <> 'ACTIVE' THEN
      RAISE EXCEPTION 'ENTITLEMENT_NOT_ACTIVE' USING ERRCODE='P0001';
    END IF;
    next_state := 'SUSPENDED';
    UPDATE public.aigas_product_entitlements SET state=next_state,suspended_at=now_at,version=version+1,updated_at=now_at
      WHERE tenant_id=requested_tenant AND product_slug=product;
  ELSIF action = 'RESUME' THEN
    IF previous IS NULL OR previous.state <> 'SUSPENDED' THEN
      RAISE EXCEPTION 'ENTITLEMENT_NOT_SUSPENDED' USING ERRCODE='P0001';
    END IF;
    IF previous.ends_at IS NOT NULL AND previous.ends_at <= now_at THEN
      RAISE EXCEPTION 'ENTITLEMENT_WINDOW_ENDED' USING ERRCODE='P0001';
    END IF;
    next_state := 'ACTIVE';
    UPDATE public.aigas_product_entitlements SET state=next_state,suspended_at=NULL,version=version+1,updated_at=now_at
      WHERE tenant_id=requested_tenant AND product_slug=product;
  ELSIF action = 'EXPIRE' THEN
    IF previous IS NULL OR previous.state NOT IN ('ACTIVE','SUSPENDED') OR previous.ends_at IS NULL OR previous.ends_at > now_at THEN
      RAISE EXCEPTION 'ENTITLEMENT_NOT_DUE' USING ERRCODE='P0001';
    END IF;
    next_state := 'EXPIRED';
    UPDATE public.aigas_product_entitlements SET state=next_state,version=version+1,updated_at=now_at
      WHERE tenant_id=requested_tenant AND product_slug=product;
  ELSE
    IF previous IS NULL THEN
      RAISE EXCEPTION 'ENTITLEMENT_NOT_FOUND' USING ERRCODE='P0001';
    END IF;
    next_state := 'REVOKED';
    UPDATE public.aigas_product_entitlements SET state=next_state,revoked_at=now_at,version=version+1,updated_at=now_at
      WHERE tenant_id=requested_tenant AND product_slug=product;
  END IF;

  INSERT INTO public.aigas_product_entitlement_events
    (tenant_id,product_slug,action,from_state,to_state,actor_user_id,reason)
  VALUES (requested_tenant,product,action,previous.state,next_state,actor,NULLIF(btrim(reason),''));

  RETURN QUERY SELECT e.state,e.version,e.starts_at,e.ends_at
    FROM public.aigas_product_entitlements e
    WHERE e.tenant_id=requested_tenant AND e.product_slug=product;
END $$;

REVOKE ALL ON FUNCTION public.aigas_set_product_entitlement(uuid,text,text,text,text,text,timestamptz,timestamptz,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.aigas_set_product_entitlement(uuid,text,text,text,text,text,timestamptz,timestamptz,text) TO aigas_runtime;

-- Runtime reads only. Provisioning stays with the reviewed function above.
GRANT SELECT ON TABLE public.aigas_product_entitlements TO aigas_runtime;
GRANT SELECT ON TABLE public.aigas_product_entitlement_events TO aigas_runtime;

COMMIT;
