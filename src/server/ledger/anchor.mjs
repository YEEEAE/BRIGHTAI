import { createPublicKey, sign, verify } from 'node:crypto';
import { KernelError } from '../kernel/core.mjs';
import { verifyEvent } from './core.mjs';
import { loadKeyring, resolveTrustedKey, signatureShape, verifyDetached, verifyEventSignatureDetailed } from './signing.mjs';

// A checkpoint binds one tenant sequence/head to a detached signature made by a
// separate ANCHOR key. Scope is explicitly local-operator: it is only as
// independent from the chain writer as custody of that key, and it is not a
// third-party timestamp or a public ledger entry.
export const ANCHOR_FORMAT = 'aigas-ledger-anchor-v1';
export const ANCHOR_SCOPE = 'OPERATOR_LOCAL';
const KEY_ID = /^[A-Za-z0-9_.:-]{1,120}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const sealUnavailable = () => new KernelError(503, 'LEDGER_ANCHOR_UNAVAILABLE', 'مفتاح تثبيت Ledger غير مهيأ؛ لم يُنشأ تثبيت.');

export function normalizeAnchor(anchor) {
  if (!anchor || typeof anchor !== 'object') throw new Error('Invalid anchor');
  if (typeof anchor.tenant_id !== 'string' || !UUID.test(anchor.tenant_id)) throw new Error('Invalid tenant');
  if (!/^[1-9]\d*$/.test(String(anchor.sequence_no))) throw new Error('Invalid sequence');
  if (typeof anchor.head_hash !== 'string' || !/^[0-9a-f]{64}$/.test(anchor.head_hash)) throw new Error('Invalid head');
  if (typeof anchor.key_id !== 'string' || !KEY_ID.test(anchor.key_id)) throw new Error('Invalid key id');
  const time = new Date(anchor.anchored_at);
  if (!Number.isFinite(time.getTime())) throw new Error('Invalid time');
  return Object.freeze({
    format: ANCHOR_FORMAT,
    key_id: anchor.key_id,
    tenant_id: anchor.tenant_id,
    sequence_no: String(anchor.sequence_no),
    head_hash: anchor.head_hash,
    anchored_at: time.toISOString(),
  });
}
export function anchorPayload(anchor) {
  const value = normalizeAnchor(anchor);
  return JSON.stringify([ANCHOR_FORMAT, value.key_id, value.tenant_id, value.sequence_no, value.head_hash, value.anchored_at]);
}
export function signAnchor(anchor, config) {
  try {
    if (!config || !KEY_ID.test(config.id) || config.key?.asymmetricKeyType !== 'ed25519') throw new Error('missing key');
    const value = normalizeAnchor({ ...anchor, key_id: config.id });
    const signature = sign(null, Buffer.from(anchorPayload(value)), config.key).toString('base64');
    if (!verify(null, Buffer.from(anchorPayload(value)), createPublicKey(config.key), Buffer.from(signature, 'base64'))) throw new Error('self check failed');
    return { ...value, signature };
  } catch (error) {
    if (error instanceof KernelError) throw error;
    throw sealUnavailable();
  }
}
// Revoked/unknown/out-of-window keys never verify. A revoked anchor makes the
// whole supplied prefix non-positive instead of silently dropping the checkpoint.
export function verifyAnchorDetailed(anchor, registry) {
  try {
    if (!anchor || anchor.format !== ANCHOR_FORMAT) return { ok:false, reason:'ANCHOR_FORMAT_INVALID' };
    const value = normalizeAnchor(anchor);
    if (!signatureShape(anchor.signature)) return { ok:false, reason:'ANCHOR_SIGNATURE_MALFORMED' };
    const trusted = resolveTrustedKey(registry, value.key_id, 'ANCHOR', value.anchored_at);
    if (!trusted.ok) return trusted;
    const ok = verifyDetached(anchorPayload(value), anchor.signature, trusted.key.publicKey);
    return ok ? { ok:true, key_id:value.key_id } : { ok:false, reason:'ANCHOR_SIGNATURE_INVALID' };
  } catch { return { ok:false, reason:'ANCHOR_INVALID' }; }
}
export function verifyAnchor(anchor, registry) {
  return verifyAnchorDetailed(anchor, registry).ok;
}

// Verify signatures and bind each checkpoint to the event at that sequence. This
// is the same rule the standalone verifier applies to an exported bundle.
export function verifyAnchorBindings(anchors, events, registry) {
  const bySequence = new Map(events.map(event => [String(event.sequence_no), event]));
  const last = events.at(-1)?.sequence_no;
  const verified = [];
  let beyondScope = 0;
  for (const anchor of anchors ?? []) {
    const check = verifyAnchorDetailed(anchor, registry);
    if (!check.ok) {
      const mismatch = ['ANCHOR_SIGNATURE_INVALID','ANCHOR_SIGNATURE_MALFORMED','ANCHOR_HEAD_MISMATCH','KEY_REVOKED'].includes(check.reason);
      return { result: mismatch ? 'MISMATCH' : 'INDETERMINATE', reason: check.reason, verified:verified.length };
    }
    if (last !== undefined && BigInt(anchor.sequence_no) > BigInt(last)) { beyondScope += 1; continue; }
    const event = bySequence.get(String(anchor.sequence_no));
    if (!event) return { result:'MISMATCH', reason:'ANCHOR_BINDING_MISSING', verified:verified.length };
    if (event.integrity_hash !== anchor.head_hash) return { result:'MISMATCH', reason:'ANCHOR_HEAD_MISMATCH', verified:verified.length };
    verified.push(anchor);
  }
  return { result:'MATCH', reason:'ANCHORS_BOUND', verified:verified.length, beyondScope, anchors:verified };
}

// Operator-run checkpointing. It is deliberately not reachable over HTTP and not
// performed inside the append path, so the same request cannot both write and
// bless a chain with a second key.
export async function createAnchor(db, tenantId, config) {
  if (typeof tenantId !== 'string' || !UUID.test(tenantId)) throw new KernelError(400, 'INVALID_TENANT', 'معرّف المؤسسة غير صالح.');
  if (!config) throw sealUnavailable();
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended('ledger-anchor:' || $1,0))", [tenantId]);
  const tail = (await db.query('SELECT event_id,tenant_id,sequence_no,integrity_hash,created_at,source,event_type,policy_version,metadata_json,created_by,hash_profile,previous_hash,idempotency_key FROM public.aigas_ld_events WHERE tenant_id=$1 ORDER BY sequence_no DESC LIMIT 1', [tenantId])).rows[0];
  if (!tail) throw new KernelError(409, 'LEDGER_ANCHOR_EMPTY', 'لا يوجد حدث قابل للتثبيت.');
  const receipt = (await db.query('SELECT key_id,signature FROM public.aigas_ld_event_signatures WHERE tenant_id=$1 AND event_id=$2', [tenantId, tail.event_id])).rows[0];
  if (verifyEvent(tail) !== 'MATCH' || !verifyEventSignatureDetailed(tail, receipt, loadKeyring()).ok) throw new KernelError(503, 'LEDGER_INTEGRITY_UNAVAILABLE', 'تعذر فحص ذيل السلسلة قبل التثبيت؛ لم يُنشأ تثبيت.');
  const existing = (await db.query('SELECT tenant_id,sequence_no,head_hash,anchored_at,key_id,signature FROM public.aigas_ld_anchors WHERE tenant_id=$1 AND sequence_no=$2', [tenantId, tail.sequence_no])).rows[0];
  if (existing) {
    if (existing.head_hash !== tail.integrity_hash || !verifyAnchorDetailed({ ...existing, format: ANCHOR_FORMAT }, loadKeyring()).ok) throw new KernelError(409, 'LEDGER_ANCHOR_CONFLICT', 'يوجد تثبيت مختلف لنفس الموضع.');
    return { ...existing, format: ANCHOR_FORMAT, sequence_no: String(existing.sequence_no), replayed: true };
  }
  const anchored_at = new Date((await db.query('SELECT clock_timestamp() AS time')).rows[0].time).toISOString();
  const anchor = signAnchor({ tenant_id: tenantId, sequence_no: tail.sequence_no, head_hash: tail.integrity_hash, anchored_at }, config);
  const saved = await db.query('INSERT INTO public.aigas_ld_anchors(tenant_id,sequence_no,head_hash,anchored_at,key_id,signature) VALUES($1,$2,$3,$4,$5,$6)', [tenantId, anchor.sequence_no, anchor.head_hash, anchor.anchored_at, anchor.key_id, anchor.signature]);
  if (saved.rowCount !== 1) throw new KernelError(503, 'LEDGER_ANCHOR_UNAVAILABLE', 'تعذر حفظ التثبيت.');
  return { ...anchor, replayed: false };
}
