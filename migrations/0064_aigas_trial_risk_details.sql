BEGIN;

ALTER TABLE public.aigas_trial_assessments
  ADD COLUMN details jsonb CHECK (details IS NULL OR jsonb_typeof(details) = 'object');

COMMIT;
