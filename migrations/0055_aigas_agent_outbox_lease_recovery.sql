-- P21 — durable outbox lease, restart recovery and provider-attempt ledger.
--
-- Additive only. The outbox row written with the run/step evidence stays the
-- single durable event. A lease makes dispatch exclusive without holding a
-- transaction across the send; an expired lease is recoverable. Provider
-- attempts are recorded before any paid call so a restart can mark the outcome
-- uncertain instead of issuing a second call.
BEGIN;

ALTER TABLE public.aigas_outbox
  ADD COLUMN IF NOT EXISTS lease_owner text
    CHECK (lease_owner IS NULL OR lease_owner ~ '^[A-Za-z0-9_.:-]{1,64}$'),
  ADD COLUMN IF NOT EXISTS lease_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS dispatched_at timestamptz;

CREATE INDEX IF NOT EXISTS aigas_outbox_dispatch_due
  ON public.aigas_outbox (tenant_id, next_attempt_at, created_at)
  WHERE status IN ('PENDING','FAILED');

ALTER TABLE public.aigas_agent_runs
  ADD COLUMN IF NOT EXISTS usage_input integer NOT NULL DEFAULT 0
    CHECK (usage_input >= 0 AND usage_input <= 999999999),
  ADD COLUMN IF NOT EXISTS usage_output integer NOT NULL DEFAULT 0
    CHECK (usage_output >= 0 AND usage_output <= 999999999),
  ADD COLUMN IF NOT EXISTS usage_total integer NOT NULL DEFAULT 0
    CHECK (usage_total >= 0 AND usage_total <= 999999999),
  ADD COLUMN IF NOT EXISTS provider_calls integer NOT NULL DEFAULT 0
    CHECK (provider_calls >= 0 AND provider_calls <= 1000);

CREATE TABLE IF NOT EXISTS public.aigas_provider_attempts (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.aigas_tenants(id) ON DELETE CASCADE,
  run_id uuid NOT NULL,
  agent_key text NOT NULL CHECK (agent_key ~ '^[a-z][a-z0-9-]{1,63}$'),
  provider text NOT NULL CHECK (provider ~ '^[a-z][a-z0-9_-]{1,31}$'),
  model text NOT NULL CHECK (model ~ '^[A-Za-z0-9_.:/-]{1,100}$'),
  status text NOT NULL DEFAULT 'STARTED'
    CHECK (status IN ('STARTED','COMPLETED','FAILED','UNCERTAIN')),
  idempotency_key text NOT NULL CHECK (idempotency_key ~ '^[A-Za-z0-9_.:-]{1,128}$'),
  usage_input integer CHECK (usage_input IS NULL OR (usage_input >= 0 AND usage_input <= 999999999)),
  usage_output integer CHECK (usage_output IS NULL OR (usage_output >= 0 AND usage_output <= 999999999)),
  usage_total integer CHECK (usage_total IS NULL OR (usage_total >= 0 AND usage_total <= 999999999)),
  started_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '1 hour'),
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, run_id, idempotency_key),
  FOREIGN KEY (tenant_id, run_id) REFERENCES public.aigas_agent_runs(tenant_id, id) ON DELETE CASCADE
);

DO $$
DECLARE
  target record;
BEGIN
  FOR target IN SELECT unnest(ARRAY['aigas_provider_attempts']) AS relname LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target.relname);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', target.relname);
    EXECUTE format('DROP POLICY IF EXISTS aigas_agent_tenant ON public.%I', target.relname);
    EXECUTE format('DROP POLICY IF EXISTS aigas_client_deny ON public.%I', target.relname);
    EXECUTE format(
      'CREATE POLICY aigas_agent_tenant ON public.%I FOR ALL TO aigas_runtime '
      || 'USING (public.aigas_tenant_scope(tenant_id) AND (expires_at > now())) '
      || 'WITH CHECK (public.aigas_tenant_scope(tenant_id) AND (expires_at > now()))', target.relname);
    EXECUTE format(
      'CREATE POLICY aigas_client_deny ON public.%I AS RESTRICTIVE FOR ALL TO PUBLIC '
      || 'USING (current_user NOT IN (''authenticated'',''anonymous'',''authenticator'',''aigas_app_login'')) '
      || 'WITH CHECK (current_user NOT IN (''authenticated'',''anonymous'',''authenticator'',''aigas_app_login''))', target.relname);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', target.relname);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE ON public.aigas_provider_attempts TO aigas_runtime;

COMMIT;
