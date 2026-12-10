BEGIN;

-- The review surface needs the request summary that existed only in the
-- synthetic seed. The column is additive; rows created before this migration
-- remain readable and the UI falls back to the linked assessment or title.
ALTER TABLE public.aigas_trial_approvals
  ADD COLUMN description text
  CHECK (description IS NULL OR char_length(btrim(description)) BETWEEN 2 AND 500);

COMMIT;
