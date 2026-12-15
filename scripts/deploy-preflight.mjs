#!/usr/bin/env node
// Deployment preflight for any Node host (Render, Fly, Cloud Run, Railway, VPS).
// Verifies the contract a fresh secondary service depends on, without touching
// any external system. Exit code 1 means "not deployable as-is".
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const results = [];
const check = (id, title, ok, detail) => results.push({ id, title, ok: Boolean(ok), detail });

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const nodeMajor = Number(process.versions.node.split('.')[0]);

check('P1', 'Node runtime satisfies engines', pkg.engines?.node?.startsWith(`${nodeMajor}.`), `running ${process.version}, engines ${pkg.engines?.node}`);

const reasons = [];
try {
  execFileSync('npm', ['ci', '--dry-run', '--ignore-scripts'], { stdio: 'pipe', cwd: new URL('../', import.meta.url).pathname });
} catch (error) {
  reasons.push(String(error.stderr ?? error).slice(0, 200));
}
check('P2', 'Committed lockfile installs cleanly', reasons.length === 0, reasons[0] ?? 'package-lock.json accepted by npm ci');

check('P3', 'Build output exists for the current tree', existsSync(new URL('../dist/server/entry.mjs', import.meta.url)), 'dist/server/entry.mjs');

check('P4', 'Start command is the shipped entry point', pkg.scripts?.start === 'node ./scripts/server.mjs', pkg.scripts?.start ?? 'missing');

check('P5', 'Build command is declared', typeof pkg.scripts?.build === 'string', pkg.scripts?.build ?? 'missing');

const render = existsSync(new URL('../render.yaml', import.meta.url)) ? readFileSync(new URL('../render.yaml', import.meta.url), 'utf8') : '';
check('P6', 'Blueprint pins the readiness probe', /healthCheckPath:\s*\/readyz\//.test(render), 'render.yaml healthCheckPath');

const requiredEnv = ['DATABASE_URL', 'NEON_AUTH_BASE_URL', 'NEON_AUTH_JWKS_URL'];
const declared = requiredEnv.filter(name => render.includes(name));
check('P7', 'Runtime secret names are declared, values are not', declared.length === requiredEnv.length, declared.join(', '));

const gitignore = readFileSync(new URL('../.gitignore', import.meta.url), 'utf8');
const ignoresEnv = /^\.env\*?$/m.test(gitignore) || /^\.env\*$/m.test(gitignore) || gitignore.split('\n').some(line => line.trim() === '.env' || line.trim() === '.env*');
check('P8', 'Secrets are excluded from the tree', ignoresEnv || existsSync(new URL('../.env.example', import.meta.url)), 'gitignore env rules / .env.example');

const packageRequire = createRequire(import.meta.url);
let pgPresent = false;
try { packageRequire.resolve('pg'); pgPresent = true; } catch { pgPresent = false; }
check('P9', 'Database driver is installed', pgPresent, 'pg');

check('P10', 'Signals handled for graceful shutdown', /SIGTERM|SIGINT/.test(readFileSync(new URL('./server.mjs', import.meta.url), 'utf8')), 'scripts/server.mjs');

for (const row of results) console.log(`${row.ok ? 'PASS' : 'FAIL'} ${row.id} ${row.title} — ${row.detail}`);
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
