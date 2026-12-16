import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

export const route = '/v1/chat/completions';
export const hash = body => createHash('sha256').update(body).digest('hex');
export const validKey = key => typeof key === 'string' && /^[a-f0-9]{64}$/.test(key);
const mac = (key, stamp, id, digest, body) => createHmac('sha256', Buffer.from(key,'hex'))
  .update(['POST', route, stamp, id, digest, hash(body)].join('\n')).digest('hex');

export function sign(body, key, digest, now = Date.now()) {
  if (!validKey(key) || !validKey(digest)) throw Error('Invalid inference configuration');
  const id = randomUUID(), stamp = String(now);
  return { 'x-aigas-time': stamp, 'x-aigas-id': id, 'x-aigas-signature': mac(key, stamp, id, digest, body) };
}

export function verifier(key, digest) {
  if (!validKey(key) || !validKey(digest)) throw Error('Invalid inference configuration');
  const seen = new Map();
  return (headers, body, now = Date.now()) => {
    const stamp = headers['x-aigas-time'], id = headers['x-aigas-id'], sig = headers['x-aigas-signature'];
    if (!/^\d{13}$/.test(stamp) || Math.abs(now - Number(stamp)) > 30000 ||
        !/^[a-f0-9-]{36}$/.test(id) || !validKey(sig) ||
        !timingSafeEqual(Buffer.from(sig), Buffer.from(mac(key, stamp, id, digest, body)))) return false;
    for (const [nonce, expiry] of seen) if (expiry < now) seen.delete(nonce);
    if (seen.has(id) || seen.size >= 1024) return false;
    seen.set(id, Number(stamp) + 30000);
    return true;
  };
}
