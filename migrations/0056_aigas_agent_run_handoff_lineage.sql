-- T11 — durable run lineage: correlation and tenant-bound handoff on the run row.
--
-- Additive only. Handoff and correlation already exist in the in-process state;
-- persisting them lets a restarted worker read the same lineage instead of
-- reconstructing it from request fields. The columns stay content-free: a
-- handoff is a fixed identifier record, never a prompt or a payload.
BEGIN;

ALTER TABLE public.aigas_agent_runs
  ADD COLUMN IF NOT EXISTS correlation_id uuid,
  ADD COLUMN IF NOT EXISTS agent_version text
    CHECK (agent_version IS NULL OR agent_version ~ '^[A-Za-z0-9_.:-]{1,64}$'),
  ADD COLUMN IF NOT EXISTS handoff jsonb
    CHECK (handoff IS NULL OR jsonb_typeof(handoff) = 'object');

CREATE INDEX IF NOT EXISTS aigas_agent_runs_correlation_idx
  ON public.aigas_agent_runs (tenant_id, correlation_id)
  WHERE correlation_id IS NOT NULL;

COMMIT;
