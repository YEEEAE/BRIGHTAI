import { authOperations } from '../api/routes.mjs';
import { authSessionListSchema, responseSchemas } from '../api/response-schemas.mjs';
import { errorBody } from './contracts.mjs';
import { readJsonObject, validateBody } from '../api/json.mjs';
import { authBodySchemas } from '../api/request-schemas.mjs';
import { trustedApiOrigin } from '../api/origin.mjs';
import { authConfig, beginSubjectRevocation, finishSubjectRevocation, abortSubjectRevocation } from './auth.mjs';
import { isPortalEnabled } from './env.mjs';
import { isUuid } from './core.mjs';
import { authEvents } from './auth-events.mjs';
import { providerInventory } from './provider-inventory.mjs';

const upstreamPrefix = '__Secure-neon-auth.';
const browserPrefix = '__Host-brightai-auth.';
const allowedCookie = /^(?:session_token(?:\.\d+)?|session_data(?:\.\d+)?|dont_remember)$/;
const sessionEstablishing = new Set(['sign-in/email', 'sign-in/email-otp', 'sign-up/email']);
export const googleFlowCookie = '__Host-brightai-google-flow';
export const googleChallengeCookie = '__Host-brightai-google-challenge';
const setupErrors = new Set(['INVALID_ORIGIN', 'INVALID_DOMAIN', 'EMAIL_PASSWORD_DISABLED', 'EMAIL_PASSWORD_SIGN_UP_DISABLED']);
const privateHeaders = { 'Cache-Control': 'private, no-store, max-age=0' };
const json = (body, status = 200) => Response.json(body, { status, headers: privateHeaders });
const errors = {
  AUTH_SETUP_REQUIRED: 'خدمة الحسابات غير مهيأة في هذا التشغيل.',
  AUTH_PORTAL_CLOSED: 'بوابة مساحة العمل مغلقة حاليًا.',
  AUTH_UNAVAILABLE: 'خدمة الحسابات غير متاحة مؤقتًا. حاول مرة ثانية.',
  SIGN_IN_REJECTED: 'تعذر تسجيل الدخول. راجع البيانات أو اطلب رمزًا جديدًا.',
  VERIFICATION_REJECTED: 'تعذر التحقق من الرمز. راجع الرمز أو اطلب رمزًا جديدًا.',
};
const failure = (code, status) => json(errorBody({ status, code, message: errors[code] ?? 'تعذر إكمال طلب المصادقة.', dependencyStatus: code === 'AUTH_SETUP_REQUIRED' ? 'not configured' : null }), status);

export function browserCookie(raw) {
  const [pair, ...attributes] = raw.split(';');
  if (!pair.startsWith(upstreamPrefix) || !allowedCookie.test(pair.split('=')[0].slice(upstreamPrefix.length))) return null;
  const lifetime = attributes.map(value => value.trim()).filter(value => /^(?:max-age|expires)=/i.test(value));
  return [browserPrefix + pair.slice(upstreamPrefix.length), ...lifetime, 'Path=/', 'Secure', 'HttpOnly', 'SameSite=Lax'].join('; ');
}

// A duplicated auth cookie is ambiguous: forwarding it could let one value
// establish a session while another is treated as the active one. Reject it
// instead of choosing a winner.
function forwardedCookies(request, dropSession) {
  const values = new Map();
  for (const raw of (request.headers.get('cookie') ?? '').split(';')) {
    const pair = raw.trim();
    if (!pair.startsWith(browserPrefix)) continue;
    const separator = pair.indexOf('=');
    const name = pair.slice(0, separator);
    if (!allowedCookie.test(name.slice(browserPrefix.length))) continue;
    values.set(name, [...(values.get(name) ?? []), pair.slice(separator + 1)]);
  }
  for (const [name, list] of values) if (list.length !== 1) throw Object.assign(new Error('duplicate cookie'), { code: 'INVALID_COOKIE', status: 400 });
  if (dropSession) return [];
  return [...values].map(([name, list]) => upstreamPrefix + name.slice(browserPrefix.length) + '=' + list[0]);
}

async function activeSession(config, headers, fetchUpstream) {
  if (!headers.has('Cookie')) return null;
  const url = new URL(`${config.base.replace(/\/+$/, '')}/get-session`);
  url.searchParams.set('disableCookieCache', 'true');
  const response = await fetchUpstream(url, { method: 'GET', headers, redirect: 'manual', signal: AbortSignal.timeout(5000) });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('session check failed');
  const data = await response.json();
  if (data === null || (data?.session === null && data?.user === null)) return null;
  if (!data?.session || !isUuid(data?.user?.id)) throw new Error('invalid session response');
  return data;
}

async function labSession(request, fetchUpstream) {
  const origin = trustedApiOrigin(request);
  const config = authConfig();
  if (!config || !origin) throw new Error('auth unavailable');
  let cookies;
  try {
    cookies = forwardedCookies(request, false);
  } catch (error) {
    if (error.code === 'INVALID_COOKIE') return false;
    throw error;
  }
  if (!cookies.some(pair => pair.startsWith(upstreamPrefix + 'session_token=') && pair.split('=')[1])) return false;
  const headers = new Headers({ Origin: origin, 'X-Neon-Auth-Middleware': 'true', Accept: 'application/json', Cookie: cookies.join('; ') });
  const data = await activeSession(config, headers, fetchUpstream);
  if (data && data.session.expiresAt !== undefined && !(Date.parse(data.session.expiresAt) > Date.now())) return null;
  return data && data.session.userId === data.user.id ? data : null;
}

export async function labSessionState(request, fetchUpstream = fetch) {
  const data = await labSession(request, fetchUpstream);
  if (!data) return 'guest';
  return data.user.emailVerified === true ? 'verified' : 'verify';
}

export async function hasVerifiedLabSession(request, fetchUpstream = fetch) {
  return await labSessionState(request, fetchUpstream) === 'verified';
}

export async function verifiedLabSession(request, userId) {
  const data = await labSession(request, fetch);
  return data && data.user.emailVerified === true && (!userId || data.user.id === userId)
    && typeof data.session.id === 'string' && data.session.id.length > 0
    && typeof data.session.createdAt === 'string' && Number.isFinite(Date.parse(data.session.createdAt))
    ? data : null;
}

export function clearSsoCookies(response) {
  for (const name of ['__Host-brightai-oidc-proof', '__Host-brightai-oidc-flow']) {
    response.headers.append('Set-Cookie', name + '=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0');
  }
}

export function clearGoogleFlow(response) {
  for (const name of [googleFlowCookie, googleChallengeCookie]) {
    response.headers.append('Set-Cookie', name + '=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0');
  }
}

export function clearUnreplacedSessionCookies(request, response, replacementCookies) {
  const replaced = new Set(replacementCookies.map(cookie => cookie.split('=', 1)[0]));
  for (const pair of forwardedCookies(request, false)) {
    const name = pair.split('=', 1)[0];
    if (!replaced.has(browserPrefix + name.slice(upstreamPrefix.length))) {
      response.headers.append('Set-Cookie', browserCookie(name + '=; Max-Age=0'));
    }
  }
}

export async function proxyAuth(request, path, fetchUpstream = fetch, revocations = { begin: beginSubjectRevocation, finish: finishSubjectRevocation, abort: abortSubjectRevocation }) {
  const url = new URL(request.url);
  const method = request.method;
  if (!Object.hasOwn(authOperations, path) || authOperations[path] !== method) return failure('AUTH_ROUTE_UNAVAILABLE', 404);
  if (sessionEstablishing.has(path) || path.startsWith('email-otp/')) {
    return failure('AUTH_ROUTE_UNAVAILABLE', 404);
  }
  const config = authConfig();
  if (!config) return failure('AUTH_SETUP_REQUIRED', 503);
  if (!isPortalEnabled()) return failure('AUTH_PORTAL_CLOSED', 503);

  const origin = request.headers.get('origin');
  const expectedOrigin = trustedApiOrigin(request);
  if (!expectedOrigin || (origin !== null && origin !== expectedOrigin) || ['cross-site', 'same-site'].includes(request.headers.get('sec-fetch-site'))) {
    return failure('ORIGIN_REJECTED', 403);
  }
  const headers = new Headers({ Origin: expectedOrigin, 'X-Neon-Auth-Middleware': 'true', Accept: 'application/json' });
  let cookies;
  try {
    // A new credential must not inherit a session planted before sign-in.
    const recovery = path === 'email-otp/request-password-reset' || path === 'email-otp/reset-password';
    cookies = forwardedCookies(request, recovery || sessionEstablishing.has(path));
  } catch (error) {
    return failure(error.code ?? 'INVALID_BODY', error.status ?? 400);
  }
  if (cookies.length) headers.set('Cookie', cookies.join('; '));
  const clientInfo = request.headers.get('x-neon-client-info');
  if (clientInfo) headers.set('X-Neon-Client-Info', clientInfo);

  let body;
  let payload;
  if (method === 'POST') {
    if (origin !== expectedOrigin) return failure('ORIGIN_REJECTED', 403);
    try {
      payload = validateBody(authBodySchemas[path], await readJsonObject(request, 8192));
      delete payload.callbackURL;
      body = JSON.stringify(payload);
    } catch (error) {
      return failure(error.code ?? 'INVALID_BODY', error.status ?? 400);
    }
    headers.set('Content-Type', 'application/json');
  }

  const upstreamUrl = new URL(`${config.base.replace(/\/+$/, '')}/${path}`);
  if (path === 'get-session') upstreamUrl.searchParams.set('disableCookieCache', 'true');
  if (path === 'organization/list-invitations' && url.searchParams.has('organizationId')) {
    upstreamUrl.searchParams.set('organizationId', url.searchParams.get('organizationId'));
  }

  const signOutEvent = path === 'sign-out' ? authEvents() : null;
  const credentialsEvent = sessionEstablishing.has(path) ? authEvents() : null;
  signOutEvent?.('sign_out.requested');
  credentialsEvent?.('auth.initiated');
  let signedOutUser = null;
  let revocation = null;
  let upstreamStarted = false;
  try {
    const needsCutoff = path === 'revoke-session' || path === 'revoke-other-sessions'
      || (path === 'change-password' && payload?.revokeOtherSessions === true);
    const session = (signOutEvent || needsCutoff) ? await activeSession(config, headers, fetchUpstream) : null;
    if (needsCutoff && (!session || session.session.userId !== session.user.id)) throw new Error('invalid active session');
    signedOutUser = session?.user.id ?? null;
    revocation = signedOutUser ? await revocations.begin(signedOutUser) : null;
    if (needsCutoff && !revocation) throw new Error('subject cutoff unavailable');
    let settled = false;
    const settle = async (commit, reconciledBefore = null) => {
      if (!revocation || settled) return;
      settled = true;
      if (commit) await revocations.finish(signedOutUser, revocation, reconciledBefore);
      else await revocations.abort(signedOutUser, revocation);
    };
    upstreamStarted = true;
    const upstream = await fetchUpstream(upstreamUrl, {
      method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(10000),
    });
    if (signOutEvent) {
      if (!upstream.ok && upstream.status !== 401) {
        await settle(false);
        throw new Error('sign-out rejected');
      }
      // Check the original cookie at the provider with its cache disabled.
      if (await activeSession(config, headers, fetchUpstream)) throw new Error('session still active');
      await settle(true);
      const response = json({ success: true });
      clearSsoCookies(response);
      clearGoogleFlow(response);
      for (const name of new Set(['__Secure-neon-auth.session_token', ...cookies.map(cookie => cookie.split('=')[0])])) {
        response.headers.append('Set-Cookie', browserCookie(`${name}=; Max-Age=0`));
      }
      signOutEvent('session.revoked');
      signOutEvent('sign_out.completed');
      return response;
    }
    if (upstream.status >= 500 || (upstream.status >= 300 && upstream.status < 400)) {
      credentialsEvent?.('auth.failed');
      return failure('AUTH_UNAVAILABLE', 503);
    }
    if (path === 'get-session' && upstream.status === 401) return json(null);
    if (upstream.status === 429 && path.startsWith('email-otp/')) return failure('RATE_LIMITED', 429);
    let data = await upstream.json();
    if (setupErrors.has(data?.code)) {
      if (needsCutoff) await settle(false);
      credentialsEvent?.('auth.failed');
      return failure('AUTH_SETUP_REQUIRED', 503);
    }
    if (path === 'email-otp/request-password-reset') {
      // Never disclose membership or relay recovery cookies and tokens.
      if (upstream.status === 400 && data?.code === 'USER_NOT_FOUND') return json({ success: true });
      return upstream.ok && data?.success === true ? json({ success: true }) : failure('AUTH_UNAVAILABLE', 503);
    }
    if (path === 'email-otp/reset-password') {
      if (!upstream.ok) return failure('VERIFICATION_REJECTED', 400);
      return data?.success === true ? json({ success: true }) : failure('AUTH_UNAVAILABLE', 503);
    }
    if (path === 'email-otp/send-verification-otp' || path === 'sign-up/email') {
      // The public response never confirms account creation or whether a code was sent.
      return json({ success: true });
    }
    if (!upstream.ok) {
      // A definitive provider rejection means no mutation happened, so the
      // attempt fence can be released instead of locking the account.
      if (needsCutoff) await settle(false);
      if (path === 'sign-in/email' || path === 'sign-in/email-otp') {
        credentialsEvent?.('auth.failed');
        return failure('SIGN_IN_REJECTED', 401);
      }
      if (path === 'email-otp/verify-email') return failure('VERIFICATION_REJECTED', 400);
      return failure(upstream.status === 401 ? 'UNAUTHORIZED' : 'AUTH_REQUEST_REJECTED', upstream.status);
    }
    if (path === 'list-accounts') {
      // Provider inventory only: the browser may learn which sign-in methods are
      // linked, never the provider tokens or account identifiers behind them.
      const inventory = providerInventory(data);
      if (!inventory) return failure('AUTH_UNAVAILABLE', 503);
      data = inventory;
    }
    if ((data === null && path !== 'get-session') ||
        (path === 'get-session' && data !== null && (typeof data !== 'object' || !('session' in data) || !('user' in data)))) {
      // The provider returned success; commit the cutoff even if its body is unusable.
      if (needsCutoff) await settle(true);
      return failure('AUTH_UNAVAILABLE', 503);
    }
    if (['update-user', 'change-password', 'list-sessions', 'list-accounts', 'revoke-session', 'revoke-other-sessions'].includes(path)) {
      const schema = path === 'list-sessions' ? authSessionListSchema : responseSchemas[`${method} /auth/api/${path}`];
      const parsed = schema.safeParse(data);
      if (!parsed.success) {
        if (needsCutoff) await settle(true);
        return failure('AUTH_UNAVAILABLE', 503);
      }
      data = parsed.data;
    }
    if (needsCutoff) {
      let reconciledBefore = null;
      if (path === 'revoke-other-sessions' && session.user.emailVerified === true
        && typeof session.session.id === 'string' && session.session.id.length > 0
        && typeof session.session.createdAt === 'string' && Date.parse(session.session.createdAt) <= Date.now()) {
        const survivor = await activeSession(config, headers, fetchUpstream);
        if (survivor?.user.id === signedOutUser && survivor.session.id === session.session.id
          && survivor.session.userId === signedOutUser) {
          reconciledBefore = session.session.createdAt;
        }
      }
      await settle(true, reconciledBefore);
    }
    if (data?.twoFactorRedirect) return json({ twoFactorRedirect: true });
    if (data && !Array.isArray(data) && path !== 'token') {
      delete data.token;
      if (data.session) delete data.session.token;
    }
    if (path === 'list-sessions' && url.searchParams.get('view') === 'count') {
      data = { count: data.length };
    }
    const response = json(data);
    // An SSO proof belongs to the previous sign-in. It must never follow a new
    // credential into a different session or tenant.
    if (sessionEstablishing.has(path)) {
      clearSsoCookies(response);
      clearGoogleFlow(response);
    }
    for (const raw of upstream.headers.getSetCookie()) {
      const cookie = browserCookie(raw);
      if (cookie) {
        if (credentialsEvent && cookie.startsWith(browserPrefix + 'session_token=') && !cookie.startsWith(browserPrefix + 'session_token=;')) {
          credentialsEvent('session.established');
          credentialsEvent('auth.succeeded');
        }
        response.headers.append('Set-Cookie', cookie);
      }
    }
    return response;
  } catch {
    // Before the provider call no mutation can have happened, so release the
    // fence. After it started, an unknown outcome must keep the account locked.
    if (revocation && !upstreamStarted) {
      try { await revocations.abort(signedOutUser, revocation); } catch { /* fence remains closed */ }
    }
    signOutEvent?.('sign_out.failed');
    credentialsEvent?.('auth.failed');
    return failure('AUTH_UNAVAILABLE', 503);
  }
}
