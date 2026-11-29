import { authOperations } from '../api/routes.mjs';
import { errorBody } from './contracts.mjs';
import { readJsonObject, validateBody } from '../api/json.mjs';
import { authBodySchemas } from '../api/request-schemas.mjs';
import { trustedApiOrigin } from '../api/origin.mjs';
import { authConfig, revokeSubjectTokens } from './auth.mjs';
import { isPortalEnabled } from './env.mjs';
import { isUuid } from './core.mjs';

const upstreamPrefix = '__Secure-neon-auth.';
const browserPrefix = '__Host-brightai-auth.';
const allowedCookie = /^(?:session_token(?:\.\d+)?|session_data(?:\.\d+)?|dont_remember)$/;
const sessionEstablishing = new Set(['sign-in/email', 'sign-in/email-otp', 'sign-up/email']);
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

function browserCookie(raw) {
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

async function activeSessionUser(request, config, headers, fetchUpstream) {
  if (!(request.headers.get('cookie') ?? '').includes(browserPrefix + 'session_token')) return null;
  const url = new URL(`${config.base.replace(/\/+$/, '')}/get-session`);
  url.searchParams.set('disableCookieCache', 'true');
  try {
    const response = await fetchUpstream(url, { method: 'GET', headers, redirect: 'manual', signal: AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    const data = await response.json();
    return isUuid(data?.user?.id) ? data.user.id : null;
  } catch { return null; }
}

export async function proxyAuth(request, path, fetchUpstream = fetch) {
  const url = new URL(request.url);
  const method = request.method;
  if (!Object.hasOwn(authOperations, path) || authOperations[path] !== method) return failure('AUTH_ROUTE_UNAVAILABLE', 404);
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
    cookies = forwardedCookies(request, sessionEstablishing.has(path));
  } catch (error) {
    return failure(error.code ?? 'INVALID_BODY', error.status ?? 400);
  }
  if (cookies.length) headers.set('Cookie', cookies.join('; '));
  const clientInfo = request.headers.get('x-neon-client-info');
  if (clientInfo) headers.set('X-Neon-Client-Info', clientInfo);

  let body;
  if (method === 'POST') {
    if (origin !== expectedOrigin) return failure('ORIGIN_REJECTED', 403);
    try {
      const payload = validateBody(authBodySchemas[path], await readJsonObject(request, 8192));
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

  // Record the subject before the upstream session is destroyed, so bearer
  // tokens already held by the browser stop working at the Kernel boundary.
  const signedOutUser = path === 'sign-out' ? await activeSessionUser(request, config, headers, fetchUpstream) : null;
  if (signedOutUser) revokeSubjectTokens(signedOutUser);

  try {
    const upstream = await fetchUpstream(upstreamUrl, {
      method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(10000),
    });
    if (upstream.status >= 500 || (upstream.status >= 300 && upstream.status < 400)) return failure('AUTH_UNAVAILABLE', 503);
    if (path === 'get-session' && upstream.status === 401) return json(null);
    if (path === 'sign-out' && (upstream.ok || [401, 404].includes(upstream.status))) {
      const response = json({ success: true });
      for (const name of ['__Host-brightai-oidc-proof', '__Host-brightai-oidc-flow']) {
        response.headers.append('Set-Cookie', name + '=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0');
      }
      for (const name of new Set(['__Secure-neon-auth.session_token', ...cookies.map(cookie => cookie.split('=')[0])])) {
        response.headers.append('Set-Cookie', browserCookie(`${name}=; Max-Age=0`));
      }
      return response;
    }
    const data = await upstream.json();
    if (setupErrors.has(data?.code)) return failure('AUTH_SETUP_REQUIRED', 503);
    if (path === 'email-otp/send-verification-otp' || path === 'sign-up/email') {
      // The public response never confirms account creation or whether a code was sent.
      return json({ success: true });
    }
    if (!upstream.ok) {
      if (path === 'sign-in/email' || path === 'sign-in/email-otp') return failure('SIGN_IN_REJECTED', 401);
      if (path === 'email-otp/verify-email') return failure('VERIFICATION_REJECTED', 400);
      return failure(upstream.status === 401 ? 'UNAUTHORIZED' : 'AUTH_REQUEST_REJECTED', upstream.status);
    }
    if ((data === null && path !== 'get-session') ||
        (path === 'get-session' && data !== null && (typeof data !== 'object' || !('session' in data) || !('user' in data)))) {
      return failure('AUTH_UNAVAILABLE', 503);
    }
    if (data?.twoFactorRedirect) return json({ twoFactorRedirect: true });
    if (data && !Array.isArray(data) && path !== 'token') {
      delete data.token;
      if (data.session) delete data.session.token;
    }
    const response = json(data);
    // An SSO proof belongs to the previous sign-in. It must never follow a new
    // credential into a different session or tenant.
    if (sessionEstablishing.has(path) || path === 'sign-up/email') {
      for (const name of ['__Host-brightai-oidc-proof', '__Host-brightai-oidc-flow']) {
        response.headers.append('Set-Cookie', name + '=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0');
      }
    }
    for (const raw of upstream.headers.getSetCookie()) {
      const cookie = browserCookie(raw);
      if (cookie) response.headers.append('Set-Cookie', cookie);
    }
    return response;
  } catch {
    return failure('AUTH_UNAVAILABLE', 503);
  }
}
