BEGIN;
ALTER TABLE public.aigas_command_idempotency
  DROP CONSTRAINT aigas_command_idempotency_operation_check;
ALTER TABLE public.aigas_command_idempotency
  ADD CONSTRAINT aigas_command_idempotency_operation_check CHECK (operation IN (
    'human-gate.request.create', 'risk-engine.asset.create',
    'trial.asset.create', 'trial.approval.create', 'trial.assessment.create',
    'trial.information-request.create', 'trial.workflow.create'
  ));
COMMIT;
