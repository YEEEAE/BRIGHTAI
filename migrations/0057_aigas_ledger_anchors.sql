-- Detached operator checkpoints over an existing tenant head. Additive only:
-- no event is re-signed, rewritten or deleted. An anchor is a separate key's
-- claim about a sequence/head, not an external timestamp or public ledger entry.
BEGIN;
CREATE TABLE public.aigas_ld_anchors (
  tenant_id uuid NOT NULL,
  sequence_no bigint NOT NULL CHECK (sequence_no > 0),
  head_hash text NOT NULL CHECK (head_hash ~ '^[0-9a-f]{64}$'),
  anchored_at timestamptz(3) NOT NULL,
  key_id text NOT NULL CHECK (key_id ~ '^[A-Za-z0-9_.:-]{1,120}$'),
  signature text NOT NULL CHECK (signature ~ '^[A-Za-z0-9+/]{86}==$'),
  PRIMARY KEY (tenant_id, sequence_no),
  FOREIGN KEY (tenant_id, sequence_no) REFERENCES public.aigas_ld_events(tenant_id, sequence_no)
);
ALTER TABLE public.aigas_ld_anchors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aigas_ld_anchors FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.aigas_ld_anchors FROM PUBLIC;
GRANT SELECT, INSERT ON public.aigas_ld_anchors TO aigas_runtime;
CREATE POLICY aigas_runtime_tenant ON public.aigas_ld_anchors FOR ALL TO aigas_runtime
  USING (public.aigas_tenant_scope(tenant_id)) WITH CHECK (public.aigas_tenant_scope(tenant_id));
CREATE TRIGGER aigas_ld_anchors_append_only BEFORE UPDATE OR DELETE ON public.aigas_ld_anchors
  FOR EACH ROW EXECUTE FUNCTION public.aigas_ld_events_reject_mutation();
CREATE TRIGGER aigas_ld_anchors_no_truncate BEFORE TRUNCATE ON public.aigas_ld_anchors
  FOR EACH STATEMENT EXECUTE FUNCTION public.aigas_ld_events_reject_mutation();
COMMIT;
