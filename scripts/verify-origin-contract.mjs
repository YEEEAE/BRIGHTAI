#!/usr/bin/env node
import process from 'node:process';
import { readFileSync } from 'node:fs';
import { COMMIT, PROBE_PATHS, canonicalOrigin, canonicalNodeService, evaluateOriginContract } from '../src/shared/origin-contract.mjs';

// Read-only preflight for "may the public domain be bound to this origin?".
//
//   node scripts/verify-origin-contract.mjs https://brightai-r51-audit.onrender.com \
//     --expect-commit=<40-char-sha> --dns-target=brightai-r51-audit.onrender.com \
//     [--expect-app=disabled|enabled|any] [--json]
//
// It sends GET/HEAD to /healthz, /readyz and /app/ with no credential, cookie or
// query string, then compares the answering service, commit and entry surface
// with render.yaml. Exit 0 means BIND_ALLOWED; every other outcome means the
// bind must not happen and names the failed reason.

const BLUEPRINT = new URL('../render.yaml', import.meta.url);
const TIMEOUT_MS = 10000;

function usage() {
  console.error('usage: node scripts/verify-origin-contract.mjs <origin-url> --expect-commit=<sha> --dns-target=<host> [--expect-app=disabled|enabled|any] [--json]');
}

const args = process.argv.slice(2);
const baseArg = args.find(argument => !argument.startsWith('--')) ?? process.env.ORIGIN_CONTRACT_BASE_URL ?? '';
const commitArg = args.find(argument => argument.startsWith('--expect-commit='))?.slice('--expect-commit='.length)
  ?? process.env.ORIGIN_CONTRACT_EXPECT_COMMIT ?? '';
const appArg = args.find(argument => argument.startsWith('--expect-app='))?.slice('--expect-app='.length) ?? 'any';
const asJson = args.includes('--json');
const dnsTargets = args
  .filter(argument => argument.startsWith('--dns-target='))
  .map(argument => argument.slice('--dns-target='.length))
  .flatMap(value => value.split(','))
  .map(value => value.trim())
  .filter(Boolean);

if (!baseArg) {
  usage();
  process.exit(2);
}
if (!['disabled', 'enabled', 'any'].includes(appArg)) {
  console.error('verify-origin-contract: --expect-app must be disabled, enabled or any');
  process.exit(2);
}
if (commitArg.trim() && !COMMIT.test(commitArg.trim().toLowerCase())) {
  console.error('verify-origin-contract: --expect-commit must be a 40-character git SHA');
  process.exit(2);
}
if (dnsTargets.length === 0) {
  console.error('verify-origin-contract: at least one --dns-target is required; a bind without the intended CNAME target is not verifiable');
  process.exit(2);
}

let base;
try {
  const parsed = new URL(baseArg);
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('protocol');
  base = parsed.origin;
} catch {
  console.error('verify-origin-contract: base URL must be an absolute http(s) URL');
  process.exit(2);
}

const blueprintText = readFileSync(BLUEPRINT, 'utf8');
const canonical = canonicalOrigin(canonicalNodeService(blueprintText));

async function request(path, method) {
  try {
    const response = await fetch(`${base}${path}`, {
      method,
      redirect: 'manual',
      headers: method === 'GET' ? { accept: 'application/json' } : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const contentType = response.headers.get('content-type') ?? '';
    const text = method === 'GET' ? await response.text() : '';
    let body = null;
    if (method === 'GET') {
      try { body = text ? JSON.parse(text) : null; } catch { body = null; }
    }
    return { status: response.status, contentType, body, location: response.headers.get('location') };
  } catch {
    // A transport failure is a failed probe, never an assumed pass.
    return { status: null, contentType: '', body: null, location: null };
  }
}

console.log(`origin contract: ${base}`);
console.log(`canonical Node origin: ${canonical.origin} (render.yaml)`);

const observed = {
  healthz: { get: await request(PROBE_PATHS.healthz[0], 'GET'), head: await request(PROBE_PATHS.healthz[1], 'HEAD') },
  readyz: { get: await request(PROBE_PATHS.readyz[0], 'GET'), head: await request(PROBE_PATHS.readyz[1], 'HEAD') },
  app: { get: await request(PROBE_PATHS.app, 'GET'), head: await request(PROBE_PATHS.app, 'HEAD') },
};

const verdict = evaluateOriginContract({
  expectedCommit: commitArg,
  canonical,
  host: new URL(base).hostname,
  observed,
  appState: appArg,
  plannedDnsTargets: dnsTargets,
  requireDns: true,
});

if (asJson) {
  // Only public identifiers are printed: service names, hosts, commits, statuses.
  console.log(JSON.stringify({ base, ...verdict, observed }, null, 2));
} else {
  for (const check of verdict.checks) {
    console.log(`${check.ok ? 'PASS' : 'FAIL'}  ${check.id}: ${check.detail}${check.ok ? '' : ` [${check.reason}]`}`);
  }
  console.log('');
  if (verdict.allowed) {
    console.log('ORIGIN_CONTRACT: BIND_ALLOWED');
  } else {
    console.log(`ORIGIN_CONTRACT: BIND_BLOCKED ${verdict.reasons.join(',')}`);
  }
}
if (!verdict.allowed) process.exitCode = 1;
