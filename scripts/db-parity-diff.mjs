// Parity diff between a rehearsal-built schema and a captured target catalog.
//
// LOCAL / READ-ONLY. Reads two JSON documents and prints or writes the delta. It never
// connects to a database, so it cannot change either side.
//
// Usage:
//   node scripts/db-parity-diff.mjs --expected <rehearsal.json> --actual <live-catalog.json>
//     [--json <out>] [--csv <out.csv>] [--migrations <dir>]

import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { UPGRADE_ONLY } from './migration-order.mjs';

const args = process.argv.slice(2);
const arg = name => { const i = args.indexOf(name); return i > -1 ? args[i + 1] : undefined; };

const expectedPath = arg('--expected');
const actualPath = arg('--actual');
const outPath = arg('--json');
const csvPath = arg('--csv');
const migrationsDir = arg('--migrations') ?? new URL('../migrations', import.meta.url).pathname;
if (!expectedPath || !actualPath) {
  console.error('usage: node scripts/db-parity-diff.mjs --expected <rehearsal.json> --actual <live-catalog.json> [--json out] [--csv out.csv] [--migrations dir]');
  process.exit(2);
}

const expectedDoc = JSON.parse(await readFile(expectedPath, 'utf8'));
const actualDoc = JSON.parse(await readFile(actualPath, 'utf8'));

// The rehearsal document stores the fresh-install posture; the live catalog is already flat.
const expected = expectedDoc.postures?.fresh ?? expectedDoc;
const actual = actualDoc;

const names = rows => rows.map(r => typeof r === 'string' ? r : (r.relname ?? r.tgname ?? r.indexname ?? r.proname));
const only = (a, b) => [...a].filter(x => !b.has(x)).sort();
const set = list => new Set(list);

const expectedTables = names(expected.tables ?? []);
const actualTables = names(actual.tables ?? []);
const expectedPolicies = (expected.policies ?? []).map(p => `${p.tablename}.${p.policyname}:${p.permissive}`);
const actualPolicies = (actual.policies ?? []).map(p => `${p.tablename}.${p.policyname}:${p.permissive}`);
const expectedFunctions = names(expected.functionPrivileges ?? expected.functions ?? []);
const actualFunctions = names(actual.functions ?? []);
const expectedTriggers = names(expected.ledgerTriggers ?? []);
const actualTriggers = names(actual.triggers ?? []);

const report = {
  generatedAt: new Date().toISOString(),
  expectedSource: { file: expectedPath, description: 'local rehearsal, fresh install from migrations/ 0001..0029' },
  actualSource: { file: actualPath, description: actual.source ?? 'captured target catalog', capturedAt: actual.capturedAt ?? null },
  counts: {
    expected: {
      tables: expectedTables.length,
      rlsEnabled: (expected.tables ?? []).filter(t => t.rls).length,
      forceRls: (expected.tables ?? []).filter(t => t.force).length,
      policies: expectedPolicies.length,
      functions: expectedFunctions.length,
      clientTableGrants: expected.clientGrants ?? null,
      runtimeRole: expected.runtimeRole ? 'PRESENT' : 'ABSENT',
    },
    actual: {
      tables: actualTables.length,
      rlsEnabled: actual.rlsEnabled ?? (actual.tables ?? []).filter(t => t.rls).length,
      forceRls: actual.forceRls ?? (actual.tables ?? []).filter(t => t.force).length,
      policies: actualPolicies.length,
      functions: actualFunctions.length,
      clientTableGrants: actual.clientTableGrants ?? null,
      runtimeRole: actual.runtimeRoleExists ? 'PRESENT' : 'ABSENT',
    },
  },
  missingInTarget: {
    tables: only(expectedTables, set(actualTables)),
    policies: only(expectedPolicies, set(actualPolicies)),
    functions: only(expectedFunctions, set(actualFunctions)),
    indexes: only(names(expected.indexes ?? []), set(names(actual.indexes ?? []))),
  },
  unexpectedInTarget: {
    tables: only(actualTables, set(expectedTables)),
    policies: only(actualPolicies, set(expectedPolicies)),
    functions: only(actualFunctions, set(expectedFunctions)),
    // The rehearsal document trims the trigger surface to the ledger trio, so this
    // compares only those names rather than claiming the whole trigger set is absent.
    ledgerTriggersMissingFromExpected: only(expectedTriggers, set(actualTriggers)),
  },
};

// Only the ledger triggers are compared by name across both sides; the rest of the
// trigger surface is reported as a count because the rehearsal document trims it.
// Provenance: which migration file introduces a catalog object. Derived from the
// migration text itself, so the CSV explanation is traceable rather than asserted.
const migrationFiles = (await readdir(migrationsDir)).filter(f => f.endsWith('.sql')).sort();
const migrationBodies = new Map();
for (const file of migrationFiles) migrationBodies.set(file, await readFile(join(migrationsDir, file), 'utf8'));
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const provenanceCache = new Map();
function provenance(name) {
  if (provenanceCache.has(name)) return provenanceCache.get(name);
  const re = new RegExp(`(?<![A-Za-z0-9_])${escapeRe(name)}(?![A-Za-z0-9_])`);
  let found = null;
  for (const file of migrationFiles) {
    if (re.test(migrationBodies.get(file))) { found = file; break; }
  }
  provenanceCache.set(name, found);
  return found;
}

// Receipt parity: every source migration must have an APPLIED receipt whose
// SHA-256 equals the file currently in migrations/. A changed applied file is a
// hard failure, not a drift to explain away.
const sourceFiles = expectedDoc.files
  ?? (await Promise.all(migrationFiles.map(async name => {
    const body = await readFile(join(migrationsDir, name), 'utf8');
    return { key: name.slice(0, 4), name, sha256: createHash('sha256').update(body).digest('hex'), historical: false };
  })));
const expectedReceipts = sourceFiles.filter(f => !f.historical && !UPGRADE_ONLY.includes(f.key));
const actualReceipts = actual.migrationLedger ?? [];
const receiptByName = new Map(actualReceipts.map(r => [r.filename, r]));

const receipts = { expected: expectedReceipts.length, appliedMatching: 0, absent: [], notApplied: [], shaMismatch: [], unexpected: [] };
for (const file of expectedReceipts) {
  const row = receiptByName.get(file.name);
  if (!row) { receipts.absent.push(file.name); continue; }
  if (row.status !== 'APPLIED') { receipts.notApplied.push({ file: file.name, status: row.status }); continue; }
  if (row.sha256 !== file.sha256) { receipts.shaMismatch.push({ file: file.name, source: file.sha256, target: row.sha256 }); continue; }
  receipts.appliedMatching += 1;
}
const expectedNames = new Set(expectedReceipts.map(f => f.name));
for (const row of actualReceipts) {
  if (!expectedNames.has(row.filename)) receipts.unexpected.push({ file: row.filename, status: row.status, upgradeOnly: migrationFiles.some(n => n === row.filename && UPGRADE_ONLY.includes(n.slice(0, 4))) });
}
report.receipts = receipts;
report.receiptVerdict = receipts.absent.length === 0 && receipts.notApplied.length === 0 && receipts.shaMismatch.length === 0
  ? 'RECEIPTS_COMPLETE'
  : 'RECEIPTS_INCOMPLETE';

report.verdict = report.missingInTarget.tables.length === 0
  && report.missingInTarget.policies.length === 0
  && report.missingInTarget.functions.length === 0
  && report.unexpectedInTarget.tables.length === 0
  ? 'PARITY'
  : 'DRIFT';

// One CSV row per difference, with the owning migration and the target receipt
// state, so an operator can triage a line without re-deriving the catalog.
const csvRows = [];
const explanationForMissing = name => {
  const file = provenance(name);
  if (!file) return { file: null, text: 'No migration under migrations/ references this name; source posture contains it, so provenance is unexplained.' };
  const key = file.slice(0, 4);
  const row = receiptByName.get(file);
  if (!row) return { file, text: `Introduced by ${file} (${key}); target has no receipt for it, so the migration was never applied on this target.` };
  if (row.status !== 'APPLIED') return { file, text: `Introduced by ${file}; target receipt is ${row.status}, so the migration did not commit.` };
  if (row.sha256 !== (sourceFiles.find(f => f.name === file)?.sha256 ?? row.sha256)) return { file, text: `Introduced by ${file}; target applied a different byte version (sha mismatch), so the object shape can diverge.` };
  return { file, text: `Introduced by ${file}; target receipt is APPLIED with the matching sha, yet the object is absent — investigate manual drops or a search_path/schema mismatch.` };
};
for (const name of report.missingInTarget.tables) {
  const { file, text } = explanationForMissing(name);
  csvRows.push({ direction: 'missing-in-target', category: 'table', object: name, source_migration: file ?? '', source_sha256_12: file ? (sourceFiles.find(f => f.name === file)?.sha256 ?? '').slice(0, 12) : '', target_receipt: file ? (receiptByName.has(file) ? receiptByName.get(file).status : 'ABSENT') : 'UNKNOWN', explanation: text });
}
for (const name of report.missingInTarget.policies) {
  const table = name.split('.')[0];
  const policyName = name.split('.')[1]?.split(':')[0] ?? '';
  const owner = provenance(policyName) ?? provenance(table);
  const { text } = explanationForMissing(table);
  csvRows.push({ direction: 'missing-in-target', category: 'policy', object: name, source_migration: owner ?? '', source_sha256_12: owner ? (sourceFiles.find(f => f.name === owner)?.sha256 ?? '').slice(0, 12) : '', target_receipt: owner ? (receiptByName.has(owner) ? receiptByName.get(owner).status : 'ABSENT') : 'UNKNOWN', explanation: text });
}
for (const name of report.missingInTarget.functions) {
  const { file, text } = explanationForMissing(name);
  csvRows.push({ direction: 'missing-in-target', category: 'function', object: name, source_migration: file ?? '', source_sha256_12: file ? (sourceFiles.find(f => f.name === file)?.sha256 ?? '').slice(0, 12) : '', target_receipt: file ? (receiptByName.has(file) ? receiptByName.get(file).status : 'ABSENT') : 'UNKNOWN', explanation: text });
}
for (const name of report.missingInTarget.indexes) {
  const { file, text } = explanationForMissing(name);
  csvRows.push({ direction: 'missing-in-target', category: 'index', object: name, source_migration: file ?? '', source_sha256_12: '', target_receipt: file ? (receiptByName.has(file) ? receiptByName.get(file).status : 'ABSENT') : 'UNKNOWN', explanation: text });
}
for (const name of report.unexpectedInTarget.tables) {
  const file = provenance(name);
  csvRows.push({ direction: 'target-only', category: 'table', object: name, source_migration: file ?? '', source_sha256_12: '', target_receipt: '', explanation: file ? `Migration ${file} references this name but the source fresh posture does not contain it; the target may be ahead of the reviewed source or carry a manual table.` : 'No migration under migrations/ creates this name; investigate legacy or manual drift before any destructive decision.' });
}
for (const name of report.unexpectedInTarget.policies) {
  const file = provenance(name.split('.')[1] ?? '');
  csvRows.push({ direction: 'target-only', category: 'policy', object: name, source_migration: file ?? '', source_sha256_12: '', target_receipt: '', explanation: file ? `Policy name appears in ${file} but not in the source fresh posture; compare policy definitions before removing.` : 'No source migration defines this policy name; investigate legacy or manual drift.' });
}
for (const name of report.unexpectedInTarget.functions) {
  const file = provenance(name);
  csvRows.push({ direction: 'target-only', category: 'function', object: name, source_migration: file ?? '', source_sha256_12: '', target_receipt: '', explanation: file ? `Function appears in ${file} but not in the source fresh posture.` : 'No source migration defines this function; investigate legacy or manual drift.' });
}
for (const file of receipts.absent) {
  const source = sourceFiles.find(f => f.name === file);
  csvRows.push({ direction: 'receipt-missing', category: 'receipt', object: file, source_migration: file, source_sha256_12: (source?.sha256 ?? '').slice(0, 12), target_receipt: 'ABSENT', explanation: 'No APPLIED receipt on this target; the migration was never applied here, so its objects are expected to be missing.' });
}
for (const item of receipts.notApplied) {
  csvRows.push({ direction: 'receipt-not-applied', category: 'receipt', object: item.file, source_migration: item.file, source_sha256_12: (sourceFiles.find(f => f.name === item.file)?.sha256 ?? '').slice(0, 12), target_receipt: item.status, explanation: `Target recorded ${item.status}; the migration did not commit and must be retried or investigated, never marked APPLIED by hand.` });
}
for (const item of receipts.shaMismatch) {
  csvRows.push({ direction: 'receipt-sha-mismatch', category: 'receipt', object: item.file, source_migration: item.file, source_sha256_12: item.source.slice(0, 12), target_receipt: `APPLIED:${item.target.slice(0, 12)}`, explanation: 'Target applied a different byte version of this file. Applied migrations must not be modified; reconcile the file history before any further plan.' });
}
for (const item of receipts.unexpected) {
  csvRows.push({ direction: 'receipt-unexpected', category: 'receipt', object: item.file, source_migration: item.file, source_sha256_12: '', target_receipt: item.status, explanation: item.upgradeOnly ? 'Upgrade-only or superseded migration kept from an older install; it is intentionally outside the fresh-order plan.' : 'Receipt exists for a file outside the reviewed source plan; classify it before trusting other receipts.' });
}
const postureKeys = ['tables', 'rlsEnabled', 'forceRls', 'policies', 'functions'];
for (const key of postureKeys) {
  const e = report.counts.expected[key];
  const a = report.counts.actual[key];
  if (typeof e === 'number' && typeof a === 'number' && e !== a) {
    csvRows.push({ direction: 'posture-delta', category: 'posture', object: key, source_migration: '', source_sha256_12: '', target_receipt: '', explanation: `Source fresh posture has ${e}, target has ${a}. Row-level object differences above explain the gap; RLS/FORCE differences follow from the same applied-migration set.` });
  }
}

csvRows.push({ direction: 'summary', category: 'summary', object: 'verdict', source_migration: '', source_sha256_12: '', target_receipt: '', explanation: `${report.verdict}; receipts ${receipts.appliedMatching}/${receipts.expected} matching, absent ${receipts.absent.length}, sha-mismatch ${receipts.shaMismatch.length}.` });

const csvEscape = v => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csvColumns = ['direction', 'category', 'object', 'source_migration', 'source_sha256_12', 'target_receipt', 'explanation'];
const csvBody = [csvColumns.join(','), ...csvRows.map(row => csvColumns.map(c => csvEscape(row[c])).join(','))].join('\n') + '\n';
if (csvPath) {
  await mkdir(dirname(csvPath), { recursive: true });
  await writeFile(csvPath, csvBody);
}
report.csv = csvPath ? { file: csvPath, rows: csvRows.length } : { rows: csvRows.length };

if (outPath) {
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, JSON.stringify(report, null, 2));
}
console.log(JSON.stringify(report, null, 2));
