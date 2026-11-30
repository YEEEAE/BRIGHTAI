-- P20 — AIGAS agent memory ACL, versioning, retention and verifiable deletion.
--
-- Additive only. 0047 created aigas_tenant_memory with tenant RLS and an opaque
-- value reference. This migration adds the durable ACL dimensions (user, agent,
-- run, session), the sanitized bounded value, provenance, role binding, consent,
-- embedding provenance and a deletion-receipt ledger. It never stores raw
-- prompts, secrets or hidden reasoning: the application sanitizes before insert
-- and the CHECKs below reject malformed digests and oversized values.
BEGIN;

-- 1. Extend the existing memory table. Defaults keep 0047 rows valid.
ALTER TABLE public.aigas_tenant_memory
  ADD COLUMN IF NOT EXISTS session_id uuid,
  ADD COLUMN IF NOT EXISTS run_id uuid,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'USER_INPUT',
  ADD COLUMN IF NOT EXISTS value_text text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS content_digest text,
  ADD COLUMN IF NOT EXISTS actor_role text,
  ADD COLUMN IF NOT EXISTS acl_roles text[] NOT NULL DEFAULT ARRAY['OWNER','ADMIN','MEMBER']::text[],
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES neon_auth."user"(id),
  ADD COLUMN IF NOT EXISTS embedding_ref text,
  ADD COLUMN IF NOT EXISTS embedding_provider text,
  ADD COLUMN IF NOT EXISTS superseded_by uuid,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS trust text NOT NULL DEFAULT 'TRUSTED',
  ADD COLUMN IF NOT EXISTS consent_at timestamptz;

-- 2. Constraints. Named so a re-run on an already upgraded branch is a no-op.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aigas_memory_source_chk') THEN
    ALTER TABLE public.aigas_tenant_memory ADD CONSTRAINT aigas_memory_source_chk
      CHECK (source IN ('USER_INPUT','TOOL_RESULT','AGENT_SUMMARY','SYSTEM_CONFIG'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aigas_memory_value_chk') THEN
    ALTER TABLE public.aigas_tenant_memory ADD CONSTRAINT aigas_memory_value_chk
      CHECK (char_length(value_text) <= 2000);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aigas_memory_digest_chk') THEN
    ALTER TABLE public.aigas_tenant_memory ADD CONSTRAINT aigas_memory_digest_chk
      CHECK (content_digest IS NULL OR content_digest ~ '^[a-f0-9]{64}$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aigas_memory_actor_role_chk') THEN
    ALTER TABLE public.aigas_tenant_memory ADD CONSTRAINT aigas_memory_actor_role_chk
      CHECK (actor_role IS NULL OR actor_role IN ('OWNER','ADMIN','MEMBER'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aigas_memory_acl_roles_chk') THEN
    ALTER TABLE public.aigas_tenant_memory ADD CONSTRAINT aigas_memory_acl_roles_chk
      CHECK (acl_roles <@ ARRAY['OWNER','ADMIN','MEMBER']::text[] AND cardinality(acl_roles) > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aigas_memory_trust_chk') THEN
    ALTER TABLE public.aigas_tenant_memory ADD CONSTRAINT aigas_memory_trust_chk
      CHECK (trust IN ('TRUSTED','UNTRUSTED_TOOL'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aigas_memory_run_fk') THEN
    ALTER TABLE public.aigas_tenant_memory ADD CONSTRAINT aigas_memory_run_fk
      FOREIGN KEY (tenant_id, run_id) REFERENCES public.aigas_agent_runs(tenant_id, id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'aigas_memory_scope_shape_chk') THEN
    ALTER TABLE public.aigas_tenant_memory ADD CONSTRAINT aigas_memory_scope_shape_chk
      CHECK (
        (scope = 'TENANT' AND user_id IS NULL)
        OR (scope = 'USER' AND user_id IS NOT NULL)
        OR (scope = 'RUN' AND user_id IS NOT NULL AND run_id IS NOT NULL)
        OR (scope = 'SESSION' AND user_id IS NOT NULL AND session_id IS NOT NULL)
      ) NOT VALID;
  END IF;
END $$;

-- Version uniqueness must treat TENANT rows (user_id NULL) as one logical key.
CREATE UNIQUE INDEX IF NOT EXISTS aigas_tenant_memory_version_uidx
  ON public.aigas_tenant_memory
     (tenant_id, COALESCE(user_id, '00000000-0000-0000-0000-000000000000'::uuid), agent_key, scope, memory_key, version);
CREATE INDEX IF NOT EXISTS aigas_tenant_memory_active_idx
  ON public.aigas_tenant_memory (tenant_id, agent_key, scope, memory_key, expires_at DESC)
  WHERE superseded_by IS NULL AND deleted_at IS NULL AND revoked_at IS NULL;

-- 3. Immutable deletion receipts. A tenant-visible proof that a logical memory
--    key was removed, without retaining the removed content.
CREATE TABLE IF NOT EXISTS public.aigas_memory_deletions (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.aigas_tenants(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES neon_auth."user"(id),
  agent_key text NOT NULL CHECK (agent_key ~ '^[a-z][a-z0-9-]{1,63}$'),
  scope text NOT NULL CHECK (scope IN ('TENANT','USER','RUN','SESSION')),
  memory_key text NOT NULL CHECK (memory_key ~ '^[A-Za-z0-9_.:-]{1,128}$'),
  versions_removed integer NOT NULL CHECK (versions_removed >= 0),
  content_digest text NOT NULL CHECK (content_digest ~ '^[a-f0-9]{64}$'),
  receipt text NOT NULL CHECK (receipt ~ '^[a-f0-9]{64}$'),
  reason text CHECK (reason IS NULL OR char_length(btrim(reason)) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, receipt)
);

ALTER TABLE public.aigas_memory_deletions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aigas_memory_deletions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS aigas_memory_deletion_read ON public.aigas_memory_deletions;
DROP POLICY IF EXISTS aigas_memory_deletion_insert ON public.aigas_memory_deletions;
DROP POLICY IF EXISTS aigas_client_deny ON public.aigas_memory_deletions;
CREATE POLICY aigas_memory_deletion_read ON public.aigas_memory_deletions
  FOR SELECT TO aigas_runtime USING (public.aigas_tenant_scope(tenant_id));
CREATE POLICY aigas_memory_deletion_insert ON public.aigas_memory_deletions
  FOR INSERT TO aigas_runtime WITH CHECK (public.aigas_tenant_scope(tenant_id) AND actor_id = public.aigas_actor());
CREATE POLICY aigas_client_deny ON public.aigas_memory_deletions AS RESTRICTIVE FOR ALL TO PUBLIC
  USING (current_user NOT IN ('authenticated','anonymous','authenticator','aigas_app_login'))
  WITH CHECK (current_user NOT IN ('authenticated','anonymous','authenticator','aigas_app_login'));
REVOKE ALL ON TABLE public.aigas_memory_deletions FROM PUBLIC;
GRANT SELECT, INSERT ON public.aigas_memory_deletions TO aigas_runtime;

-- 4. Replace 0047's broad tenant policy on memory with an ACL-aware policy.
--    A tenant memory row is shared only with a role listed in acl_roles; a
--    user/run/session row is bound to its owner AND the role that wrote it, so
--    a role change (OWNER -> MEMBER, or any later reduction) cannot retrieve it.
DROP POLICY IF EXISTS aigas_agent_tenant ON public.aigas_tenant_memory;
DROP POLICY IF EXISTS aigas_memory_acl ON public.aigas_tenant_memory;
CREATE POLICY aigas_memory_acl ON public.aigas_tenant_memory
  FOR ALL TO aigas_runtime
  USING (
    public.aigas_tenant_scope(tenant_id)
    AND expires_at > now()
    AND deleted_at IS NULL
    AND (
      (scope = 'TENANT' AND public.aigas_actor_role(tenant_id) = ANY(acl_roles))
      OR (scope IN ('USER','RUN','SESSION') AND user_id = public.aigas_actor()
          AND actor_role = public.aigas_actor_role(tenant_id))
    )
  )
  WITH CHECK (
    public.aigas_tenant_scope(tenant_id)
    AND expires_at > now()
    AND deleted_at IS NULL
    AND consent = true
    AND created_by = public.aigas_actor()
    AND actor_role = public.aigas_actor_role(tenant_id)
    AND (
      (scope = 'TENANT' AND public.aigas_actor_role(tenant_id) = ANY(acl_roles))
      OR (scope IN ('USER','RUN','SESSION') AND user_id = public.aigas_actor())
    )
  );

COMMENT ON TABLE public.aigas_tenant_memory IS
  'Sanitized, versioned agent memory. value_text is redacted before insert; raw prompts, secrets and hidden reasoning are never stored.';
COMMENT ON COLUMN public.aigas_tenant_memory.actor_role IS
  'Membership role at write time. A later role change is not retrievable for user/run/session rows.';
COMMENT ON TABLE public.aigas_memory_deletions IS
  'Immutable deletion receipts. No removed content is retained.';

-- 5. Controlled retention purge. RLS correctly hides one user's rows from
--    another user's session, including the owner's process, so expiry cannot use
--    an ordinary DELETE. This SECURITY DEFINER function only removes rows whose
--    TTL already elapsed, only inside the caller's tenant, and only for a
--    manager. It returns a count, never row content.
CREATE OR REPLACE FUNCTION public.aigas_memory_expire(p_tenant uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  removed integer := 0;
BEGIN
  IF p_tenant IS NULL OR NOT public.aigas_tenant_scope(p_tenant) THEN
    RAISE EXCEPTION 'Memory expiry requires a verified tenant' USING ERRCODE = '42501';
  END IF;
  IF public.aigas_actor_role(p_tenant) NOT IN ('OWNER','ADMIN') THEN
    RAISE EXCEPTION 'Memory expiry requires a manager role' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.aigas_tenant_memory
    WHERE tenant_id = p_tenant AND expires_at <= now();
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END $$;

REVOKE ALL ON FUNCTION public.aigas_memory_expire(uuid) FROM PUBLIC;
DO $$
BEGIN
  IF to_regrole('authenticated') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.aigas_memory_expire(uuid) FROM authenticated';
  END IF;
  IF to_regrole('anonymous') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.aigas_memory_expire(uuid) FROM anonymous';
  END IF;
  IF to_regrole('aigas_app_login') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.aigas_memory_expire(uuid) FROM aigas_app_login';
  END IF;
  EXECUTE 'GRANT EXECUTE ON FUNCTION public.aigas_memory_expire(uuid) TO aigas_runtime';
END $$;

COMMIT;
