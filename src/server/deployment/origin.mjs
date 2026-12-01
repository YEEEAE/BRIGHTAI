// Node-side loader for the canonical origin contract.
//
// render.yaml is the single source of truth for which service is the Node
// origin; this module only reads it and compares it with the platform-provided
// service name. Nothing here is configuration or a secret: a service name, a
// hostname and a reason code.

import { readFileSync } from 'node:fs';
import { canonicalNodeService, canonicalOrigin, evaluateOriginService } from '../../shared/origin-contract.mjs';

const BLUEPRINT = new URL('../../../render.yaml', import.meta.url);

export function readBlueprint() {
  try {
    return readFileSync(BLUEPRINT, 'utf8');
  } catch {
    return null;
  }
}

// Canonical origin as declared by the committed blueprint. Throws
// RENDER_BLUEPRINT_INVALID when zero or several Node services are declared,
// because the domain could not be bound to one unambiguous origin.
export function declaredOrigin(blueprintText = readBlueprint()) {
  return canonicalOrigin(canonicalNodeService(blueprintText));
}

export function canonicalOriginStatus(environment = process.env, blueprintText = readBlueprint()) {
  return evaluateOriginService({
    blueprintText,
    observedService: environment.RENDER_SERVICE_NAME,
    required: environment.AIGAS_REQUIRE_CANONICAL_ORIGIN === 'true',
  });
}

// Entry-point guard: a Node process answering traffic from a service the
// blueprint does not name is a second Node origin, so it must not serve. The
// check is inert off-platform (no RENDER_SERVICE_NAME) and opt-in on-platform
// (AIGAS_REQUIRE_CANONICAL_ORIGIN), so local runs and scans stay unaffected.
export function enforceCanonicalOrigin(environment = process.env, blueprintText = readBlueprint()) {
  const status = canonicalOriginStatus(environment, blueprintText);
  if (status.mismatch) {
    console.error(`ORIGIN_SERVICE_MISMATCH:${status.observed}!=${status.canonical}`);
    process.exit(1);
  }
  return status;
}
