// Browser-side defense in depth for the provider URLs returned by the server.
// The server already validates the upstream response against NEON_AUTH_BASE_URL;
// the client still refuses anything outside the two real Neon Auth provider
// shapes instead of trusting any `https://` destination:
//   1. Neon managed social-init endpoint (Neon owns OAuth state + PKCE).
//   2. Google's authorization endpoint with a loopback-free HTTPS redirect,
//      authorization code and PKCE S256 challenge.
const GOOGLE_AUTHORIZE_ORIGIN = 'https://accounts.google.com';
const GOOGLE_AUTHORIZE_PATH = '/o/oauth2/v2/auth';
const NEON_SOCIAL_INIT_PATH = /^(?:\/[A-Za-z0-9._-]{1,63}){1,2}\/sign-in\/social\/init$/;
const NEON_AUTH_HOST = /^ep-[a-z0-9-]+\.neonauth\.(?:[a-z0-9-]+\.)*aws\.neon\.tech$/i;
const SAFE_VALUE = /^[\x21-\x7e]{1,2048}$/;

function singleParam(url, key) {
  return url.searchParams.getAll(key).length === 1 ? url.searchParams.get(key) : null;
}

export function isAllowedGoogleOAuthUrl(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return false;
  let url;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) return false;

  if (url.origin === GOOGLE_AUTHORIZE_ORIGIN) {
    if (url.pathname !== GOOGLE_AUTHORIZE_PATH) return false;
    const redirect = singleParam(url, 'redirect_uri');
    if (!redirect) return false;
    try {
      const callback = new URL(redirect);
      if (callback.protocol !== 'https:' || callback.username || callback.password || callback.hash) return false;
    } catch { return false; }
    return singleParam(url, 'response_type') === 'code'
      && singleParam(url, 'code_challenge_method') === 'S256'
      && /^[A-Za-z0-9_-]{43}$/.test(singleParam(url, 'code_challenge') ?? '')
      && SAFE_VALUE.test(singleParam(url, 'state') ?? '');
  }

  if (NEON_AUTH_HOST.test(url.hostname) && NEON_SOCIAL_INIT_PATH.test(url.pathname)) {
    if ([...url.searchParams].length !== 1) return false;
    const token = singleParam(url, 'token');
    return typeof token === 'string' && SAFE_VALUE.test(token);
  }

  return false;
}
