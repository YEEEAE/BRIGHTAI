// Provider processing gate.
//
// Every outbound AI provider call must pass this check before any request body
// is built. The envelope registry is fail-closed (PROVIDER_PROMPT_PAYLOAD is
// NOT_APPROVED until an owner decision and a specialist sign-off exist), so the
// default behaviour is to reject the call before it can reach the network.
//
// The guard is injectable only so transport unit tests can exercise payload
// framing with synthetic data. Production callers never supply one, which keeps
// the real envelope decision authoritative.

import { KernelError } from '../kernel/core.mjs';
import { assertProcessingAllowed } from './data-envelope.mjs';

export const PROVIDER_PAYLOAD_CLASS = 'PROVIDER_PROMPT_PAYLOAD';
export const PROVIDER_PAYLOAD_OPERATION = 'PROCESS';

const refused = () => new KernelError(
  403,
  'PROCESSING_ENVELOPE_NOT_APPROVED',
  'لا توجد موافقة معالجة سارية لحمولة المزوّد؛ لم يُبنَ الطلب ولم يُرسل.',
  'temporarily unavailable',
);

// `guard` must be callable. A missing guard is treated exactly like a denied
// policy: fail closed rather than skipping the check.
export function requireProviderProcessing({
  dataClass = PROVIDER_PAYLOAD_CLASS,
  operation = PROVIDER_PAYLOAD_OPERATION,
  guard = assertProcessingAllowed,
} = {}) {
  if (typeof guard !== 'function') throw refused();
  return guard({ dataClass, operation });
}
