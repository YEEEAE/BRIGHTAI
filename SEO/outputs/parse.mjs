import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve(import.meta.dirname, '..');

function parseCsv(text) {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows = [];
  let row = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"') {
        if (clean[i + 1] === '"') { cur += '"'; i++; } else quoted = false;
      } else cur += c;
      continue;
    }
    if (c === '"') { quoted = true; continue; }
    if (c === ',') { row.push(cur); cur = ''; continue; }
    if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; continue; }
    cur += c;
  }
  if (cur.length || row.length) { row.push(cur); rows.push(row); }
  const head = rows.shift().map(h => h.trim());
  return rows.filter(r => r.some(v => v.trim() !== '')).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

const files = {
  all: 'BRIGHT-AI-All-Evidence-Only.csv',
  candidates: 'BRIGHT-AI-Best-Evidence-Backed-Candidates.csv',
  observed: 'BRIGHT-AI-Observed-Relevant-Queries-Only-2026-12-02.csv',
  paa: 'BRIGHT-AI-PAA-Content-Map-2026-12-02.csv',
  suite: 'AIGAS-Suite-Evidence-Only.csv',
  firewall: 'AIGAS-Firewall-Evidence-Only.csv',
  humanGate: 'AIGAS-Human-Gate-Evidence-Only.csv',
  riskEngine: 'AIGAS-Risk-Engine-Evidence-Only.csv',
  ledger: 'AIGAS-Ledger-Evidence-Only.csv',
  secureChat: 'AIGAS-Secure-Chat-Evidence-Only.csv',
};

const data = {};
for (const [key, file] of Object.entries(files)) {
  data[key] = parseCsv(fs.readFileSync(path.join(dir, file), 'utf8'));
}

fs.writeFileSync(path.join(import.meta.dirname, 'sources.json'), JSON.stringify(data, null, 2));

const counts = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length]));
console.log(JSON.stringify(counts, null, 2));
console.log('all keys', Object.keys(data.all[0]));
console.log('observed keys', Object.keys(data.observed[0]));
console.log('paa keys', Object.keys(data.paa[0]));

const byStatus = {};
for (const r of data.observed) byStatus[r.evidence_status] = (byStatus[r.evidence_status] ?? 0) + 1;
console.log('observed status', byStatus);
const byPriority = {};
for (const r of data.paa) byPriority[r.priority] = (byPriority[r.priority] ?? 0) + 1;
console.log('paa priority', byPriority);
const paaStatus = {};
for (const r of data.paa) paaStatus[r.evidence_status] = (paaStatus[r.evidence_status] ?? 0) + 1;
console.log('paa status', paaStatus);
console.log('\nALL KEYWORDS:');
for (const r of data.all) console.log([r.keyword, r.product, r.language, r.keyword_com_monthly_volume_estimate, r.openseo_monthly_volume_estimate, r.gsc_impressions, r.intent_assessment, r.recommended_use].join(' | '));
