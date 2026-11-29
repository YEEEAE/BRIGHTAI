BEGIN;
-- Extend only operation allowlists. Existing bindings keep their meaning.
DO $$ DECLARE c record; BEGIN
 FOR c IN SELECT conrelid::regclass AS tbl,conname,pg_get_constraintdef(oid) AS def
 FROM pg_constraint WHERE contype='c' AND conrelid IN
 ('public.aigas_hg_requests'::regclass,'public.aigas_hg_grants'::regclass)
 AND pg_get_constraintdef(oid) LIKE '%FIREWALL_ESCALATION_REVIEW%' AND pg_get_constraintdef(oid) LIKE '%INTERNAL_DEMO_NOTE%' LOOP
 EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',c.tbl,c.conname);
 EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s',c.tbl,c.conname,
 replace(c.def,'''FIREWALL_ESCALATION_REVIEW''::text','''FIREWALL_ESCALATION_REVIEW''::text, ''SECURE_CHAT_RESUME''::text'));
 END LOOP;
END $$;
COMMIT;
