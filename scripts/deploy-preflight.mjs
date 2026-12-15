#!/usr/bin/env node
// Deployment preflight for any Node host (Render, Fly, Cloud Run, Railway, VPS).
// Verifies the contract a fresh secondary service depends on, without touching
// any external system. Exit code 1 means "not deployable as-is".
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

import { sourceIdentity, verifyReleaseArtifact } from './build-version.mjs';

const results = [];
const check = (id, title, ok, detail) => results.push({ id, title, ok: Boolean(ok), detail });

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));


check('P1', 'Node runtime satisfies engines', pkg.engines.node === process.versions.node, `running ${process.version}, engines ${pkg.engines?.node}`);

const reasons = [];
try {
  execFileSync('npm', ['ci', '--dry-run', '--ignore-scripts', '--no-audit'], { stdio: 'pipe', cwd: new URL('../', import.meta.url).pathname });
} catch (error) {
  reasons.push('npm ci dry run failed');
}
check('P2', 'Committed lockfile installs cleanly', reasons.length === 0, reasons[0] ?? 'package-lock.json accepted by npm ci');

check('P3', 'SSR entry exists', existsSync(new URL('../dist/server/entry.mjs', import.meta.url)), 'dist/server/entry.mjs');

check('P4', 'Start command is the shipped entry point', pkg.scripts?.start === 'node ./scripts/server.mjs', pkg.scripts?.start ?? 'missing');

check('P5', 'Build command is declared', typeof pkg.scripts?.build === 'string', pkg.scripts?.build ?? 'missing');

const render = existsSync(new URL('../render.yaml', import.meta.url)) ? readFileSync(new URL('../render.yaml', import.meta.url), 'utf8') : '';
check('P6', 'Blueprint pins the readiness probe', /healthCheckPath:\s*\/readyz\//.test(render), 'render.yaml healthCheckPath');

const requiredEnv = ['DATABASE_URL', 'NEON_AUTH_BASE_URL', 'NEON_AUTH_JWKS_URL'];
const declared = requiredEnv.filter(name => new RegExp(`^ +-[ ]+key: +${name} *\\r?\\n +sync: +false *$`, 'm').test(render));
check('P7', 'Runtime secret names are declared, values are not', declared.length === requiredEnv.length, declared.join(', '));

const gitignore = readFileSync(new URL('../.gitignore', import.meta.url), 'utf8');
const tracked = execFileSync('git', ['ls-files', '--', '.env*'], { encoding: 'utf8' }).split('\n');
check('P8', 'Root environment files excluded', /^\.env$/m.test(gitignore) && tracked.every(name => !name || name === '.env.example'), 'root .env files');

const packageRequire = createRequire(import.meta.url);
let pgPresent = false;
try { packageRequire.resolve('pg'); pgPresent = true; } catch { pgPresent = false; }
check('P9', 'Database driver is installed', pgPresent, 'pg');

check('P10', 'Signals handled for graceful shutdown', /'SIGTERM', 'SIGINT'/.test(readFileSync(new URL('./server.mjs', import.meta.url), 'utf8')), 'scripts/server.mjs');

let verified = false;
try {
  const source = sourceIdentity(true);
  verifyReleaseArtifact();
  verified = source.clean;
} catch {
  // Never log configuration values or a raw exception from a failed build.
}
check('P11', 'Clean pinned source and verified artifact', verified, 'requires clean checkout and matching release build');

for (const row of results) console.log(`${row.ok ? 'PASS' : 'FAIL'} ${row.id} ${row.title} — ${row.detail}`);
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
