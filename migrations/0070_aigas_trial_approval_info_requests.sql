-- R12.8.2-E.1 — Human Gate information requests (E-HG-07 / C-04 / F-14).
-- Local source migration; never applied to production by the agent.
-- The approval row (aigas_trial_approvals) is NOT modified: a request is a
-- separate tenant-scoped record so the existing approval state CHECK stays
-- untouched. One OPEN request per approval is enforced by a partial unique
-- index; idempotency keys are unique per tenant. RLS + RESTRICTIVE deny policy
-- follow the 0069 hardening baseline.
BEGIN;

CREATE TABLE IF NOT EXISTS public.aigas_trial_approval_info_requests (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.aigas_tenants(id) ON DELETE CASCADE,
  approval_id uuid NOT NULL REFERENCES public.aigas_trial_approvals(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES neon_auth."user"(id),
  questions jsonb NOT NULL CHECK (jsonb_typeof(questions) = 'array' AND jsonb_array_length(questions) BETWEEN 1 AND 5),
  rationale text NOT NULL CHECK (char_length(btrim(rationale)) BETWEEN 2 AND 500),
  state text NOT NULL DEFAULT 'OPEN' CHECK (state IN ('OPEN', 'RESPONDED', 'CANCELLED')),
  idempotency_key text CHECK (idempotency_key IS NULL OR idempotency_key ~ '^[a-z0-9-]{8,64}$'),
  due_at timestamptz,
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  responded_by uuid REFERENCES neon_auth."user"(id),
  response text CHECK (response IS NULL OR char_length(btrim(response)) BETWEEN 2 AND 800),
  response_evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
  responded_at timestamptz,
  CHECK (
    (state = 'OPEN' AND responded_by IS NULL AND response IS NULL)
    OR (state = 'RESPONDED' AND responded_by IS NOT NULL AND response IS NOT NULL)
    OR state = 'CANCELLED'
  )
);

CREATE INDEX IF NOT EXISTS aigas_trial_approval_info_requests_tenant_idx
  ON public.aigas_trial_approval_info_requests(tenant_id, approval_id, requested_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS aigas_trial_approval_info_requests_open_idx
  ON public.aigas_trial_approval_info_requests(approval_id) WHERE state = 'OPEN';
CREATE UNIQUE INDEX IF NOT EXISTS aigas_trial_approval_info_requests_idempotency_idx
  ON public.aigas_trial_approval_info_requests(tenant_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

ALTER TABLE public.aigas_trial_approval_info_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS aigas_runtime_tenant ON public.aigas_trial_approval_info_requests;
DROP POLICY IF EXISTS aigas_client_deny ON public.aigas_trial_approval_info_requests;

CREATE POLICY aigas_runtime_tenant ON public.aigas_trial_approval_info_requests
  FOR ALL TO aigas_runtime
  USING (public.aigas_tenant_scope(tenant_id))
  WITH CHECK (public.aigas_tenant_scope(tenant_id));

CREATE POLICY aigas_client_deny ON public.aigas_trial_approval_info_requests
  AS RESTRICTIVE FOR ALL TO PUBLIC
  USING (current_user NOT IN ('authenticated', 'anonymous', 'authenticator'))
  WITH CHECK (current_user NOT IN ('authenticated', 'anonymous', 'authenticator'));

REVOKE ALL ON public.aigas_trial_approval_info_requests FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON public.aigas_trial_approval_info_requests TO aigas_runtime;

-- Fail closed: refuse to commit if the new table lost RLS or its deny policy.
DO $$
BEGIN
  IF NOT (SELECT c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relname = 'aigas_trial_approval_info_requests') THEN
    RAISE EXCEPTION 'aigas_trial_approval_info_requests RLS disabled';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
                  WHERE c.relname = 'aigas_trial_approval_info_requests' AND p.polname = 'aigas_client_deny') THEN
    RAISE EXCEPTION 'aigas_trial_approval_info_requests deny policy missing';
  END IF;
END $$;

COMMIT;
