// Index the final local artifacts of a manifest-backed SEO phase, or verify a
// historical snapshot against the Git tree that actually contains its sources.
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PHASE = /^SEO-\d{2,}(?:\.\d+)?$/u;
const COMMIT = /^[a-f0-9]{40}$/u;
const INDEX = 'EVIDENCE-INDEX.json';
const AUDIT = 'Audit/SEO-MASTER';
const MANIFESTS = 'scripts/seo-evidence-manifests';
const hash = input => createHash('sha256').update(input).digest('hex');
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function phaseDir(phase, root = ROOT) {
  if (typeof phase !== 'string' || !PHASE.test(phase)) throw new Error('Invalid SEO phase');
  return join(root, AUDIT, phase);
}

export function isRelativeFile(path) {
  return typeof path === 'string' && path.length > 0 && path.split('/').every(part =>
    part && part !== '.' && part !== '..' && !/[:\\\p{Cc}]/u.test(part));
}

// Check every component, not only the leaf, so symlinks cannot escape the scope.
export function checkedPath(root, path, kind = 'file', { allowMissing = false } = {}) {
  if (!isRelativeFile(path)) throw new Error('Invalid relative path');
  const parts = path.split('/');
  let cursor = root;
  for (const [i, part] of parts.entries()) {
    cursor = join(cursor, part);
    const stat = lstatSync(cursor, { throwIfNoEntry: false });
    if (!stat && allowMissing) return join(root, path);
    if (!stat) throw new Error(`Missing ${path}`);
    if (stat.isSymbolicLink()) throw new Error(`Unexpected symlink: ${path}`);
    const wantsDirectory = i < parts.length - 1 || kind === 'directory';
    if (wantsDirectory ? !stat.isDirectory() : !stat.isFile()) throw new Error(`Unexpected file type: ${path}`);
  }
  return cursor;
}

function parseJson(bytes, name) {
  try { return JSON.parse(bytes); }
  catch { throw new Error(`Invalid JSON: ${name}`); }
}

function validateList(list, test, name) {
  if (!Array.isArray(list) || !list.length || new Set(list).size !== list.length || !list.every(test)) {
    throw new Error(`Invalid manifest ${name}: expected unique relative paths`);
  }
}

export function loadManifest(phase, root = ROOT) {
  phaseDir(phase, root);
  const path = `${MANIFESTS}/${phase}.json`;
  const bytes = readFileSync(checkedPath(root, path));
  const manifest = parseJson(bytes, 'phase manifest');
  if (!object(manifest) || manifest.schemaVersion !== 1 || manifest.phase !== phase) throw new Error('Invalid manifest identity');
  const allowed = ['schemaVersion', 'phase', 'mode'];
  if (manifest.mode === 'historical') {
    allowed.push('snapshotCommit');
    if (!COMMIT.test(manifest.snapshotCommit)) throw new Error('Invalid manifest snapshotCommit');
  } else if (manifest.mode === 'current') {
    allowed.push('sourceFiles', 'requiredArtifacts', 'testResults');
    validateList(manifest.sourceFiles, file => isRelativeFile(file) && !file.startsWith(`${AUDIT}/${phase}/`)
      && file !== path && !/(^|\/)\.(?:git|env)(?:[./]|$)/u.test(file), 'sourceFiles');
    validateList(manifest.requiredArtifacts, file => isRelativeFile(file) && file !== INDEX, 'requiredArtifacts');
    if (manifest.testResults !== null && (!manifest.requiredArtifacts.includes(manifest.testResults)
      || !manifest.testResults.endsWith('.json'))) throw new Error('Invalid manifest testResults');
  } else throw new Error('Invalid manifest mode');
  if (Object.keys(manifest).some(key => !allowed.includes(key))) throw new Error('Unexpected phase manifest field');
  return { ...manifest, digest: hash(bytes) };
}

function walk(directory, prefix = '') {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = prefix + entry.name;
    if (!isRelativeFile(path)) throw new Error('Unsupported artifact filename');
    if (entry.isSymbolicLink()) throw new Error(`Unexpected symlink: ${path}`);
    if (entry.isDirectory()) return walk(join(directory, entry.name), `${path}/`);
    if (!entry.isFile()) throw new Error(`Unexpected file type: ${path}`);
    return entry.name === '.DS_Store' || path === INDEX ? [] : [path];
  });
}

function collect(dir) {
  const artifacts = walk(dir).sort((a, b) => a.localeCompare(b));
  const deliverables = [];
  const evidenceFiles = [];
  for (const path of artifacts) {
    const bytes = readFileSync(join(dir, path));
    const digest = { bytes: bytes.length, sha256: hash(bytes) };
    if (path.startsWith('evidence/')) evidenceFiles.push({ path, ...digest });
    else deliverables.push({ file: path, ...digest });
  }
  return { artifacts, deliverables, evidenceFiles };
}

function git(root, args) {
  try { return execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch { throw new Error('Could not read Git provenance'); }
}

// Remove the entire secret match (no match text is used in redaction output).
const patterns = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/gu,
  /\b(?:authorization|proxy-authorization|set-cookie|cookie)[ \t]*[:=][ \t]*(?![ \t]*(?:(?:Bearer|Basic)[ \t]+)?\[REDACTED\][ \t]*(?:\r?$|\n))\S[^\r\n]*/giu,
  /\b(?:sk|gsk|ghp|gho|ghu|ghs|ghr|github_pat)[-_][A-Za-z0-9_-]{16,}\b/gu,
  /\b(?:Bearer|Basic)[ \t]+[A-Za-z0-9._~+/-]{12,}=*/giu,
  /\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/gu,
  /\b(?:https?|postgres(?:ql)?|mysql|mongodb(?:\+srv)?|rediss?|amqps?):\/\/[^/\s"'<>@]+:[^/\s"'<>@]+@/giu,
  /\b(?:[\w-]*(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|private[_-]?key)|database_url|authorization|set-cookie|cookie)\b["']?[ \t]*[:=][ \t]*(?![ \t]*["']?(?:(?:Bearer|Basic)[ \t]+)?(?:\[REDACTED\]|REDACTED\b|null\b|undefined\b|\$\{))(?:"[^"\r\n]+"|'[^'\r\n]+'|[^\s"',;&<>]+)(?<![:=])/giu,
];

const stripControls = text => String(text ?? '')
  .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-?]*[ -/]*[@-~]/gu, '')
  .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/gu, '');

export function sanitizeText(text, exactValues = []) {
  let result = stripControls(text);
  for (const value of exactValues) {
    if (value) result = result.replaceAll(value, '[REDACTED]');
  }
  for (const pattern of patterns) result = result.replace(pattern, '[REDACTED]');
  return result;
}

export function scanSecrets(files) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  return files.flatMap(file => {
    const bytes = readFileSync(file);
    let text;
    try { text = decoder.decode(bytes); }
    catch {
      return /\.(?:log|txt|csv|jsonl?|md|html?|[cm]?js|ts|ya?ml|xml|svg)$/iu.test(file) ? [{ file }] : [];
    }
    const normalized = stripControls(text);
    return patterns.some(pattern => normalized.search(pattern) >= 0) ? [{ file }] : [];
  });
}

function currentIndex(phase, root, manifest, dir) {
  const { artifacts, deliverables, evidenceFiles } = collect(dir);
  for (const file of manifest.requiredArtifacts) {
    if (!artifacts.includes(file)) throw new Error(`Missing required artifact: ${file}`);
  }
  const findings = scanSecrets(artifacts.map(file => join(dir, file)));
  if (findings.length) throw new Error(`Secret-shaped or undecodable text in ${findings.length} artifact(s)`);
  const testSummary = manifest.testResults === null ? null :
    parseJson(readFileSync(join(dir, manifest.testResults)), 'test results')?.summary;
  if (manifest.testResults !== null && !object(testSummary)) throw new Error('Test results summary must be an object');
  const sourceDigests = Object.fromEntries(manifest.sourceFiles.map(file => [
    file, hash(readFileSync(checkedPath(root, file))),
  ]));
  const testedHead = git(root, ['rev-parse', 'HEAD']).toString().trim();
  if (!COMMIT.test(testedHead)) throw new Error('Invalid Git HEAD');
  return {
    schemaVersion: 3, phase, mode: 'current', manifestSha256: manifest.digest,
    generatedAt: new Date().toISOString(), testedHead, sourceDigests,
    counts: { deliverables: deliverables.length, evidenceFiles: evidenceFiles.length },
    testSummary, deliverables, evidenceFiles,
  };
}

function checkHistorical(phase, root, manifest, dir, bytes) {
  const { snapshotCommit } = manifest;
  const archived = file => git(root, ['show', `${snapshotCommit}:${file}`]);
  if (!bytes.equals(archived(`${AUDIT}/${phase}/${INDEX}`))) throw new Error('Historical index differs from archived index');
  const index = parseJson(bytes, INDEX);
  if (index.schemaVersion !== 2 || index.phase !== phase || !COMMIT.test(index.testedHead)) throw new Error('Invalid historical index identity');
  const { artifacts, deliverables, evidenceFiles } = collect(dir);
  const errors = [];
  if (!isDeepStrictEqual(deliverables, index.deliverables)) errors.push('Historical deliverables coverage or digest mismatch');
  if (!isDeepStrictEqual(evidenceFiles, index.evidenceFiles)) errors.push('Historical evidence coverage or digest mismatch');
  for (const [file, digest] of Object.entries(index.sourceDigests)) {
    if (!isRelativeFile(file) || hash(archived(file)) !== digest) errors.push(`Historical source digest mismatch: ${file}`);
  }
  return {
    ok: errors.length === 0, errors, mode: 'historical', sourceBinding: 'archived-git-tree',
    snapshotCommit, checked: artifacts.length, deliverables: deliverables.length, evidenceFiles: evidenceFiles.length,
    historicalMissing: index.historicalMissing.length, testSummary: index.testSummary,
  };
}

export function writeIndex(phase, root = ROOT) {
  const manifest = loadManifest(phase, root);
  if (manifest.mode !== 'current') throw new Error('Historical phase is read-only');
  const dir = checkedPath(root, `${AUDIT}/${phase}`, 'directory');
  const target = checkedPath(root, `${AUDIT}/${phase}/${INDEX}`, 'file', { allowMissing: true });
  const index = currentIndex(phase, root, manifest, dir);
  const staging = join(dir, `.index-${randomUUID()}`);
  try {
    writeFileSync(staging, JSON.stringify(index, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    renameSync(staging, target);
  } finally { rmSync(staging, { force: true }); }
  return index;
}

export function verifyIndex(phase, root = ROOT) {
  try {
    const manifest = loadManifest(phase, root);
    const dir = checkedPath(root, `${AUDIT}/${phase}`, 'directory');
    const bytes = readFileSync(checkedPath(root, `${AUDIT}/${phase}/${INDEX}`));
    if (manifest.mode === 'historical') return checkHistorical(phase, root, manifest, dir, bytes);
    const index = parseJson(bytes, INDEX);
    const fresh = currentIndex(phase, root, manifest, dir);
    if (!object(index)) throw new Error('Index must be an object');
    const errors = [];
    if (Object.keys(index).some(key => !Object.hasOwn(fresh, key))) errors.push('Unexpected index field');
    if (typeof index.generatedAt !== 'string' || !Number.isFinite(Date.parse(index.generatedAt))
      || new Date(index.generatedAt).toISOString() !== index.generatedAt) errors.push('Invalid generatedAt');
    for (const key of Object.keys(fresh).filter(key => key !== 'generatedAt')) {
      if (!isDeepStrictEqual(fresh[key], index[key])) errors.push(`${key === 'sourceDigests' ? 'source digest' : key} mismatch`);
    }
    return { ok: errors.length === 0, errors, mode: 'current', ...fresh.counts, checked: fresh.deliverables.length + fresh.evidenceFiles.length };
  } catch (error) {
    return { ok: false, errors: [sanitizeText(error.message)], checked: 0 };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { values } = parseArgs({ options: {
      phase: { type: 'string' }, write: { type: 'boolean' }, check: { type: 'boolean' },
    } });
    if (!values.phase || Boolean(values.write) === Boolean(values.check)) {
      throw new Error('Usage: node scripts/seo-evidence-index.mjs --phase SEO-NN (--write | --check)');
    }
    const result = values.write ? { ok: true, ...writeIndex(values.phase).counts } : verifyIndex(values.phase);
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    console.error(error.name === 'TypeError' ? 'Invalid evidence index arguments' : sanitizeText(error.message));
    process.exitCode = 1;
  }
}
