// R12.8.2-E.1 — Operation contracts derived from the capability catalog.
// The unified gateway reads these schemas so every capability output is
// validated server-side before it becomes an intelligence contract field.

import { CAPABILITY_OPERATIONS } from './capability-catalog.mjs';

export const capabilityOperations = Object.freeze(Object.fromEntries(
  CAPABILITY_OPERATIONS.map(op => [
    `${op.product}/${op.operation}`,
    Object.freeze({
      promptVersion: op.version,
      schema: op.output,
      processingPolicy: 'PROCESSING_ENVELOPE',
      capabilityId: op.capabilityId,
    }),
  ]),
));

export const capabilityOperationKeys = Object.freeze(Object.keys(capabilityOperations));
