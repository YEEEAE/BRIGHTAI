import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { env } from '../kernel/env.mjs';
import { KernelError } from '../kernel/core.mjs';
import { transaction } from '../kernel/db.mjs';
import { proxyAuth, verifiedLabSession } from '../kernel/auth-proxy.mjs';
import { classifyEmail, clientIp, freeMailEnabled, hashIp, normalizeEmail } from './policy.mjs';
import { consumeDatabaseRateLimit } from './rate-limit.mjs';

const CHALLENGE_COOKIE = '__Host-brightai-trial-challenge';
const FLOW_COOKIE = '__Host-brightai-trial-flow';
const FLOW_MAX_AGE_SECONDS = 15 * 60;
const CHALLENGE_MIN_AGE_MS = 1200;
const CHALLENGE_MAX_AGE_MS = 10 * 60 * 1000;

let ephemeralSecret = null;

function secret() {
  const configured = env('AIGAS_TRIAL_AUTH_SECRET');
  if (configured && configured.length >= 32) return configured;
  if (env('NODE_ENV') === 'production') {
    throw new KernelError(503, 'TRIAL_AUTH_SETUP_REQUIRED', 'خدمة الدخول إلى التجربة غير مهيأة (سر التحدي مفقود).', 'not configured');
  }
  if (!ephemeralSecret) ephemeralSecret = randomBytes(32).toString('hex');
  return ephemeralSecret;
}

function sign(purpose, value) {
  return createHmac('sha256', secret()).update(purpose + '\0' + value).digest('hex');
}

function validSignature(purpose, value, signature) {
  return /^[0-9a-f]{64}$/.test(signature ?? '')
    && timingSafeEqual(Buffer.from(sign(purpose, value), 'hex'), Buffer.from(signature, 'hex'));
}

export function issueChallenge(now = Date.now()) {
  const at = now.toString(36);
  const nonce = randomBytes(12).toString('base64url');
  return `${at}.${nonce}.${sign('challenge', `${at}.${nonce}`)}`;
}

export function verifyChallenge(value, now = Date.now()) {
  if (typeof value !== 'string') return false;
  const [at, nonce, signature, extra] = value.split('.');
  if (extra !== undefined || !/^[0-9a-z]{1,12}$/.test(at) || !/^[A-Za-z0-9_-]{16}$/.test(nonce ?? '')) return false;
  const issued = Number.parseInt(at, 36);
  if (!Number.isFinite(issued)) return false;
  const age = now - issued;
  if (age < CHALLENGE_MIN_AGE_MS || age > CHALLENGE_MAX_AGE_MS) return false;
  return validSignature('challenge', `${at}.${nonce}`, signature);
}

export function issueEmailFlow(email, mode, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ email, mode, at: now })).toString('base64url');
  return `${payload}.${sign('email-flow', payload)}`;
}

export function readEmailFlow(value, now = Date.now()) {
  if (typeof value !== 'string' || value.length > 1024) return null;
  const [payload, signature, extra] = value.split('.');
  if (extra !== undefined || !/^[A-Za-z0-9_-]+$/.test(payload)
    || !validSignature('email-flow', payload, signature)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!['signup', 'signin'].includes(parsed.mode)) return null;
    if (!Number.isSafeInteger(parsed.at) || now < parsed.at || now - parsed.at >= FLOW_MAX_AGE_SECONDS * 1000) return null;
    const email = normalizeEmail(parsed.email);
    if (!email) return null;
    return { ...parsed, email };
  } catch { return null; }
}

export function challengeCookie() {
  return CHALLENGE_COOKIE;
}
export function flowCookie() {
  return FLOW_COOKIE;
}

function parseSetCookies(response) {
  return response.headers.getSetCookie?.() ?? [];
}

function cookieValues(setCookies) {
  return setCookies.map(raw => raw.split(';')[0]).filter(Boolean);
}

function json(body, status = 200, setCookies = []) {
  const response = new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store, max-age=0' },
  });
  for (const cookie of setCookies) response.headers.append('Set-Cookie', cookie);
  return response;
}

async function provider(request, path, body, cookies = []) {
  const origin = new URL(request.url).origin;
  const headers = new Headers({
    Origin: origin,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  });
  if (cookies.length) headers.set('Cookie', cookies.join('; '));
  const upstream = new Request(`${origin}/auth/api/${path}`, {
    method: 'POST', headers, body: JSON.stringify(body), redirect: 'manual',
  });
  return proxyAuth(upstream, path);
}

function publicSignupError(response) {
  return response.status === 429
    ? new KernelError(429, 'RATE_LIMITED', 'تجاوزت المحاولات المسموحة. انتظر ثم أعد المحاولة.')
    : new KernelError(400, 'SIGNUP_REJECTED', 'تعذر بدء التحقق. راجع البريد أو اطلب رمزًا جديدًا.');
}

async function audit(action, outcome, email, ip) {
  try {
    await transaction(async db => {
      await db.query(
        'INSERT INTO public.aigas_trial_auth_events(id,action,outcome,email_hash,ip_hash,created_at) VALUES($1,$2,$3,$4,$5,clock_timestamp())',
        [randomUUID(), action, outcome, hashIp(email, env('AIGAS_TRIAL_IP_HASH_SECRET')), hashIp(ip, env('AIGAS_TRIAL_IP_HASH_SECRET'))],
      );
    });
  } catch { /* audit failure must not disclose or block the public response */ }
}

export async function requestCode(request, body) {
  if (env('NODE_ENV') === 'production' && !env('AIGAS_TRIAL_IP_HASH_SECRET')) {
    throw new KernelError(503, 'TRIAL_AUTH_SETUP_REQUIRED', 'خدمة الدخول إلى التجربة غير مهيأة (مفتاح بصمة الشبكة مفقود).', 'not configured');
  }
  const now = Date.now();
  if (typeof body?.trap === 'string' && body.trap.trim() !== '') {
    throw new KernelError(400, 'BOT_REJECTED', 'تعذر إكمال الطلب.');
  }
  const cookies = request.headers.get('cookie') ?? '';
  const challenge = cookies.split(';').map(part => part.trim())
    .find(part => part.startsWith(`${CHALLENGE_COOKIE}=`))?.slice(CHALLENGE_COOKIE.length + 1);
  if (!verifyChallenge(challenge, now)) {
    throw new KernelError(400, 'CHALLENGE_REQUIRED', 'أعد تحميل الصفحة ثم حاول مرة ثانية.');
  }
  const policy = classifyEmail(body?.email, { allowFreeMail: freeMailEnabled() });
  if (!policy.allowed) {
    const messages = {
      INVALID_EMAIL: 'اكتب بريدًا إلكترونيًا صالحًا.',
      DISPOSABLE_EMAIL: 'هذا النطاق غير مقبول للتجربة. استخدم بريد عمل.',
      WORK_EMAIL_REQUIRED: 'استخدم بريد عمل؛ البريد الشخصي غير مفعّل لهذه التجربة.',
    };
    throw new KernelError(400, policy.code, messages[policy.code] ?? 'البريد غير مقبول.');
  }
  const ip = clientIp(request);
  const ipHash = hashIp(ip, env('AIGAS_TRIAL_IP_HASH_SECRET'));
  const emailHash = hashIp(policy.email, env('AIGAS_TRIAL_IP_HASH_SECRET') || secret());
  const limits = await transaction(async db => ({
    ip: ipHash ? await consumeDatabaseRateLimit(db, 'signup', ipHash) : { allowed: true },
    email: await consumeDatabaseRateLimit(db, 'code', emailHash),
  }));
  if (!limits.ip.allowed || !limits.email.allowed) {
    await audit('request', 'RATE_LIMITED', policy.email, ip);
    const retry = Math.max(limits.ip.retryAfterSeconds || 0, limits.email.retryAfterSeconds || 0);
    throw new KernelError(429, 'RATE_LIMITED', `تجاوزت المحاولات المسموحة. أعد المحاولة بعد ${Math.max(1, Math.ceil(retry / 60))} دقيقة.`);
  }

  // The one-time code is the only credential. The provider's email-OTP sign-in
  // creates the account when the plugin allows it; no password is generated,
  // returned or stored by this application. If the provider requires a separate
  // sign-up, the flow reports that dependency instead of silently switching.
  const otp = await provider(request, 'email-otp/send-verification-otp', { email: policy.email, type: 'sign-in' });
  if (!otp.ok) {
    await audit('request', 'PROVIDER_REJECTED', policy.email, ip);
    throw publicSignupError(otp);
  }
  const mode = 'signin';
  const cookiesOut = parseSetCookies(otp);
  await audit('request', 'CODE_SENT_SIGNIN', policy.email, ip);
  const flow = issueEmailFlow(policy.email, mode, now);
  const flowCookieValue = `${FLOW_COOKIE}=${flow}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=${FLOW_MAX_AGE_SECONDS}`;
  return json({ success: true, mode }, 200, [...cookiesOut, flowCookieValue]);
}

export async function verifyCode(request, body) {
  if (env('NODE_ENV') === 'production' && !env('AIGAS_TRIAL_IP_HASH_SECRET')) {
    throw new KernelError(503, 'TRIAL_AUTH_SETUP_REQUIRED', 'خدمة الدخول إلى التجربة غير مهيأة (مفتاح بصمة الشبكة مفقود).', 'not configured');
  }
  const raw = request.headers.get('cookie') ?? '';
  const flowValue = raw.split(';').map(part => part.trim())
    .find(part => part.startsWith(`${FLOW_COOKIE}=`))?.slice(FLOW_COOKIE.length + 1);
  const flow = readEmailFlow(flowValue);
  if (!flow) throw new KernelError(400, 'FLOW_EXPIRED', 'انتهت صلاحية المحاولة. ابدأ مرة ثانية.');
  if (typeof body?.otp !== 'string' || !/^\d{4,10}$/.test(body.otp)) {
    throw new KernelError(400, 'INVALID_CODE', 'اكتب الرمز المكوّن من أرقام.');
  }
  const ip = clientIp(request);
  const emailHash = hashIp(flow.email, env('AIGAS_TRIAL_IP_HASH_SECRET') || secret());
  const limit = await transaction(db => consumeDatabaseRateLimit(db, 'verify', emailHash));
  if (!limit.allowed) {
    await audit('verify', 'RATE_LIMITED', flow.email, ip);
    throw new KernelError(429, 'RATE_LIMITED', `تجاوزت محاولات التحقق. أعد المحاولة بعد ${Math.max(1, Math.ceil((limit.retryAfterSeconds || 0) / 60))} دقيقة.`);
  }
  const sessionCookies = cookieValues((request.headers.get('cookie') ?? '').split(';')
    .map(part => part.trim()).filter(part => part.startsWith('__Host-brightai-auth.')));
  let response;
  if (flow.mode === 'signup') {
    response = await provider(request, 'email-otp/verify-email', { email: flow.email, otp: body.otp }, sessionCookies);
  } else {
    response = await provider(request, 'sign-in/email-otp', { email: flow.email, otp: body.otp }, sessionCookies);
  }
  if (!response.ok) {
    await audit('verify', 'CODE_REJECTED', flow.email, ip);
    throw new KernelError(400, 'CODE_REJECTED', 'تعذر التحقق من الرمز. راجع الرمز أو اطلب رمزًا جديدًا.');
  }
  const issued = parseSetCookies(response);
  const sessionPair = cookieValues(issued).find(cookie => /^__Host-brightai-auth\.session_token=.+/.test(cookie));
  const confirmation = new Request(request.url, { headers: {
    Origin: new URL(request.url).origin,
    Cookie: sessionPair ?? '',
  } });
  const verified = sessionPair && await verifiedLabSession(confirmation);
  if (!verified || normalizeEmail(verified.user.email) !== flow.email) {
    await audit('verify', 'SESSION_UNCONFIRMED', flow.email, ip);
    throw new KernelError(503, 'TRIAL_AUTH_UNAVAILABLE', 'تعذر تأكيد جلسة الدخول. اطلب رمزًا جديدًا.');
  }
  await audit('verify', 'VERIFIED', flow.email, ip);
  const clearFlow = `${FLOW_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0`;
  return json({ success: true, verified: true }, 200, [...issued, clearFlow]);
}

export function clearChallengeCookie() {
  return `${CHALLENGE_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0`;
}
