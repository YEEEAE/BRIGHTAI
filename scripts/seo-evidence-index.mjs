// SEO-14 — Evidence Index integrity gate.
//
// Builds and verifies `Audit/SEO-MASTER/<phase>/EVIDENCE-INDEX.json`:
//   - every deliverable and evidence file is hashed (SHA-256) and sized;
//   - every file on disk under the phase folder is covered by the index;
//   - evidence is bound to the tested HEAD and to the tested source file hashes;
//   - historically missing evidence is classified, never recreated;
//   - compiled evidence is scanned for secret-shaped values before it is tracked.
//
// Usage:
//   node scripts/seo-evidence-index.mjs --phase SEO-14 --write
//   node scripts/seo-evidence-index.mjs --phase SEO-14 --check
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCHEMA_VERSION = 2;
const INDEX_FILE = 'EVIDENCE-INDEX.json';
const RECOVERY_FILE = 'EVIDENCE-RECOVERY-REGISTER.csv';

export const SOURCE_FILES = [
  '.gitignore',
  'package.json',
  'scripts/seo-evidence-index.mjs',
  'scripts/run-with-evidence.mjs',
  'tests/evidence-index-integrity.test.mjs',
  'tests/product-search-journey.mjs',
  'tests/measurement.test.mjs',
  'tests/privacy-measurement.test.mjs',
  'public/measurement-core.mjs',
  'public/measurement.mjs',
  'src/content/product-marketing/secure-chat.md',
  'src/pages/products/secure-chat.astro',
  'src/data/paa-faqs.ts',
  'src/data/product-answer-briefs.ts',
  'src/data/knowledge-hubs.ts',
  'src/data/guide-product-links.ts',
  'src/data/resources.json',
  'src/data/page-discovery.ts',
  'src/pages/resources/[slug].astro',
  'src/pages/resources/index.astro',
  'src/pages/knowledge/protect-company-data-chatgpt.astro',
  'src/pages/knowledge/prompt-injection.astro',
  'src/pages/knowledge/ai-use-policy-employees.astro',
  'src/server/seo/page-registry.mjs',
  'src/server/secure-chat/policy.mjs',
  'src/server/secure-chat/service.mjs',
  'src/server/secure-chat/integration.mjs',
  'src/server/secure-chat/models.mjs',
  'src/server/secure-chat/requests.mjs',
  'src/server/secure-chat/context.mjs',
  'src/server/secure-chat/adapter.mjs',
  'src/server/secure-chat/review.mjs',
  'src/server/ledger/core.mjs',
  'src/server/ledger/writer.mjs',
  'src/server/ai/provider-config.mjs',
  'src/server/agents/secure-chat-agent.mjs',
  'src/server/governance/remote-synthetic-policy.mjs',
  'src/pages/governance-lab/[guide].astro',
  'src/data/lab-guides.mjs',
];

const sha256 = buffer => createHash('sha256').update(buffer).digest('hex');
const posix = value => value.split(sep).join('/');

export function phaseDir(phase = 'SEO-14') {
  return join(ROOT, 'Audit', 'SEO-MASTER', phase);
}

function walk(directory, out = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    const full = join(directory, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

export function fileRecord(filePath, base) {
  const buffer = readFileSync(filePath);
  return { file: posix(relative(base, filePath)), bytes: buffer.length, sha256: sha256(buffer) };
}

export function readCsvRows(filePath) {
  if (!existsSync(filePath)) return [];
  const text = readFileSync(filePath, 'utf8').replace(/^\uFEFF/u, '');
  const lines = text.split(/\r?\n/u).filter(line => line.trim());
  if (!lines.length) return [];
  const parseLine = line => {
    const cells = [];
    let current = '';
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const char = line[i];
      if (char === '"') {
        if (quoted && line[i + 1] === '"') { current += '"'; i += 1; }
        else quoted = !quoted;
      } else if (char === ',' && !quoted) { cells.push(current); current = ''; }
      else current += char;
    }
    cells.push(current);
    return cells.map(cell => cell.trim());
  };
  const headers = parseLine(lines[0]);
  return lines.slice(1).map(line => {
    const cells = parseLine(line);
    return Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? '']));
  });
}

function historicalMissing(phase) {
  const dir = phaseDir(phase);
  const rows = readCsvRows(join(dir, RECOVERY_FILE));
  return rows
    .filter(row => /^HISTORICAL_MISSING/iu.test(row.recovery_status ?? row.status ?? ''))
    .map(row => ({
      phase: row.phase ?? phase,
      path: row.referenced_path ?? row.path ?? '',
      status: 'HISTORICAL_MISSING',
      regenerated: false,
      reason: row.note ?? row.reason ?? '',
    }));
}

export function sourceDigests() {
  const entries = {};
  for (const relativePath of SOURCE_FILES) {
    const full = join(ROOT, relativePath);
    if (existsSync(full)) entries[relativePath] = sha256(readFileSync(full));
  }
  return entries;
}

function gitHead() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

export function buildIndex(phase = 'SEO-14') {
  const dir = phaseDir(phase);
  const all = walk(dir).filter(file => posix(relative(dir, file)) !== INDEX_FILE);
  const deliverables = [];
  const evidenceFiles = [];
  for (const file of all.sort()) {
    const record = fileRecord(file, dir);
    if (record.file.startsWith('evidence/')) evidenceFiles.push({ path: record.file, bytes: record.bytes, sha256: record.sha256 });
    else deliverables.push(record);
  }
  deliverables.sort((a, b) => a.file.localeCompare(b.file));
  evidenceFiles.sort((a, b) => a.path.localeCompare(b.path));

  let testSummary = null;
  const resultsFile = join(dir, 'REGRESSION-TEST-RESULTS.json');
  if (existsSync(resultsFile)) {
    try {
      const results = JSON.parse(readFileSync(resultsFile, 'utf8'));
      testSummary = results.summary ?? null;
    } catch { testSummary = null; }
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    phase,
    generatedAt: new Date().toISOString(),
    testedHead: gitHead(),
    workingTree: 'local-uncommitted SEO-14 changes on top of testedHead',
    policy: 'Every PASS claim in this phase references an existing, SHA-256-verified local file; external measurements marked UNKNOWN/BLOCKED are not counted as PASS; historical missing evidence is never recreated.',
    hashing: 'SHA-256 over exact file bytes',
    sourceDigests: sourceDigests(),
    counts: {
      deliverables: deliverables.length,
      evidenceFiles: evidenceFiles.length,
      historicalMissing: historicalMissing(phase).length,
    },
    testSummary,
    historicalMissing: historicalMissing(phase),
    deliverables,
    evidenceFiles,
  };
}

const SECRET_PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/u,
  /\b(?:sk|ghp|github_pat)[-_][A-Za-z0-9_-]{16,}\b/u,
  /\bBearer\s+[A-Za-z0-9._~+/-]{20,}=*/u,
  /\b(?:GROQ_API_KEY|OPENAI_API_KEY|DATABASE_URL|PGPASSWORD|AIGAS_LEDGER_SIGNING_PRIVATE_KEY)\s*[:=]\s*(?!\[REDACTED\]|REDACTED|["']?(?:$|undefined|null|synthetic|test|local|required)|["']?\$\{)[^\s"']{8,}/u,
];

export function sanitizeText(text) {
  let output = String(text ?? '');
  for (const pattern of SECRET_PATTERNS) {
    output = output.replace(new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`), match => {
      const separator = match.includes('=') ? '=' : ':';
      const name = match.split(separator)[0];
      return `${name}${separator}[REDACTED]`;
    });
  }
  return output;
}

export function scanSecrets(files) {
  const findings = [];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const pattern of SECRET_PATTERNS) {
      pattern.lastIndex = 0;
      if (pattern.test(text)) findings.push({ file, pattern: pattern.source.slice(0, 60) });
    }
  }
  return findings;
}

export function verifyIndex(phase = 'SEO-14') {
  const dir = phaseDir(phase);
  const indexPath = join(dir, INDEX_FILE);
  const errors = [];
  if (!existsSync(indexPath)) return { ok: false, errors: [`missing ${INDEX_FILE}`], checked: 0 };
  let index;
  try { index = JSON.parse(readFileSync(indexPath, 'utf8')); }
  catch (error) { return { ok: false, errors: [`invalid JSON: ${error.message}`], checked: 0 }; }

  if (index.schemaVersion !== SCHEMA_VERSION) errors.push(`schemaVersion ${index.schemaVersion} !== ${SCHEMA_VERSION}`);
  if (!/^[0-9a-f]{40}$/.test(index.testedHead ?? '')) errors.push('testedHead must be a 40-character commit SHA');
  if (!index.sourceDigests || typeof index.sourceDigests !== 'object' || Object.keys(index.sourceDigests).length === 0) errors.push('sourceDigests missing');
  if (!Array.isArray(index.deliverables) || !Array.isArray(index.evidenceFiles)) errors.push('deliverables/evidenceFiles missing');

  const listed = new Map();
  const checkRecord = (relativePath, record, expectedKey) => {
    const full = join(dir, relativePath);
    if (!existsSync(full)) { errors.push(`missing file: ${relativePath}`); return; }
    const buffer = readFileSync(full);
    if (record.bytes !== buffer.length) errors.push(`size mismatch: ${relativePath}`);
    if (record.sha256 !== sha256(buffer)) errors.push(`sha256 mismatch: ${relativePath}`);
    if (listed.has(relativePath)) errors.push(`duplicate index entry: ${relativePath}`);
    listed.set(relativePath, expectedKey);
  };
  for (const record of index.deliverables ?? []) checkRecord(record.file, record, 'deliverable');
  for (const record of index.evidenceFiles ?? []) checkRecord(record.path, record, 'evidence');

  const onDisk = walk(dir).map(file => posix(relative(dir, file))).filter(file => file !== INDEX_FILE).sort();
  for (const file of onDisk) if (!listed.has(file)) errors.push(`unindexed file: ${file}`);
  if (onDisk.length !== listed.size) errors.push(`coverage mismatch: ${onDisk.length} on disk vs ${listed.size} indexed`);

  const currentSources = sourceDigests();
  for (const [file, digest] of Object.entries(index.sourceDigests ?? {})) {
    if (currentSources[file] !== digest) errors.push(`source digest mismatch: ${file}`);
  }

  const missingRows = historicalMissing(phase);
  const keyOf = row => `${row.phase ?? phase}:${row.path}`;
  const declaredMissing = new Map((index.historicalMissing ?? []).map(row => [keyOf(row), row]));
  for (const row of missingRows) {
    if (!declaredMissing.has(keyOf(row))) errors.push(`historical missing not declared: ${keyOf(row)}`);
  }
  for (const [key, row] of declaredMissing) {
    const rowPhase = row.phase ?? phase;
    const phaseDirectory = rowPhase === phase ? dir : join(ROOT, 'Audit', 'SEO-MASTER', rowPhase);
    if (rowPhase === phase && listed.has(row.path)) errors.push(`historical missing file listed as present: ${row.path}`);
    if (existsSync(join(phaseDirectory, row.path))) errors.push(`historical missing file unexpectedly exists: ${key}`);
  }

  const secretFindings = scanSecrets(onDisk.map(file => join(dir, file)));
  for (const finding of secretFindings) errors.push(`secret-shaped value in ${finding.file}`);

  return {
    ok: errors.length === 0,
    errors,
    checked: onDisk.length,
    deliverables: index.deliverables?.length ?? 0,
    evidenceFiles: index.evidenceFiles?.length ?? 0,
    historicalMissing: index.historicalMissing?.length ?? 0,
    testSummary: index.testSummary ?? null,
  };
}

const isCli = import.meta.url === `file://${process.argv[1]}`;
if (isCli) {
  const args = process.argv.slice(2);
  const phaseIndex = args.indexOf('--phase');
  const phase = phaseIndex >= 0 ? args[phaseIndex + 1] : 'SEO-14';
  if (args.includes('--write')) {
    const index = buildIndex(phase);
    writeFileSync(join(phaseDir(phase), INDEX_FILE), JSON.stringify(index, null, 2) + '\n');
    console.log(`evidence index written: ${phase} — ${index.counts.deliverables} deliverables, ${index.counts.evidenceFiles} evidence files, ${index.counts.historicalMissing} historical missing`);
  } else {
    const result = verifyIndex(phase);
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
  }
}
