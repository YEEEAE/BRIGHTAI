BEGIN;

CREATE TABLE public.aigas_auth_revocations (
  user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  revoked_through bigint NOT NULL CHECK (revoked_through >= 0),
  pending_through bigint CHECK (pending_through >= revoked_through),
  pending_attempt uuid,
  CHECK ((pending_through IS NULL) = (pending_attempt IS NULL))
);

ALTER TABLE public.aigas_auth_revocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aigas_auth_revocations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.aigas_auth_revocations FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.aigas_auth_revocations FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anonymous') THEN
    REVOKE ALL ON public.aigas_auth_revocations FROM anonymous;
  END IF;
END;
$$;
GRANT SELECT, INSERT, UPDATE ON public.aigas_auth_revocations TO aigas_runtime;
CREATE POLICY aigas_auth_revocation_actor ON public.aigas_auth_revocations
  FOR ALL TO aigas_runtime
  USING (user_id = nullif(current_setting('aigas.user_id', true), '')::uuid)
  WITH CHECK (user_id = nullif(current_setting('aigas.user_id', true), '')::uuid);

COMMIT;
