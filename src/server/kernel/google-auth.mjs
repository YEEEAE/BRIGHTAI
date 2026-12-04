import { randomUUID } from 'node:crypto';
import { authPageQuery, authDestination } from '../../shared/auth-navigation.mjs';
import { trustedApiOrigin } from '../api/origin.mjs';
import { readJsonObject } from '../api/json.mjs';
import { errorBody } from './contracts.mjs';
import { authConfig } from './auth.mjs';
import { browserCookie, clearSsoCookies, clearGoogleFlow, clearUnreplacedSessionCookies,
  googleFlowCookie as flowCookie, googleChallengeCookie as challengeCookie } from './auth-proxy.mjs';
import { isUuid } from './core.mjs';
import { env, isPortalEnabled } from './env.mjs';
import { authEvents } from './auth-events.mjs';

const callbackPath = '/auth/google/callback/';
const challengeNames = new Set(['__Secure-neon-auth.session_challenge', '__Secure-neon-auth.session_challange']);
const verifierParam = 'neon_auth_session_verifier';
const privateHeaders = { 'Cache-Control': 'private, no-store, max-age=0', 'Referrer-Policy': 'no-referrer' };
const safeValue = /^[\x21-\x7e]{1,2048}$/;
const safeCookieValue = /^[\x21\x23-\x2b\x2d-\x3a\x3c-\x5b\x5d-\x7e]{1,2048}$/;

export const googleAuthEnabled = () => env('AIGAS_GOOGLE_OAUTH_ENABLED') === 'true' && isPortalEnabled() && Boolean(authConfig());

function flowConfig(request) {
  const origin = trustedApiOrigin(request);
  return origin?.startsWith('https://') && googleAuthEnabled() ? { origin, ...authConfig() } : null;
}

const flowAttributes = '; Path=/; Secure; HttpOnly; SameSite=Lax';
function cookieValues(request, name) {
  return (request.headers.get('cookie') ?? '').split(';').map(part => part.trim())
    .filter(part => part.startsWith(name + '=')).map(part => part.slice(name.length + 1));
}
function requestHeaders(origin) {
  return new Headers({ Origin: origin, 'X-Neon-Auth-Middleware': 'true', Accept: 'application/json' });
}
function requestOptions(headers) {
  return { headers, redirect: 'manual', signal: AbortSignal.timeout(10000) };
}
function reject(code, status) {
  return Response.json(errorBody({ status, code, message: 'تعذر بدء تسجيل الدخول باستخدام Google.' }), { status, headers: privateHeaders });
}
function challengeCookies(pairs) {
  if (!pairs.length || pairs.length > challengeNames.size) return null;
  const seen = new Set();
  for (const pair of pairs) {
    const separator = pair.indexOf('=');
    const name = pair.slice(0, separator);
    if (!challengeNames.has(name) || seen.has(name) || !safeCookieValue.test(pair.slice(separator + 1))) return null;
    seen.add(name);
  }
  const header = pairs.join('; ');
  return encodeURIComponent(header).length <= 3500 ? header : null;
}
function inspectChallenge(response) {
  const candidates = response.headers.getSetCookie().map(cookie => cookie.split(';', 1)[0])
    .filter(pair => challengeNames.has(pair.split('=', 1)[0]));
  return challengeCookies(candidates);
}

function neonSocialInitUrl(value, base) {
  try {
    const expected = new URL(`${base.replace(/\/+$/, '')}/sign-in/social/init`);
    const url = new URL(value);
    const params = [...url.searchParams];
    if (url.origin !== expected.origin || url.pathname !== expected.pathname || url.username || url.password || url.hash) return null;
    if (params.length !== 1 || params[0][0] !== 'token' || !safeValue.test(params[0][1])) return null;
    return url.href;
  } catch { return null; }
}

function googleAuthorizationUrl(value, base) {
  try {
    const url = new URL(value);
    const query = url.searchParams;
    const single = key => query.getAll(key).length === 1 ? query.get(key) : null;
    return url.origin === 'https://accounts.google.com' && url.pathname === '/o/oauth2/v2/auth'
      && !url.username && !url.password && !url.hash
      && single('redirect_uri') === `${base.replace(/\/+$/, '')}/callback/google`
      && single('response_type') === 'code' && single('code_challenge_method') === 'S256'
      && /^[A-Za-z0-9_-]{43}$/.test(single('code_challenge') ?? '')
      && safeValue.test(single('state') ?? '') ? url.href : null;
  } catch { return null; }
}

export async function startGoogleAuth(request, fetchUpstream = fetch) {
  const config = flowConfig(request);
  if (!config) return reject('AUTH_SETUP_REQUIRED', 503);
  if (request.method !== 'POST' || request.headers.get('origin') !== config.origin
      || ['same-site', 'cross-site'].includes(request.headers.get('sec-fetch-site'))) {
    authEvents()('oauth.origin_denied');
    return reject('ORIGIN_REJECTED', 403);
  }
  let query;
  try {
    const body = await readJsonObject(request, 1024);
    if (Object.keys(body).length !== 1 || typeof body.destination !== 'string' || body.destination.length > 512) {
      return reject('INVALID_BODY', 400);
    }
    query = authPageQuery(new URLSearchParams(body.destination)).toString();
  } catch (error) { return reject(error.code ?? 'INVALID_BODY', error.status ?? 400); }
  const record = authEvents();
  record('google.initiated');
  try {
    const id = randomUUID();
    const callbackURL = new URL(callbackPath, config.origin);
    callbackURL.searchParams.set('flow', id);
    const headers = requestHeaders(config.origin);
    headers.set('Content-Type', 'application/json');
    // Neon owns authorization-code exchange, OAuth state and PKCE. The SDK's
    // server contract uses the challenge cookie and a one-time session verifier.
    const upstream = await fetchUpstream(`${config.base.replace(/\/+$/, '')}/sign-in/social`, {
      ...requestOptions(headers), method: 'POST',
      body: JSON.stringify({ provider: 'google', callbackURL: callbackURL.href, errorCallbackURL: callbackURL.href }),
    });
    const redirect = upstream.status === 302 || upstream.status === 303;
    const target = redirect ? upstream.headers.get('Location') : upstream.ok ? (await upstream.json())?.url : null;
    // Managed Neon may first redirect through its own social-init endpoint to
    // establish OAuth state on the provider host before sending the browser to Google.
    const url = neonSocialInitUrl(target, config.base) ?? googleAuthorizationUrl(target, config.base);
    const challenge = inspectChallenge(upstream);
    if (!url || !challenge) throw new Error('invalid provider response');
    const response = Response.json({ url }, { headers: privateHeaders });
    response.headers.append('Set-Cookie', `${flowCookie}=${encodeURIComponent(id + ':' + query)}${flowAttributes}; Max-Age=600`);
    response.headers.append('Set-Cookie', `${challengeCookie}=${encodeURIComponent(challenge)}${flowAttributes}; Max-Age=600`);
    return response;
  } catch {
    record('google.failed');
    return reject('AUTH_UNAVAILABLE', 503);
  }
}

function matchedFlow(request, params) {
  const flow = cookieValues(request, flowCookie);
  const challenge = cookieValues(request, challengeCookie);
  const id = params.get('flow');
  if (!isUuid(id) || params.getAll('flow').length !== 1 || flow.length !== 1 || challenge.length !== 1) return null;
  try {
    const saved = decodeURIComponent(flow[0]);
    if (!saved.startsWith(id + ':') || saved.length > 600) return null;
    const cookies = challengeCookies(decodeURIComponent(challenge[0]).split('; '));
    if (!cookies) return null;
    return { cookies, query: authPageQuery(new URLSearchParams(saved.slice(id.length + 1))) };
  } catch { return null; }
}

function redirectTo(path) {
  return new Response(null, { status: 303, headers: { ...privateHeaders, Location: path } });
}

export async function finishGoogleAuth(request, fetchUpstream = fetch) {
  const config = flowConfig(request);
  const params = new URL(request.url).searchParams;
  const record = authEvents();
  const flow = matchedFlow(request, params);
  function end(error, event = 'google.failed') {
    record(event);
    const query = flow?.query ?? new URLSearchParams({ mode: 'sign-in' });
    query.set('google', error);
    const response = redirectTo(`/auth/sign-up/?${query}`);
    if (flow) clearGoogleFlow(response);
    return response;
  }
  if (!config) return end('unavailable');
  if (request.method !== 'GET' || !flow) return end('invalid', 'oauth.flow_denied');
  if (params.get('error') === 'access_denied') return end('cancelled', 'google.cancelled');
  const verifier = params.get(verifierParam);
  if (params.has('error') || params.getAll(verifierParam).length !== 1 || !safeValue.test(verifier ?? '')) return end('invalid');
  try {
    const url = new URL(`${config.base.replace(/\/+$/, '')}/get-session`);
    url.searchParams.set(verifierParam, verifier);
    url.searchParams.set('disableCookieCache', 'true');
    const headers = requestHeaders(config.origin);
    // Exchange only the challenge. An existing app session cannot satisfy this callback.
    headers.set('Cookie', flow.cookies);
    const upstream = await fetchUpstream(url, requestOptions(headers));
    if (!upstream.ok) return end(upstream.status >= 500 ? 'unavailable' : 'invalid');
    const data = await upstream.json();
    if (!isUuid(data?.user?.id) || !data.session || data.user.emailVerified !== true || data.session.userId !== data.user.id) return end('invalid');
    const cookies = upstream.headers.getSetCookie().map(browserCookie).filter(Boolean);
    const tokens = cookies.filter(cookie => cookie.startsWith('__Host-brightai-auth.session_token='));
    if (tokens.length !== 1 || /^__Host-brightai-auth\.session_token=;|; max-age=0(?:;|$)/i.test(tokens[0])) return end('invalid');
    const response = redirectTo(authDestination(flow.query).path);
    clearUnreplacedSessionCookies(request, response, cookies);
    clearGoogleFlow(response);
    clearSsoCookies(response);
    for (const cookie of cookies) response.headers.append('Set-Cookie', cookie);
    record('session.established');
    record('google.succeeded');
    return response;
  } catch { return end('unavailable'); }
}
