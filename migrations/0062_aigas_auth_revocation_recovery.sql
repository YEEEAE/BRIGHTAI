BEGIN;

ALTER TABLE public.aigas_auth_revocation_attempts
  ADD COLUMN resolved_at timestamptz,
  ADD COLUMN resolution text,
  ADD CONSTRAINT aigas_auth_revocation_resolution_check CHECK (
    (resolved_at IS NULL AND resolution IS NULL)
    OR (resolved_at IS NOT NULL AND resolution IS NOT NULL
        AND resolution IN ('CONFIRMED','REJECTED','RECONCILED'))
  );

CREATE INDEX aigas_auth_revocation_pending_subject
  ON public.aigas_auth_revocation_attempts(user_id, created_at)
  WHERE resolved_at IS NULL;

REVOKE DELETE ON public.aigas_auth_revocation_attempts FROM aigas_runtime;
GRANT UPDATE (resolved_at, resolution) ON public.aigas_auth_revocation_attempts TO aigas_runtime;

COMMIT;
