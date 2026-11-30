import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { KernelError } from '../kernel/core.mjs';

// A signature authenticates this exact artefact. It never proves source truth,
// clock truth, an omitted tail or that a key was authorised by a third party.
export const SIGNED_FORMAT = 'aigas-ledger-signed-export-v1';
export const EVENT_SIGNATURE_PROFILE = 'aigas-ledger-event-ed25519-v1';
export const KEY_ROLES = Object.freeze(['EVENT', 'ANCHOR']);
export const KEY_STATUSES = Object.freeze(['ACTIVE', 'RETIRED', 'REVOKED']);
const KEY_ID = /^[A-Za-z0-9_.:-]{1,120}$/;
const SIGNATURE = /^[A-Za-z0-9+/]{86}==$/;

const unavailable = () => new KernelError(503, 'LEDGER_SIGNING_UNAVAILABLE', 'مفتاح توقيع Ledger غير مهيأ؛ لم يُصدّر الدليل.');
const pem = value => String(value).replaceAll('\\n', '\n');

function parsePrivateKey(value) {
  const key = createPrivateKey(pem(value));
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('unsupported private key');
  return key;
}
function parsePublicKey(value) {
  const key = createPublicKey(pem(value));
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('unsupported public key');
  return key;
}
function timestamp(value, field) {
  if (value === undefined || value === null) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time) || typeof value !== 'string') throw new Error(`invalid ${field}`);
  return time;
}

// Registry entries are immutable descriptions of a custody decision. ACTIVE may
// sign; RETIRED remains trusted for historical receipts after rotation; REVOKED
// is never trusted again and makes any dependent verification fail closed.
export function parseKeyring(input) {
  let source;
  try { source = typeof input === 'string' ? JSON.parse(input) : input; } catch { throw unavailable(); }
  const raw = Array.isArray(source) ? source : source?.keys;
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 100) throw unavailable();
  const keys = [], ids = new Set();
  for (const entry of raw) {
    try {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('invalid entry');
      const key_id = entry.key_id;
      if (typeof key_id !== 'string' || !KEY_ID.test(key_id) || ids.has(key_id)) throw new Error('invalid key id');
      const role = entry.role ?? 'EVENT';
      const status = entry.status ?? 'ACTIVE';
      if (!KEY_ROLES.includes(role) || !KEY_STATUSES.includes(status)) throw new Error('invalid role/status');
      const privateKey = entry.private_key === undefined || entry.private_key === null ? null : parsePrivateKey(entry.private_key);
      const publicKey = entry.public_key === undefined || entry.public_key === null ? (privateKey ? createPublicKey(privateKey) : null) : parsePublicKey(entry.public_key);
      if (!publicKey) throw new Error('missing key material');
      const not_before = timestamp(entry.not_before, 'not_before');
      const not_after = timestamp(entry.not_after, 'not_after');
      if (not_before !== null && not_after !== null && not_before >= not_after) throw new Error('invalid window');
      keys.push(Object.freeze({ key_id, role, status, privateKey, publicKey, not_before, not_after }));
      ids.add(key_id);
    } catch (error) {
      if (error instanceof KernelError) throw error;
      throw unavailable();
    }
  }
  return Object.freeze({ keys: Object.freeze(keys), byId: new Map(keys.map(key => [key.key_id, key])) });
}

// AIGAS_LEDGER_KEYRING is the rotation-aware form. The single key variables stay
// supported for existing deployments, but they describe one non-rotating key.
export function loadKeyring(env = process.env) {
  if (env.AIGAS_LEDGER_KEYRING !== undefined && env.AIGAS_LEDGER_KEYRING !== '') {
    return parseKeyring(env.AIGAS_LEDGER_KEYRING);
  }
  try {
    const id = env.AIGAS_LEDGER_SIGNING_KEY_ID;
    if (typeof id !== 'string' || !KEY_ID.test(id) || !env.AIGAS_LEDGER_SIGNING_PRIVATE_KEY) throw new Error('missing key');
    return parseKeyring({ keys: [{ key_id: id, role: 'EVENT', status: 'ACTIVE', private_key: env.AIGAS_LEDGER_SIGNING_PRIVATE_KEY }] });
  } catch { throw unavailable(); }
}

function activeKeys(registry, role) {
  return registry.keys.filter(key => key.role === role && key.status === 'ACTIVE');
}
export function signingKey(env = process.env) {
  const registry = loadKeyring(env);
  const active = activeKeys(registry, 'EVENT');
  if (active.length !== 1 || !active[0].privateKey) throw unavailable();
  return { id: active[0].key_id, key: active[0].privateKey };
}
// Anchoring is optional: no ANCHOR key means no checkpoint is produced, and
// callers must report that state instead of inventing one.
export function anchorKey(env = process.env) {
  const registry = loadKeyring(env);
  const active = activeKeys(registry, 'ANCHOR');
  if (active.length === 0) return null;
  if (active.length !== 1 || !active[0].privateKey) throw unavailable();
  return { id: active[0].key_id, key: active[0].privateKey };
}

function registryOf(input) {
  if (input?.byId instanceof Map) return input;
  if (Array.isArray(input?.keys)) {
    // Accept both a parsed registry and the raw keyring shape, so verification
    // cannot silently compare against undefined key material.
    if (input.keys.every(key => key && key.publicKey)) return { keys: input.keys, byId: new Map(input.keys.map(key => [key.key_id, key])) };
    return parseKeyring(input);
  }
  // Backwards-compatible single key config `{id, key}`.
  if (input && typeof input.id === 'string' && input.key) {
    const key = { key_id: input.id, role: 'EVENT', status: 'ACTIVE', privateKey: null, publicKey: createPublicKey(input.key), not_before: null, not_after: null };
    return { keys: [key], byId: new Map([[key.key_id, key]]) };
  }
  return { keys: [], byId: new Map() };
}
export function resolveTrustedKey(registry, keyId, role, at) {
  if (typeof keyId !== 'string' || !KEY_ID.test(keyId)) return { ok: false, reason: 'KEY_ID_INVALID' };
  const key = registryOf(registry).byId.get(keyId);
  if (!key) return { ok: false, reason: 'KEY_UNKNOWN' };
  if (key.role !== role) return { ok: false, reason: 'KEY_ROLE_MISMATCH' };
  if (key.status === 'REVOKED') return { ok: false, reason: 'KEY_REVOKED' };
  if (key.status !== 'ACTIVE' && key.status !== 'RETIRED') return { ok: false, reason: 'KEY_NOT_TRUSTED' };
  if (key.not_before !== null || key.not_after !== null) {
    const time = Date.parse(at);
    if (!Number.isFinite(time)) return { ok: false, reason: 'KEY_TIME_UNKNOWN' };
    if (key.not_before !== null && time < key.not_before) return { ok: false, reason: 'KEY_OUTSIDE_VALIDITY' };
    if (key.not_after !== null && time > key.not_after) return { ok: false, reason: 'KEY_OUTSIDE_VALIDITY' };
  }
  return { ok: true, key };
}
export function signatureShape(value) {
  return typeof value === 'string' && SIGNATURE.test(value);
}
export function verifyDetached(payload, signature, publicKey) {
  try { return verify(null, Buffer.from(payload), publicKey, Buffer.from(signature, 'base64')); } catch { return false; }
}

export function signExport(bundle, config) {
  try {
    if (!config || !KEY_ID.test(config.id) || config.key?.asymmetricKeyType !== 'ed25519') throw Error('missing key');
    const payload = JSON.stringify({ format: SIGNED_FORMAT, key_id: config.id, bundle });
    const signature = sign(null, Buffer.from(payload), config.key).toString('base64');
    if (!verify(null, Buffer.from(payload), createPublicKey(config.key), Buffer.from(signature, 'base64'))) throw Error('signature failed');
    return { format: SIGNED_FORMAT, key_id: config.id, bundle, signature };
  } catch { throw new KernelError(503, 'LEDGER_SIGNING_UNAVAILABLE', 'تعذر توقيع التصدير؛ لم يُصدّر الدليل.'); }
}

export function eventSignaturePayload(event, keyId) {
  if (!event || !/^[0-9a-f]{64}$/.test(event.integrity_hash) || !KEY_ID.test(keyId)) throw Error('Invalid signature input');
  return JSON.stringify([EVENT_SIGNATURE_PROFILE, keyId, event.tenant_id, event.event_id, String(event.sequence_no), event.integrity_hash]);
}
export function signEvent(event, config = signingKey()) {
  const payload = eventSignaturePayload(event, config.id);
  const signature = sign(null, Buffer.from(payload), config.key).toString('base64');
  if (!verify(null, Buffer.from(payload), createPublicKey(config.key), Buffer.from(signature, 'base64'))) throw new KernelError(503,'LEDGER_SIGNING_UNAVAILABLE','تعذر توقيع الحدث.');
  return { key_id:config.id, signature };
}
export function verifyEventSignatureDetailed(event, receipt, registry) {
  try {
    if (!event || !receipt || typeof receipt !== 'object') return { ok:false, reason:'SIGNATURE_MALFORMED' };
    if (!signatureShape(receipt.signature)) return { ok:false, reason:'SIGNATURE_MALFORMED' };
    const trusted = resolveTrustedKey(registry, receipt.key_id, 'EVENT', event.created_at);
    if (!trusted.ok) return trusted;
    const ok = verifyDetached(eventSignaturePayload(event, receipt.key_id), receipt.signature, trusted.key.publicKey);
    return ok ? { ok:true, key_id:receipt.key_id } : { ok:false, reason:'SIGNATURE_INVALID' };
  } catch { return { ok:false, reason:'SIGNATURE_INVALID' }; }
}
export function verifyEventSignature(event, receipt, config) {
  return verifyEventSignatureDetailed(event, receipt, config).ok;
}
