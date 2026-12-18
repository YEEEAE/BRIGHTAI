// R12.8.2-C (B-09) — Synthetic provenance for record-derived AI advisories.
//
// A record is NOT synthetic merely because identifiers were removed, its free
// text was redacted, it contains only metadata, or it lives in a trial
// workspace. External AI dispatch is allowed only when the source record was
// generated from an authorised server-owned synthetic scenario definition.
//
// The trial workspace seed writer is the only producer of the reserved seed
// scenario ids below. User-controlled payload fields cannot set them: the
// user-facing firewall scenario vocabulary is a separate, smaller list and the
// other trial writers never accept a scenario id from the request.
import { KernelError } from '../kernel/core.mjs';

export const SEED_SCENARIO_IDS = Object.freeze([
  'synthetic-clinical-review-v1',
  'high-risk-review-v1',
  'firewall-escalation-v1',
]);

export function isSeedScenarioId(value) {
  return typeof value === 'string' && SEED_SCENARIO_IDS.includes(value);
}

// Server-established provenance marker stored in the immutable tenant ledger.
// Legacy seeded events written before this marker existed carry the reserved
// scenario id only; both forms are accepted because the id namespace is
// server-only.
export function hasSeededSyntheticProvenance(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  // An explicit provenance field must be the server-only seed marker tied to a
  // reserved seed scenario id.
  if (payload.provenance !== undefined) {
    return payload.provenance === 'SEED_SCENARIO' && payload.synthetic === true &&
      isSeedScenarioId(payload.scenario);
  }
  // Legacy seeded events written before the marker existed carry only the
  // reserved server-owned scenario id.
  if (!isSeedScenarioId(payload.scenario)) return false;
  return payload.synthetic !== false;
}

export function syntheticProvenanceError(message) {
  return new KernelError(
    403,
    'PROCESSING_ENVELOPE_NOT_APPROVED',
    message ?? 'مصدر هذا السجل غير مثبت كبيانات اصطناعية مصرح بها؛ لم يُرسل أي محتوى إلى مزوّد خارجي.',
    'temporarily unavailable',
  );
}
