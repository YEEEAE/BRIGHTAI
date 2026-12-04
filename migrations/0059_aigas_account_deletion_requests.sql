BEGIN;

-- Unresolved provider calls fence the subject until their individual outcome
-- is settled. No timeout can establish whether a remote mutation took effect.
CREATE TABLE public.aigas_auth_revocation_attempts (
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  attempt_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, attempt_id)
);
ALTER TABLE public.aigas_auth_revocation_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aigas_auth_revocation_attempts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.aigas_auth_revocation_attempts FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON public.aigas_auth_revocation_attempts FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anonymous') THEN
    REVOKE ALL ON public.aigas_auth_revocation_attempts FROM anonymous;
  END IF;
END $$;
GRANT SELECT, INSERT, DELETE ON public.aigas_auth_revocation_attempts TO aigas_runtime;
CREATE POLICY aigas_auth_revocation_attempt_actor ON public.aigas_auth_revocation_attempts
  FOR ALL TO aigas_runtime
  USING (user_id = nullif(current_setting('aigas.user_id', true), '')::uuid)
  WITH CHECK (user_id = nullif(current_setting('aigas.user_id', true), '')::uuid);

CREATE TABLE public.aigas_account_deletion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','CANCELLED','PROCESSING','COMPLETED','REJECTED')),
  reason text CHECK (char_length(reason) <= 500),
  requested_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  decided_by uuid REFERENCES neon_auth."user"(id),
  decided_at timestamptz,
  decision_note text CHECK (char_length(decision_note) <= 500),
  CHECK ((status = 'CANCELLED') = (cancelled_at IS NOT NULL))
);
CREATE UNIQUE INDEX aigas_account_deletion_active_user ON public.aigas_account_deletion_requests (user_id)
  WHERE status IN ('PENDING','PROCESSING');
ALTER TABLE public.aigas_account_deletion_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aigas_account_deletion_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.aigas_account_deletion_requests FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON public.aigas_account_deletion_requests FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anonymous') THEN
    REVOKE ALL ON public.aigas_account_deletion_requests FROM anonymous;
  END IF;
END $$;
GRANT SELECT ON public.aigas_account_deletion_requests TO aigas_runtime;
GRANT INSERT (user_id, reason) ON public.aigas_account_deletion_requests TO aigas_runtime;
GRANT UPDATE (status, cancelled_at) ON public.aigas_account_deletion_requests TO aigas_runtime;
CREATE POLICY aigas_account_deletion_read ON public.aigas_account_deletion_requests
  FOR SELECT TO aigas_runtime
  USING (user_id = nullif(current_setting('aigas.user_id', true), '')::uuid);
CREATE POLICY aigas_account_deletion_insert ON public.aigas_account_deletion_requests
  FOR INSERT TO aigas_runtime
  WITH CHECK (user_id = nullif(current_setting('aigas.user_id', true), '')::uuid AND status = 'PENDING');
CREATE POLICY aigas_account_deletion_cancel ON public.aigas_account_deletion_requests
  FOR UPDATE TO aigas_runtime
  USING (user_id = nullif(current_setting('aigas.user_id', true), '')::uuid AND status = 'PENDING')
  WITH CHECK (user_id = nullif(current_setting('aigas.user_id', true), '')::uuid AND status = 'CANCELLED');

COMMIT;
