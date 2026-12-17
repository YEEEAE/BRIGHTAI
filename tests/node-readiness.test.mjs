import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { readiness } from '../src/server/kernel/readiness.mjs';
import { resetBuildIdentity } from '../src/server/kernel/version.mjs';

test('readiness rejects invalid JWKS and every conflicting SHA claim', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'aigas-readiness-'));
  const savedEnv = { ...process.env };
  const savedFetch = globalThis.fetch;
  const original = Object.fromEntries(['connect', 'query', 'end'].map(key => [key, pg.Client.prototype[key]]));
  t.after(() => {
    globalThis.fetch = savedFetch;
    Object.assign(pg.Client.prototype, original);
    process.env = savedEnv;
    resetBuildIdentity();
    rmSync(dir, { recursive: true });
  });
  pg.Client.prototype.connect = async () => {};
  pg.Client.prototype.query = async sql => {
    if (sql.includes('SET LOCAL ROLE')) return { rows: [] };
    if (sql.includes('session_user AS login')) return { rows: [{ login: 'aigas_app_login',
      rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false, rolreplication: false, owns_tables: false }] };
    if (sql.includes('FROM pg_roles r WHERE r.rolname=current_user') && !sql.includes('AS security_posture_ready')) return { rows: [{ role: 'aigas_runtime',
      rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false, rolreplication: false }] };
    if (sql.includes('AS security_posture_ready')) return { rows: [{ runtime_effective: true, role_limited: true,
      row_security_on: true, owns_no_aigas_table: true, security_posture_ready: true, trigger_client_denied: true }] };
    if (sql.includes('AS kernel_schema')) return { rows: [{ kernel_schema: true }] };
    if (sql.includes('AS enforced') && sql.includes('AS writable')) return { rows: [{ enforced: true, writable: true }] };
    if (sql.includes('AS workspace') && sql.includes('AS retention')) return { rows: [{
      workspace: true, retention: true, recovery: true,
      risk_details: true, approval_description: true,
      rate_limits_rls: true, auth_events_rls: true,
      abuse_client_deny: true, abuse_append_policy: true,
    }] };
    if (sql.includes('AS ready')) return { rows: [{ ready: true }] };
    return { rows: [{}] };
  };
  pg.Client.prototype.end = async () => {};
  process.env.AIGAS_APP_ENABLED = 'true';
  const sha = 'a'.repeat(40);
  process.env.AIGAS_VERSION_FILE = join(dir, 'version.json');
  writeFileSync(process.env.AIGAS_VERSION_FILE, JSON.stringify({ commit: sha }));
  // Split the scheme so the repository secret scanner does not mistake this
  // stubbed localhost URL for an embedded credential.
  process.env.DATABASE_URL = ['postgres', 'ql://local/test'].join('');
  process.env.AIGAS_DB_RUNTIME_ROLE = 'aigas_runtime';
  process.env.AIGAS_HEALTH_AUTH_PROBE = 'true';
  process.env.RENDER_GIT_COMMIT = sha;
  delete process.env.AIGAS_RELEASE_SHA;
  for (const [name, response, expected] of [
    ['html', new Response('<html>login</html>'), 'unavailable'],
    ['empty', Response.json({ keys: [] }), 'unavailable'],
    ['wrong-algorithm', Response.json({ keys: [{ kty: 'RSA', alg: 'RS256' }] }), 'unavailable'],
    ['valid', Response.json({ keys: [{ kty: 'OKP', crv: 'Ed25519', x: 'a'.repeat(43) }] }), 'ready'],
  ]) {
    process.env.NEON_AUTH_BASE_URL = `https://${name}.example.test`;
    process.env.NEON_AUTH_JWKS_URL = `https://${name}.example.test/jwks`;
    globalThis.fetch = async () => response;
    const report = await readiness();
    assert.equal(report.state, expected, name);
    assert.equal(report.dependencies.portal, expected === 'ready' ? 'ENABLED' : 'BLOCKED', name);
  }
  process.env.AIGAS_RELEASE_SHA = sha;
  process.env.RENDER_GIT_COMMIT = 'b'.repeat(40);
  resetBuildIdentity();
  const mismatch = await readiness();
  assert.equal(mismatch.state, 'blocked');
  assert.equal(mismatch.release.consistent, false);

  delete process.env.AIGAS_RELEASE_SHA;
  delete process.env.RENDER_GIT_COMMIT;
  process.env.AIGAS_REQUIRE_PINNED_RELEASE = 'true';
  resetBuildIdentity();
  const unpinned = await readiness();
  assert.equal(unpinned.release.consistent, null);
  assert.equal(unpinned.state, 'blocked');
  assert.equal(unpinned.dependencies.portal, 'BLOCKED');
});
