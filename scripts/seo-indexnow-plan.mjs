import { readFileSync, writeFileSync } from 'node:fs';
import { planNotifications } from '../src/server/seo/indexnow-discovery.mjs';
import { readJournal } from './lib/indexnow-journal.mjs';

// Input is a deployment evidence bundle. This CLI has no network transport.
const [input, output, journal] = process.argv.slice(2);
if (!input || !output) {
  console.error('Usage: node scripts/seo-indexnow-plan.mjs evidence.json plan.json [journal.jsonl]');
  process.exitCode = 1;
} else {
  const evidence = JSON.parse(readFileSync(input, 'utf8'));
  if (journal) evidence.receipts = [...(evidence.receipts ?? []), ...readJournal(journal)];
  const plan = planNotifications(evidence);
  writeFileSync(output, JSON.stringify(plan, null, 2) + '\n');
  console.log(JSON.stringify({ mode: plan.mode, candidates: plan.rows.length,
    ready: plan.rows.filter(row => row.reasons.length === 0).length, approval: plan.approval }));
}
