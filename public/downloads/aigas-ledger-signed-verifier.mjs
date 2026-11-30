// Verify with material obtained independently from a trusted operator.
//   node aigas-ledger-signed-verifier.mjs export.json trusted-public-key.pem expected-key-id
//   node aigas-ledger-signed-verifier.mjs export.json trusted-public-key.pem expected-key-id anchor-public-key.pem anchor-key-id
// A keyring JSON may be supplied instead of one PEM (public_key entries; private
// material is ignored). A key that is absent, revoked, outside its declared
// window, or of the wrong role never verifies. Checkpoints are local operator
// anchors, not a third-party timestamp or public ledger entry.
import { createPublicKey, verify } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { ANCHOR_FORMAT, verifyBundle } from './aigas-ledger-verifier.mjs';
const KEY_ID = /^[A-Za-z0-9_.:-]{1,120}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SIGNATURE = /^[A-Za-z0-9+/]{86}==$/;

function registryOf(input, expectedKeyId) {
  const keyring = (input && typeof input === 'object' && !Buffer.isBuffer(input)) || (typeof input === 'string' && input.trim().startsWith('{'));
  if (keyring) {
    const source = typeof input === 'string' ? JSON.parse(input) : input;
    const raw = Array.isArray(source) ? source : source?.keys;
    if (!Array.isArray(raw)) throw new Error('keyring');
    const byId = new Map();
    for (const entry of raw) {
      const id = entry?.key_id;
      if (typeof id !== 'string' || !KEY_ID.test(id) || byId.has(id) || !entry.public_key) throw new Error('keyring');
      const publicKey = createPublicKey(String(entry.public_key).replaceAll('\\n', '\n'));
      if (publicKey.asymmetricKeyType !== 'ed25519') throw new Error('keyring');
      const status = entry.status ?? 'ACTIVE';
      if (!['ACTIVE', 'RETIRED', 'REVOKED'].includes(status)) throw new Error('keyring');
      const role = entry.role ?? 'EVENT';
      if (!['EVENT', 'ANCHOR'].includes(role)) throw new Error('keyring');
      const not_before = entry.not_before == null ? null : Date.parse(entry.not_before);
      const not_after = entry.not_after == null ? null : Date.parse(entry.not_after);
      if ((not_before !== null && !Number.isFinite(not_before)) || (not_after !== null && !Number.isFinite(not_after))) throw new Error('keyring');
      byId.set(id, { key_id: id, role, status, publicKey, not_before, not_after });
    }
    return byId;
  }
  if (typeof expectedKeyId !== 'string' || !KEY_ID.test(expectedKeyId)) throw new Error('expected key');
  const publicKey = createPublicKey(typeof input === 'string' ? input : String(input));
  if (publicKey.asymmetricKeyType !== 'ed25519') throw new Error('key type');
  return new Map([[expectedKeyId, { key_id: expectedKeyId, role: 'EVENT', status: 'ACTIVE', publicKey, not_before: null, not_after: null }]]);
}
function anchorRegistryOf(input) {
  if (!input) return null;
  const registry = registryOf(input, null);
  for (const [id, key] of registry) {
    if (key.role === 'EVENT') registry.set(id, { ...key, role: 'ANCHOR' });
  }
  return registry;
}
function trusted(registry, keyId, role, at, ignoreWindow = false) {
  if (typeof keyId !== 'string' || !KEY_ID.test(keyId)) return { ok:false, reason:'KEY_ID_INVALID' };
  const key = registry.get(keyId);
  if (!key) return { ok:false, reason:'KEY_UNKNOWN' };
  if (key.role !== role) return { ok:false, reason:'KEY_ROLE_MISMATCH' };
  if (key.status === 'REVOKED') return { ok:false, reason:'KEY_REVOKED' };
  if (key.status !== 'ACTIVE' && key.status !== 'RETIRED') return { ok:false, reason:'KEY_NOT_TRUSTED' };
  if (!ignoreWindow && (key.not_before !== null || key.not_after !== null)) {
    if (!at) return { ok:false, reason:'KEY_TIME_UNKNOWN' };
    const time = Date.parse(at);
    if (!Number.isFinite(time)) return { ok:false, reason:'KEY_TIME_UNKNOWN' };
    if (key.not_before !== null && time < key.not_before) return { ok:false, reason:'KEY_OUTSIDE_VALIDITY' };
    if (key.not_after !== null && time > key.not_after) return { ok:false, reason:'KEY_OUTSIDE_VALIDITY' };
  }
  return { ok:true, key:key.publicKey };
}
function verifyBytes(payload, signature, publicKey) {
  try { return verify(null, Buffer.from(payload), publicKey, Buffer.from(signature, 'base64')); } catch { return false; }
}
function anchorPayload(anchor) {
  return JSON.stringify([ANCHOR_FORMAT, anchor.key_id, anchor.tenant_id, String(anchor.sequence_no), anchor.head_hash, new Date(anchor.anchored_at).toISOString()]);
}
function checkAnchors(bundle, trust) {
  const anchors = bundle?.anchors;
  if (!Array.isArray(anchors) || anchors.length === 0) return { ok:true, verified:0 };
  const entries = bundle.entries ?? [];
  const bySequence = new Map(entries.map(entry => [String(entry?.event?.sequence_no), entry.event]));
  const last = entries.at(-1)?.event?.sequence_no;
  const registry = anchorRegistryOf(trust);
  if (!registry) return { ok:false, hard:false, reason:'ANCHOR_TRUST_MISSING' };
  let verified = 0;
  for (const anchor of anchors) {
    if (!anchor || anchor.format !== ANCHOR_FORMAT || !SIGNATURE.test(anchor.signature)) return { ok:false, hard:true, reason:'ANCHOR_STRUCTURE_INVALID' };
    const check = trusted(registry, anchor.key_id, 'ANCHOR', anchor.anchored_at);
    if (!check.ok) return { ok:false, hard:check.reason === 'KEY_REVOKED', reason:check.reason === 'KEY_REVOKED' ? 'ANCHOR_KEY_REVOKED' : check.reason };
    if (!verifyBytes(anchorPayload(anchor), anchor.signature, check.key)) return { ok:false, hard:true, reason:'ANCHOR_SIGNATURE_INVALID' };
    if (last !== undefined && BigInt(anchor.sequence_no) > BigInt(last)) continue;
    const event = bySequence.get(String(anchor.sequence_no));
    if (!event) return { ok:false, hard:true, reason:'ANCHOR_BINDING_MISSING' };
    if (event.integrity_hash !== anchor.head_hash) return { ok:false, hard:true, reason:'ANCHOR_HEAD_MISMATCH' };
    verified += 1;
  }
  return { ok:true, verified };
}
export function verifySignedExport(envelope, trustedPublicKey, expectedKeyId, anchorTrust) {
  try {
    if (!envelope || Object.keys(envelope).sort().join(',') !== 'bundle,format,key_id,signature' || envelope.format !== 'aigas-ledger-signed-export-v1' || typeof expectedKeyId !== 'string' || !KEY_ID.test(expectedKeyId) || envelope.key_id !== expectedKeyId || !SIGNATURE.test(envelope.signature)) return { result:'INDETERMINATE', reason:'SIGNATURE_CONTEXT_INVALID' };
    const registry = registryOf(trustedPublicKey, expectedKeyId);
    const exportKey = trusted(registry, envelope.key_id, 'EVENT', null, true);
    if (!exportKey.ok) return { result: exportKey.reason === 'KEY_REVOKED' ? 'MISMATCH' : 'INDETERMINATE', reason:`EXPORT_${exportKey.reason}` };
    const payload = JSON.stringify({ format:envelope.format, key_id:envelope.key_id, bundle:envelope.bundle });
    if (!verifyBytes(payload, envelope.signature, exportKey.key)) return { result:'MISMATCH', reason:'SIGNATURE_MISMATCH' };
    for (const entry of envelope.bundle.entries ?? []) {
      const receipt = entry.signature, event = entry.event;
      if (!receipt || !SIGNATURE.test(receipt.signature)) return { result:'INDETERMINATE', reason:'EVENT_SIGNATURE_MISSING_OR_UNKNOWN_KEY' };
      const check = trusted(registry, receipt.key_id, 'EVENT', event.created_at);
      if (!check.ok) return { result: check.reason === 'KEY_REVOKED' ? 'MISMATCH' : 'INDETERMINATE', reason:`EVENT_${check.reason}` };
      const eventPayload=JSON.stringify(['aigas-ledger-event-ed25519-v1',receipt.key_id,event.tenant_id,event.event_id,String(event.sequence_no),event.integrity_hash]);
      if (!verifyBytes(eventPayload, receipt.signature, check.key)) return { result:'MISMATCH', reason:'EVENT_SIGNATURE_INVALID' };
    }
    const anchors = checkAnchors(envelope.bundle, anchorTrust);
    if (!anchors.ok) return { result: anchors.hard ? 'MISMATCH' : 'INDETERMINATE', reason:anchors.reason };
    if (envelope.bundle?.format === 'aigas-ledger-redacted-v1') {
      const m=envelope.bundle.manifest, entries=envelope.bundle.entries;
      if (!m || !Array.isArray(entries) || entries.length<1 || entries.length>10000 || m.event_count!==entries.length || m.scope!=='SIGNED_HASH_LINKS_ONLY') return {result:'INDETERMINATE',reason:'REDACTED_MANIFEST_INVALID'};
      let previous=null; const ids=new Set();
      for (let i=0;i<entries.length;i++) {
        const e=entries[i]?.event;
        if (!e || Object.keys(e).sort().join(',')!=='event_id,integrity_hash,previous_hash,sequence_no,tenant_id' || e.tenant_id!==m.tenant_id || String(e.sequence_no)!==String(i+1) || e.previous_hash!==previous || !/^[0-9a-f]{64}$/.test(e.integrity_hash) || ids.has(e.event_id)) return {result:'MISMATCH',reason:'REDACTED_CHAIN_INVALID'};
        ids.add(e.event_id); previous=e.integrity_hash;
      }
      if (m.head_hash!==previous || m.target_event_id!==entries.at(-1).event.event_id) return {result:'MISMATCH',reason:'REDACTED_MANIFEST_MISMATCH'};
      return {result:'MATCH',reason:'SIGNED_REDACTED_LINKS_VALID',key_id:expectedKeyId,scope:'SIGNED_HASH_LINKS_ONLY',anchors:{count:envelope.bundle.anchors?.length??0,verified:anchors.verified,scope:'OPERATOR_LOCAL'},externalAnchor:false,limitations:'Hidden content cannot be independently rehashed; previous links are vouched for by the export signature, not independently recovered from hidden content. Omitted tail, source truth, retention and key authorization are not proven. Operator-local checkpoints are not a third-party anchor.'};
    }
    const chain = verifyBundle(envelope.bundle);
    if (chain.result !== 'MATCH') return { result:chain.result, reason:chain.reason };
    return { result:'MATCH', reason:'SIGNED_EXPORT_AND_PREFIX_VALID', key_id:expectedKeyId, scope:'SIGNED_SUPPLIED_PREFIX_ONLY', anchors:{count:envelope.bundle.anchors?.length??0,verified:anchors.verified,scope:'OPERATOR_LOCAL'},externalAnchor:false,limitations:'Does not prove omitted tail, source truth, retention or key authorization. Checkpoints are local operator anchors, not an external timestamp.' };
  } catch { return { result:'INDETERMINATE', reason:'CRYPTO_OR_KEY_UNAVAILABLE' }; }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (![5, 7].includes(process.argv.length)) throw Error('arguments');
    const anchorTrust = process.argv.length === 7 ? { keys: [{ key_id: process.argv[6], role:'ANCHOR', public_key: await readFile(process.argv[5], 'utf8') }] } : undefined;
    const result = verifySignedExport(JSON.parse(await readFile(process.argv[2], 'utf8')), await readFile(process.argv[3], 'utf8'), process.argv[4], anchorTrust);
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    process.exitCode = result.result === 'MATCH' ? 0 : 1;
  } catch { process.stderr.write('INDETERMINATE: supply export, trusted public key, expected key ID and optionally anchor public key and anchor key ID.\n'); process.exitCode = 2; }
}
