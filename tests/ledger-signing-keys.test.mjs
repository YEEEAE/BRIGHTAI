import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { hashEvent, profile, verifyEvent } from '../src/server/ledger/core.mjs';
import { parseKeyring, signEvent, signingKey, verifyEventSignatureDetailed } from '../src/server/ledger/signing.mjs';
import { ANCHOR_FORMAT, anchorPayload, signAnchor, verifyAnchorBindings, verifyAnchorDetailed } from '../src/server/ledger/anchor.mjs';
import { signExport } from '../src/server/ledger/signing.mjs';
import { verifySignedExport } from '../public/downloads/aigas-ledger-signed-verifier.mjs';
import { verifyBundle, canonicalInputs, FORMAT, VERIFIER_VERSION } from '../public/downloads/aigas-ledger-verifier.mjs';
import { createLedgerAgent } from '../src/server/ledger/ledger-agent.mjs';

const pair = () => generateKeyPairSync('ed25519');
const publicPem = pair => pair.publicKey.export({ type:'spki', format:'pem' });
const privatePem = pair => pair.privateKey.export({ type:'pkcs8', format:'pem' });

function chain(count = 3) {
  const tenant = randomUUID(), actor = randomUUID();
  let previous = null;
  const events = Array.from({ length: count }, (_, index) => {
    const event = { event_id:randomUUID(), tenant_id:tenant, source:'ledger.synthetic-lab', event_type:'synthetic.test.created', policy_version:'foundation-v1', metadata_json:{ synthetic:true, scenario:'integrity-check', outcome:'RECORDED', decision_ref:randomUUID() }, created_at:`2026-01-0${index+1}T00:00:00.000Z`, created_by:actor, hash_profile:profile, sequence_no:String(index+1), previous_hash:previous, idempotency_key:`event:${index+1}` };
    event.integrity_hash = hashEvent(event); previous = event.integrity_hash; return event;
  });
  return { tenant, events };
}
function bundleFor(events, anchors = []) {
  return { format:FORMAT, manifest:{ profile, chain_version:profile, tenant_id:events[0].tenant_id, coverage:'GENESIS_THROUGH_TARGET', target_event_id:events.at(-1).event_id, event_count:events.length, first_sequence:'1', last_sequence:String(events.length), head_hash:events.at(-1).integrity_hash, policy_versions:['foundation-v1'], verifier:{ version:VERIFIER_VERSION }, anchor: anchors.length ? { scope:'OPERATOR_LOCAL', count:anchors.length, latest_sequence:String(anchors.at(-1).sequence_no), latest_head_hash:anchors.at(-1).head_hash, key_id:anchors.at(-1).key_id } : null }, entries:events.map(event => ({ event, canonical_hash_inputs:canonicalInputs(event) })), anchors };
}
function signedBundle(events, eventKey, anchor = null) {
  const bundle = bundleFor(events, anchor ? [anchor] : []);
  for (const entry of bundle.entries) entry.signature = signEvent(entry.event, eventKey);
  return signExport(bundle, eventKey);
}

test('keyring rejects ambiguous or malformed custody entries', () => {
  const key = pair();
  const good = { key_id:'event-a', role:'EVENT', status:'ACTIVE', private_key:privatePem(key) };
  assert.equal(parseKeyring({ keys:[good] }).keys.length, 1);
  for (const keys of [
    [good, { ...good }],
    [{ ...good, key_id:'bad id!' }],
    [{ ...good, status:'UNKNOWN' }],
    [{ ...good, role:'ROOT' }],
    [{ ...good, private_key:undefined, public_key:undefined }],
    [{ ...good, not_before:'2026-02-01T00:00:00Z', not_after:'2026-01-01T00:00:00Z' }],
  ]) assert.throws(() => parseKeyring({ keys }), { code:'LEDGER_SIGNING_UNAVAILABLE' });
  const rsa = generateKeyPairSync('rsa', { modulusLength:2048 });
  assert.throws(() => parseKeyring({ keys:[{ ...good, private_key:rsa.privateKey.export({ type:'pkcs8', format:'pem' }) }] }), { code:'LEDGER_SIGNING_UNAVAILABLE' });
});

test('rotation keeps historical receipts verifiable and signing moves to the new ACTIVE key', () => {
  const { events } = chain(1), first = pair(), next = pair();
  const receipt = signEvent(events[0], { id:'event-a', key:first.privateKey });
  const rotated = parseKeyring({ keys:[
    { key_id:'event-a', role:'EVENT', status:'RETIRED', private_key:privatePem(first) },
    { key_id:'event-b', role:'EVENT', status:'ACTIVE', private_key:privatePem(next) },
  ] });
  assert.deepEqual(verifyEventSignatureDetailed(events[0], receipt, rotated), { ok:true, key_id:'event-a' });
  assert.equal(signingKey({ AIGAS_LEDGER_KEYRING: JSON.stringify({ keys:[
    { key_id:'event-a', role:'EVENT', status:'RETIRED', private_key:privatePem(first) },
    { key_id:'event-b', role:'EVENT', status:'ACTIVE', private_key:privatePem(next) },
  ] }) }).id, 'event-b');
  const revoked = parseKeyring({ keys:[{ key_id:'event-a', role:'EVENT', status:'REVOKED', public_key:publicPem(first) }] });
  assert.deepEqual(verifyEventSignatureDetailed(events[0], receipt, revoked), { ok:false, reason:'KEY_REVOKED' });
  const unknown = parseKeyring({ keys:[{ key_id:'event-b', role:'EVENT', status:'ACTIVE', public_key:publicPem(next) }] });
  assert.deepEqual(verifyEventSignatureDetailed(events[0], receipt, unknown), { ok:false, reason:'KEY_UNKNOWN' });
});

test('key validity windows and tampering fail closed instead of accepting an unsigned event', () => {
  const { events } = chain(1), key = pair(), entry = { key_id:'windowed', role:'EVENT', status:'ACTIVE', private_key:privatePem(key) };
  const receipt = signEvent(events[0], { id:'windowed', key:key.privateKey });
  const inside = parseKeyring({ keys:[{ ...entry, not_before:'2025-12-31T00:00:00Z', not_after:'2026-01-02T00:00:00Z' }] });
  assert.equal(verifyEventSignatureDetailed(events[0], receipt, inside).ok, true);
  for (const window of [{ not_before:'2026-01-02T00:00:00Z' }, { not_after:'2025-12-31T00:00:00Z' }]) {
    const outside = parseKeyring({ keys:[{ ...entry, ...window }] });
    assert.equal(verifyEventSignatureDetailed(events[0], receipt, outside).reason, 'KEY_OUTSIDE_VALIDITY');
  }
  // The event signature authenticates the stored integrity hash, while content
  // tampering is caught by re-hashing. Both must fail closed for an unsigned claim.
  assert.equal(verifyEvent({ ...events[0], metadata_json:{ ...events[0].metadata_json, outcome:'REVIEWED' } }), 'MISMATCH');
  const tampered = { ...events[0], integrity_hash:'b'.repeat(64) };
  assert.deepEqual(verifyEventSignatureDetailed(tampered, receipt, inside), { ok:false, reason:'SIGNATURE_INVALID' });
  assert.deepEqual(verifyEventSignatureDetailed(events[0], { ...receipt, signature:'A'.repeat(86) + '==' }, inside), { ok:false, reason:'SIGNATURE_INVALID' });
  assert.equal(verifyEventSignatureDetailed(events[0], null, inside).reason, 'SIGNATURE_MALFORMED');
});

test('export verification honours rotation and revoked keys', () => {
  const { events } = chain(2), key = pair(), signed = signedBundle(events, { id:'export-a', key:key.privateKey });
  const active = { keys:[{ key_id:'export-a', role:'EVENT', status:'ACTIVE', public_key:publicPem(key) }] };
  assert.equal(verifySignedExport(signed, active, 'export-a').result, 'MATCH');
  const retired = { keys:[{ key_id:'export-a', role:'EVENT', status:'RETIRED', public_key:publicPem(key) }] };
  assert.equal(verifySignedExport(signed, retired, 'export-a').result, 'MATCH');
  const revoked = { keys:[{ key_id:'export-a', role:'EVENT', status:'REVOKED', public_key:publicPem(key) }] };
  assert.equal(verifySignedExport(signed, revoked, 'export-a').result, 'MISMATCH');
  assert.equal(verifySignedExport(signed, publicPem(key), 'other-key').result, 'INDETERMINATE');
  const rotatedReceipts = structuredClone(signed);
  rotatedReceipts.bundle.entries[0].signature = signEvent(rotatedReceipts.bundle.entries[0].event, { id:'export-b', key:pair().privateKey });
  assert.notEqual(verifySignedExport(signExport(rotatedReceipts.bundle, { id:'export-a', key:key.privateKey }), active, 'export-a').result, 'MATCH');
});

test('operator anchors are signed by a separate key, bound to a head, and revocable', () => {
  const { events } = chain(3), eventKey = pair(), anchorPair = pair();
  const eventTrust = { keys:[{ key_id:'event-a', role:'EVENT', status:'ACTIVE', public_key:publicPem(eventKey) }] };
  const anchor = signAnchor({ tenant_id:events[0].tenant_id, sequence_no:'2', head_hash:events[1].integrity_hash, anchored_at:'2026-01-10T00:00:00.000Z' }, { id:'anchor-a', key:anchorPair.privateKey });
  const anchorTrust = { keys:[{ key_id:'anchor-a', role:'ANCHOR', status:'ACTIVE', public_key:publicPem(anchorPair) }] };
  const signed = signedBundle(events, { id:'event-a', key:eventKey.privateKey }, anchor);
  const verified = verifySignedExport(signed, eventTrust, 'event-a', anchorTrust);
  assert.equal(verified.result, 'MATCH');
  assert.deepEqual(verified.anchors, { count:1, verified:1, scope:'OPERATOR_LOCAL' });
  assert.equal(verifySignedExport(signed, eventTrust, 'event-a').reason, 'ANCHOR_TRUST_MISSING');
  const revoked = { keys:[{ key_id:'anchor-a', role:'ANCHOR', status:'REVOKED', public_key:publicPem(anchorPair) }] };
  assert.equal(verifySignedExport(signed, eventTrust, 'event-a', revoked).reason, 'ANCHOR_KEY_REVOKED');
  const moved = structuredClone(anchor); moved.head_hash = events[0].integrity_hash;
  const movedBundle = bundleFor(events, [moved]);
  for (const entry of movedBundle.entries) entry.signature = signEvent(entry.event, { id:'event-a', key:eventKey.privateKey });
  assert.equal(verifySignedExport(signExport(movedBundle, { id:'event-a', key:eventKey.privateKey }), eventTrust, 'event-a', anchorTrust).reason, 'ANCHOR_SIGNATURE_INVALID');
  const deleted = structuredClone(signed); deleted.bundle.anchors = [];
  assert.equal(verifySignedExport(signExport(deleted.bundle, { id:'event-a', key:eventKey.privateKey }), eventTrust, 'event-a', anchorTrust).result, 'MATCH', 'removing a checkpoint from a re-signed export cannot be detected without an out-of-band checkpoint');
});

test('anchor bindings detect a rewritten prefix and ignore checkpoints beyond scope', () => {
  const { events } = chain(2), anchorPair = pair();
  const trust = { keys:[{ key_id:'anchor-a', role:'ANCHOR', status:'ACTIVE', public_key:publicPem(anchorPair) }] };
  const anchor = signAnchor({ tenant_id:events[0].tenant_id, sequence_no:'1', head_hash:events[0].integrity_hash, anchored_at:'2026-01-10T00:00:00.000Z' }, { id:'anchor-a', key:anchorPair.privateKey });
  assert.equal(verifyAnchorDetailed(anchor, trust).ok, true);
  assert.equal(verifyAnchorBindings([anchor], events, trust).result, 'MATCH');
  const rewritten = events.map(event => ({ ...event }));
  rewritten[0] = { ...rewritten[0], integrity_hash:'a'.repeat(64) };
  assert.equal(verifyAnchorBindings([anchor], rewritten, trust).reason, 'ANCHOR_HEAD_MISMATCH');
  const later = signAnchor({ tenant_id:events[0].tenant_id, sequence_no:'9', head_hash:'b'.repeat(64), anchored_at:'2026-01-10T00:00:00.000Z' }, { id:'anchor-a', key:anchorPair.privateKey });
  const beyond = verifyAnchorBindings([later], events, trust);
  assert.equal(beyond.result, 'MATCH'); assert.equal(beyond.beyondScope, 1);
  assert.equal(anchorPayload(anchor), anchorPayload({ ...anchor, anchored_at:new Date(anchor.anchored_at) }));
  assert.equal(anchor.format, ANCHOR_FORMAT);
});

test('Ledger agent relays only verified signature facts and never creates one', async () => {
  const eventId = randomUUID();
  const base = { event_id:eventId, source:'kernel', event_type:'kernel.audit.recorded', policy_version:'v1', created_at:'2026-01-01', metadata_json:{ synthetic:false }, integrity_hash:'secret' };
  const effective = row => createLedgerAgent(async () => ({ event:base, integrity:'MATCH', chain:row.chain, state:row.state ?? 'VERIFIED', mismatch:false, reasons:[], assurance:row.assurance, anchoring:row.anchoring, anchors_verified:row.anchors_verified, anchor_key_id:row.anchor_key_id }));
  const honest = await effective({ chain:{ result:'MATCH', signed_events:true }, assurance:'SIGNED_EVENTS', anchoring:'ANCHORED', anchors_verified:1, anchor_key_id:'anchor-a' })({ userId:randomUUID() }, 'workspace', eventId);
  assert.equal(honest.state, 'VERIFIED'); assert.equal(honest.anchoring, 'ANCHORED'); assert.equal(honest.signature_authority, false);
  assert.doesNotMatch(JSON.stringify(honest), /secret/);
  const forged = await effective({ chain:{ result:'MATCH' }, assurance:'SIGNED_EVENTS' })({ userId:randomUUID() }, 'workspace', eventId);
  assert.equal(forged.state, 'UNVERIFIED'); assert.ok(forged.reasons.includes('SIGNATURE_CLAIM_INCONSISTENT')); assert.equal(forged.assurance, 'UNVERIFIED_SIGNATURE');
  const unsigned = await effective({ chain:{ result:'MATCH' }, assurance:'INTEGRITY_ONLY_NO_SIGNATURE' })({ userId:randomUUID() }, 'workspace', eventId);
  assert.equal(unsigned.state, 'UNVERIFIED'); assert.ok(unsigned.reasons.includes('SIGNATURE_NOT_VERIFIED'));
});
