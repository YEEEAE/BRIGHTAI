// Test-only synthetic approval for provider transport unit tests.
//
// The real provider gate (src/server/governance/provider-gate.mjs) stays closed
// until an owner decision and specialist sign-off exist. Transport tests inject
// this decision so they can verify request framing and failure handling with
// synthetic data. Production code must never import this helper.

export function allowSyntheticProcessing() {
  return Object.freeze({
    dataClass: 'PROVIDER_PROMPT_PAYLOAD',
    operation: 'PROCESS',
    allowed: true,
    reasons: Object.freeze([]),
  });
}
