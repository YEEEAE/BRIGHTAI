#!/usr/bin/env node
// T19 — offline CycloneDX SBOM and lockfile policy check.
//
// Reads package-lock.json from disk only: no registry call, no install, no
// network, no secret. The output is deterministic by default (no timestamp) so a
// regeneration can be compared byte for byte and a changed SBOM means changed
// dependencies rather than a changed clock.
//
//   node scripts/sbom.mjs                 # print the SBOM
//   node scripts/sbom.mjs --out <path>    # write the SBOM
//   node scripts/sbom.mjs --check         # fail on a lockfile policy violation
//   node scripts/sbom.mjs --out <path> --timestamp
//
// Exit codes: 0 success, 1 policy violation or invalid lockfile, 2 usage error.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SBOM_SPEC_VERSION = '1.5';
const REGISTRY = 'registry.npmjs.org';
const VIOLATION_LIMIT = 50;

export function lockfileViolations(lock) {
  const violations = [];
  if (!lock || typeof lock !== 'object' || !lock.packages || typeof lock.packages !== 'object') {
    return ['LOCKFILE_UNREADABLE'];
  }
  if (lock.lockfileVersion !== 3) violations.push(`LOCKFILE_VERSION:${lock.lockfileVersion}`);
  for (const [key, entry] of Object.entries(lock.packages)) {
    if (!key) continue; // the root project entry carries no resolved artefact
    if (!entry || typeof entry !== 'object') { violations.push(`ENTRY_SHAPE:${key}`); continue; }
    if (entry.link === true) continue; // local workspace link, resolved by path
    if (typeof entry.version !== 'string' || !entry.version) violations.push(`VERSION:${key}`);
    if (entry.resolved !== undefined) {
      let url;
      try { url = new URL(entry.resolved); } catch { url = null; }
      if (!url) violations.push(`RESOLVED_UNPARSEABLE:${key}`);
      else if (url.protocol !== 'https:') violations.push(`RESOLVED_INSECURE:${key}`);
      else if (url.hostname !== REGISTRY) violations.push(`RESOLVED_FOREIGN_HOST:${key}`);
      else if (url.username || url.password) violations.push(`RESOLVED_CREDENTIALS:${key}`);
    } else if (entry.integrity === undefined) {
      violations.push(`RESOLVED_MISSING:${key}`);
    }
    if (entry.integrity !== undefined && !/^sha512-[A-Za-z0-9+/]+={0,2}$/.test(entry.integrity)) {
      violations.push(`INTEGRITY_WEAK:${key}`);
    }
    if (entry.integrity === undefined && entry.link !== true) violations.push(`INTEGRITY_MISSING:${key}`);
  }
  return violations;
}

function hexDigest(integrity) {
  const match = /^sha512-([A-Za-z0-9+/]+={0,2})$/.exec(integrity ?? '');
  if (!match) return null;
  try { return Buffer.from(match[1], 'base64').toString('hex'); } catch { return null; }
}

function componentOf(key, entry) {
  const name = key.replace(/^node_modules\//, '').replace(/\/node_modules\//g, ' > ');
  const version = typeof entry.version === 'string' ? entry.version : '0.0.0';
  const digest = hexDigest(entry.integrity);
  const license = typeof entry.license === 'string' ? { license: { id: entry.license } }
    : entry.license && typeof entry.license === 'object' && entry.license.type ? { license: { name: entry.license.type } } : {};
  return {
    type: 'library',
    'bom-ref': `pkg:npm/${name}@${version}`,
    name,
    version,
    scope: entry.dev === true ? 'excluded' : entry.optional === true ? 'optional' : 'required',
    purl: `pkg:npm/${name}@${version}`,
    ...(digest ? { hashes: [{ alg: 'SHA-512', content: digest }] } : {}),
    ...license,
    properties: [
      { name: 'aigas:lock-path', value: key },
      ...(entry.integrity ? [{ name: 'aigas:integrity', value: entry.integrity }] : []),
    ],
  };
}

export function buildSbom(lock, { timestamp = null } = {}) {
  if (!lock || lock.lockfileVersion !== 3 || typeof lock.packages !== 'object') {
    throw new Error('LOCKFILE_UNREADABLE');
  }
  const components = Object.entries(lock.packages)
    .filter(([key, entry]) => key && entry && typeof entry === 'object')
    .map(([key, entry]) => componentOf(key, entry))
    .sort((a, b) => a.purl.localeCompare(b.purl));
  const seen = new Set();
  for (const component of components) seen.add(component.purl);
  if (seen.size !== components.length) throw new Error('DUPLICATE_COMPONENT');
  return {
    bomFormat: 'CycloneDX',
    specVersion: SBOM_SPEC_VERSION,
    version: 1,
    metadata: {
      ...(timestamp ? { timestamp } : {}),
      tools: { components: [{ type: 'application', name: 'aigas-sbom', version: '1.0.0' }] },
      component: { type: 'application', name: lock.name ?? 'brightai-monorepo', version: lock.version ?? '0.0.0' },
    },
    components,
  };
}

function main(argv) {
  const outIndex = argv.indexOf('--out');
  const out = outIndex >= 0 ? argv[outIndex + 1] : null;
  if (outIndex >= 0 && !out) return 2;
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  let lock;
  try { lock = JSON.parse(readFileSync(resolve(root, 'package-lock.json'), 'utf8')); } catch { lock = null; }
  const violations = lockfileViolations(lock);
  if (argv.includes('--check')) {
    if (violations.length) {
      process.stderr.write(`${JSON.stringify({ check: 'lockfile', result: 'FAIL', count: violations.length,
        violations: violations.slice(0, VIOLATION_LIMIT) })}\n`);
      return 1;
    }
    process.stderr.write(`${JSON.stringify({ check: 'lockfile', result: 'PASS', packages: Object.keys(lock.packages).length - 1 })}\n`);
    return 0;
  }
  if (violations.length) {
    process.stderr.write(`${JSON.stringify({ check: 'lockfile', result: 'FAIL', count: violations.length,
      violations: violations.slice(0, VIOLATION_LIMIT) })}\n`);
    return 1;
  }
  let sbom;
  try { sbom = buildSbom(lock, { timestamp: argv.includes('--timestamp') ? new Date().toISOString() : null }); }
  catch (error) { process.stderr.write(`${JSON.stringify({ sbom: 'FAIL', reason: error.message })}\n`); return 1; }
  const text = JSON.stringify(sbom, null, 2) + '\n';
  if (!out) { process.stdout.write(text); return 0; }
  const target = resolve(root, out);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
  process.stderr.write(`${JSON.stringify({ sbom: 'WROTE', path: out, components: sbom.components.length })}\n`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // A closed pipe (`| head`) is not a failure of the SBOM.
  process.stdout.on('error', error => { if (error.code === 'EPIPE') process.exit(0); throw error; });
  process.exitCode = main(process.argv.slice(2));
}
