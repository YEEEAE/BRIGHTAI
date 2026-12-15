// Private-surface cache policy at the Node entry point.
//
// Astro's Node adapter answers an unmatched path from the prerendered 404
// before `src/middleware.ts` runs, so an unmatched private path used to be
// written with no Cache-Control at all. That made a /app or /auth answer
// storable by a browser or a proxy, which contradicts the invariant that every
// private-surface response is `private, no-store` and `noindex`.
//
// This test runs the shipped entry point (`scripts/server.mjs`) with no
// database: the public entries still render and the private 404 must carry the
// policy. It also proves the fix did not over-apply: the public entries stay
// indexable and an unrelated public 404 stays out of the private policy.
//
//   npm run build
//   node --test tests/private-surface-cache.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import http from 'node:http';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const ENTRY = fileURLToPath(new URL('../dist/server/entry.mjs', import.meta.url));
const BUILT = existsSync(ENTRY);
const BUILT_REASON = 'run `npm run build` first: dist/server/entry.mjs is missing';

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitFor(base, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      await fetch(`${base}/healthz/`, { redirect: 'manual' });
      return;
    } catch {
      if (Date.now() > deadline) throw new Error(`server did not answer ${base}`);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
}

async function withServer(env, run) {
  const port = await freePort();
  const child = spawn(process.execPath, ['scripts/server.mjs'], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port), ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.resume();
  child.stderr.resume();
  const base = `http://127.0.0.1:${port}`;
  try {
    await waitFor(base);
    return await run(base);
  } finally {
    child.kill('SIGTERM');
  }
}

const get = (base, path) => fetch(base + path, { redirect: 'manual' });
const isPrivateNoStore = headers => /(?:^|,)\s*private\b/.test(headers.get('cache-control') ?? '')
  && /no-store/.test(headers.get('cache-control') ?? '');

for (const portal of ['true', undefined]) {
  const label = portal ? 'portal enabled' : 'portal disabled';
  test(`unmatched private paths are never shareable (${label})`, { skip: BUILT ? false : BUILT_REASON }, async () => {
    await withServer(portal ? { AIGAS_APP_ENABLED: 'true' } : {}, async base => {
      for (const path of ['/app/lab/firewall/deep/', '/app/unknown/', '/auth/unknown/']) {
        const response = await get(base, path);
        assert.equal(response.status, 404, `${path} should stay a real 404`);
        assert.ok(isPrivateNoStore(response.headers), `${path} must be private, no-store`);
        assert.equal(response.headers.get('cdn-cache-control'), 'no-store');
        assert.equal(response.headers.get('cloudflare-cdn-cache-control'), 'no-store');
        assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
        await response.text();
      }
    });
  });
}

test('an encoded traversal under a private surface is refused, not redirected', { skip: BUILT ? false : BUILT_REASON }, async () => {
  await withServer({}, async base => {
    // fetch() rewrites `%2e%2e` client-side, so the raw target has to be sent
    // through node:http to reproduce what a hostile client can actually transmit.
    const rawGet = (port, rawPath) => new Promise((resolve, reject) => {
      http.request({ host: '127.0.0.1', port, path: rawPath, method: 'GET', headers: { host: `127.0.0.1:${port}` } }, res => {
        res.resume();
        res.on('end', () => resolve(res));
      }).on('error', reject).end();
    });
    const port = Number(new URL(base).port);
    for (const path of ['/app/lab/%2e%2e/%2e%2e/etc/passwd', '/app/%2e%2e/%2e%2e/secret', '/auth/api/%2e%2e/x']) {
      const response = await rawGet(port, path);
      const headers = response.headers;
      assert.equal(response.statusCode, 400, `${path} must not fall through to the adapter redirect`);
      assert.match(headers['cache-control'] ?? '', /private/, `${path} must carry the private policy`);
      assert.match(headers['cache-control'] ?? '', /no-store/);
      assert.equal(headers['x-robots-tag'], 'noindex, nofollow');
    }
  });
});

test('the fix does not narrow the public surface', { skip: BUILT ? false : BUILT_REASON }, async () => {
  await withServer({}, async base => {
    for (const path of ['/app/lab/', '/app/lab/firewall/']) {
      const response = await get(base, path);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('x-robots-tag'), 'index, follow');
      assert.match(response.headers.get('cache-control') ?? '', /no-store/);
      await response.text();
    }
    const public404 = await get(base, '/definitely-not-a-page/');
    assert.equal(public404.status, 404);
    assert.ok(!isPrivateNoStore(public404.headers), 'a public 404 must not become private-only');
    await public404.text();
  });
});
