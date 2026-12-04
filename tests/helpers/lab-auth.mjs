import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Disposable provider for browser suites exercising lab UI after authentication.
export async function startLabAuthFixture() {
  const dir = await mkdtemp(join(tmpdir(), 'brightai-lab-auth-'));
  const cert = join(dir, 'cert.pem');
  const key = join(dir, 'key.pem');
  const userId = randomUUID();
  const sessionId = randomUUID();
  const token = randomUUID();
  execFileSync('openssl', ['req', '-x509', '-nodes', '-newkey', 'rsa:2048', '-days', '1',
    '-keyout', key, '-out', cert, '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { stdio: 'ignore' });
  const upstream = createServer({ key: await readFile(key), cert: await readFile(cert) }, (request, response) => {
    const path = new URL(request.url, 'https://127.0.0.1');
    if (path.pathname !== '/auth/get-session' || path.searchParams.get('disableCookieCache') !== 'true') {
      response.writeHead(404, { 'Content-Type': 'application/json' }).end('{}');
      return;
    }
    const valid = request.headers.cookie?.split(';').some(pair => pair.trim() === `__Secure-neon-auth.session_token=${token}`);
    const session = valid ? {
      user: { id: userId, name: 'Lab test', email: 'lab@example.test', emailVerified: true },
      session: { id: sessionId, userId, expiresAt: new Date(Date.now() + 600000) },
    } : null;
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(session));
  }).listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  const base = `https://127.0.0.1:${upstream.address().port}/auth`;
  return {
    env: { AIGAS_APP_ENABLED: 'true', NODE_EXTRA_CA_CERTS: cert, NEON_AUTH_BASE_URL: base, NEON_AUTH_JWKS_URL: `${base}/jwks` },
    async signIn(context, origin) {
      await context.addCookies([{ name: '__Host-brightai-auth.session_token', value: token,
        url: `https://${new URL(origin).host}/`, secure: true, httpOnly: true, sameSite: 'Lax' }]);
    },
    async close() {
      await new Promise(resolve => upstream.close(resolve));
      await rm(dir, { recursive: true, force: true });
    },
  };
}
