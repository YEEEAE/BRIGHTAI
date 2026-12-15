import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedGoogleOAuthUrl } from '../src/shared/google-oauth-target.mjs';

const google = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
  state: 'synthetic-state',
  response_type: 'code',
  redirect_uri: 'https://ep-quiet-resonance-b4ad4356.neonauth.c-6.us-east-2.aws.neon.tech/neondb/auth/callback/google',
  code_challenge_method: 'S256',
  code_challenge: 'F'.repeat(43),
  client_id: 'synthetic.apps.googleusercontent.com',
});
const neonInit = 'https://ep-soft-firefly-bee0gzzl.neonauth.c-9.us-east-2.aws.neon.tech/neondb/auth/sign-in/social/init?token=one-time-fixture';

test('client accepts only the real Google or Neon Auth provider URL shapes', () => {
  assert.equal(isAllowedGoogleOAuthUrl(google), true);
  assert.equal(isAllowedGoogleOAuthUrl(neonInit), true);
});

test('client rejects arbitrary HTTPS and open-redirect destinations', () => {
  for (const value of [
    null, undefined, '', 42,
    'http://accounts.google.com/o/oauth2/v2/auth',
    'https://evil.example/o/oauth2/v2/auth?state=x',
    'https://accounts.google.com.evil.example/o/oauth2/v2/auth',
    'https://accounts.google.com/o/oauth2/v2/auth',
    google.replace('accounts.google.com', 'user@accounts.google.com'),
    google + '#fragment',
    google.replace('response_type=code', 'response_type=token'),
    google.replace('code_challenge_method=S256', 'code_challenge_method=plain'),
    google.replace('F'.repeat(43), 'short'),
    google.replace('redirect_uri=https%3A%2F%2F', 'redirect_uri=http%3A%2F%2F'),
    google.replace(/state=[^&]+/, 'state='),
    google + '&state=second',
    neonInit + '&token=second',
    neonInit.replace('/sign-in/social/init', '/sign-in/social'),
    neonInit.replace('/neondb/auth/sign-in/social/init', '/neondb/auth/extra/sign-in/social/init'),
    neonInit.replace('neonauth.c-9.us-east-2.aws.neon.tech', 'evil.example'),
    'https://ep-soft-firefly-bee0gzzl.neonauth.c-9.us-east-2.aws.neon.tech/neondb/auth/sign-in/social/init',
    'javascript:alert(1)',
  ]) assert.equal(isAllowedGoogleOAuthUrl(value), false, String(value));
});
