// Start the existing same-origin Google OAuth contract. The browser posts JSON
// to /auth/google/start/ (Origin + Sec-Fetch-Site enforced by the server), then
// navigates to the provider URL. A verified app session skips Google entirely.
import { isAllowedGoogleOAuthUrl } from '../shared/google-oauth-target.mjs';

type PendingStart = { key: string; promise: Promise<void> };

// Repeated clicks share one in-flight start: the session probe and the OAuth
// initiation are never sent twice while the first navigation is pending.
let pendingStart: PendingStart | null = null;

function startKey(destination: string, destinationPath?: string): string {
  return `${destination}\n${destinationPath ?? ''}`;
}

async function startOnce(destination: string, destinationPath?: string): Promise<void> {
  if (destinationPath?.startsWith('/') && !destinationPath.startsWith('//') && !/[\\\r\n]/.test(destinationPath)) {
    try {
      const sessionResponse = await fetch('/auth/api/get-session/?disableCookieCache=true', {
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        headers: { Accept: 'application/json', 'X-Force-Fetch': 'true' },
        signal: AbortSignal.timeout(8000),
      });
      if (sessionResponse.ok) {
        const session = await sessionResponse.json().catch(() => null);
        if (session?.session && session?.user?.emailVerified === true) {
          location.assign(destinationPath);
          return;
        }
      }
    } catch {
      /* Fall through to the OAuth start endpoint. */
    }
  }
  const response = await fetch('/auth/google/start/', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ destination }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(typeof data?.message === 'string' ? data.message : 'تعذر بدء تسجيل الدخول.'), {
      code: data?.code,
      status: response.status,
    });
  }
  const { url } = data;
  // Never navigate to an arbitrary https URL supplied by a response. Only the
  // Neon Auth provider contract and Google's own OAuth endpoint are accepted.
  if (!isAllowedGoogleOAuthUrl(url)) throw new Error('تعذر بدء تسجيل الدخول.');
  location.assign(url);
}

export function startGoogleOAuth(destination: string, destinationPath?: string): Promise<void> {
  const key = startKey(destination, destinationPath);
  if (pendingStart?.key === key) return pendingStart.promise;
  const promise = startOnce(destination, destinationPath).finally(() => {
    if (pendingStart?.promise === promise) pendingStart = null;
  });
  pendingStart = { key, promise };
  return promise;
}
