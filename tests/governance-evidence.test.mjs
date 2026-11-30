import test from 'node:test';
import assert from 'node:assert/strict';
import { createGovernanceSession } from '../src/demo/governance.mjs';
import { exportEvidence, hasWebCrypto, verifyEvidence } from '../src/demo/governance-evidence.mjs';
import { verify } from '../public/downloads/governance-demo-verifier.mjs';

test('unsigned demo export is independently checked and changes are detected', async () => {
  const session = createGovernanceSession(100);
  session.act({ type: 'record', assetId: 1 }, 101);
  session.act({ type: 'assess', assetId: 1, likelihood: 3, impact: 3 }, 102);
  const bundle = await exportEvidence(session.read(102), 'synthetic-correlation');
  assert.equal(await verifyEvidence(bundle), true);
  assert.equal(verify(bundle), true);
  const tampered = structuredClone(bundle);
  tampered.entries[0].event.result = 'ALTERED';
  assert.equal(await verifyEvidence(tampered), false);
  assert.equal(verify(tampered), false);
  assert.equal(verify({ ...bundle, entries: bundle.entries.slice(0, 1) }), false);
});

test('missing WebCrypto fails closed and never emits a placeholder digest', async () => {
  const session = createGovernanceSession(100);
  session.act({ type: 'record', assetId: 1 }, 101);
  const state = session.read(101);
  const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  try {
    Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
    assert.equal(hasWebCrypto(), false);
    await assert.rejects(() => exportEvidence(state, 'synthetic-correlation'), /WebCrypto unavailable/);
    await assert.rejects(() => verifyEvidence({ format: 'anything' }), /WebCrypto unavailable/);
  } finally {
    if (original) Object.defineProperty(globalThis, 'crypto', original);
  }
  assert.equal(hasWebCrypto(), true);
  const bundle = await exportEvidence(state, 'synthetic-correlation');
  assert.equal(bundle.manifest.assurance, 'UNSIGNED_LOCAL_CONSISTENCY_ONLY');
  assert.match(bundle.manifest.head, /^[0-9a-f]{64}$/);
});
