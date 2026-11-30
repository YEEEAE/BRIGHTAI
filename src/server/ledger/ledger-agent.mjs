import { KernelError } from '../kernel/core.mjs';
import { operate } from './service.mjs';
import { uuid } from './core.mjs';

// Read-only evidence analysis. Authorization and tenant selection remain in the
// Ledger service; this agent never accepts a tenant from an evidence record and
// never creates, extends or replaces a signature. It may only relay the
// signature/anchoring facts the service established, and a contradictory claim
// (signed assurance without a verified chain) is downgraded, not trusted.
export function createLedgerAgent(service = operate) {
  return async function analyze(identity, workspace, eventId) {
    if (!identity?.userId || !uuid(eventId)) throw new KernelError(400, 'INVALID_EVIDENCE_REQUEST', 'طلب الدليل غير صالح.');
    const detail = await service(identity, workspace, 'detail', {}, new URLSearchParams(), eventId);
    const event = detail?.event;
    if (!event || event.event_id !== eventId) throw new KernelError(503, 'EVIDENCE_UNAVAILABLE', 'تعذر استرجاع الدليل.');
    // Both signals must agree. An assurance label alone is never sufficient.
    const signed = detail.assurance === 'SIGNED_EVENTS' && detail.chain?.signed_events === true;
    const inconsistent = detail.assurance === 'SIGNED_EVENTS' && detail.chain?.signed_events !== true;
    const state = detail.state === 'VERIFIED' && !signed ? 'UNVERIFIED' : detail.state;
    const reasons = [...(detail.reasons ?? [])];
    if (detail.state === 'VERIFIED' && !signed) reasons.push('SIGNATURE_NOT_VERIFIED');
    if (inconsistent) reasons.push('SIGNATURE_CLAIM_INCONSISTENT');
    return {
      event_id: event.event_id,
      source: event.source,
      event_type: event.event_type,
      policy_version: event.policy_version,
      created_at: event.created_at,
      metadata: event.metadata_json,
      integrity: detail.integrity,
      chain: detail.chain,
      state: inconsistent ? 'UNVERIFIED' : state,
      prefix_state: detail.state,
      mismatch: detail.mismatch,
      reasons: [...new Set(reasons)],
      assurance: inconsistent ? 'UNVERIFIED_SIGNATURE' : detail.assurance,
      anchoring: detail.anchoring ?? 'UNANCHORED',
      anchors_verified: detail.anchors_verified ?? 0,
      anchor_key_id: detail.anchor_key_id ?? null,
      signature_authority: false,
      interpretation: inconsistent
        ? 'تعارض بين إقرار التوقيع وسلسلة الأدلة؛ لا يُعرض الدليل كموقع.'
        : signed && detail.anchoring === 'ANCHORED'
        ? 'تطابقت توقيعات الأحداث وثبتت نقاط التثبيت المحلية؛ لا يثبت ذلك اكتمال الذيل أو وجود مرساة خارجية مستقلة.'
        : signed
        ? 'تطابقت توقيعات الأحداث ضمن البادئة المفحوصة؛ لا تثبت اكتمال الذيل أو تثبيتًا خارجيًا.'
        : detail.state === 'VERIFIED' ? 'تطابق البصمة لا يثبت التوقيع أو اكتمال السجل.'
        : 'لم تثبت سلامة الدليل ضمن النطاق المفحوص.',
    };
  };
}

export const analyzeLedgerEvidence = createLedgerAgent();
