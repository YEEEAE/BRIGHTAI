// Regenerates the embedded AI assets (instructions-data.mjs and
// groq-measured-models.mjs) from their source files so the bundled server does
// not depend on filesystem paths under dist/. Run after editing instructions or
// the measured model record. `--check` verifies the generated files match the
// source without writing (used by the instruction-drift test).
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';

const checkOnly = process.argv.includes('--check');
const root = join(process.cwd(), 'src/server/ai/instructions');
const files = {};
(function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full);
    else if (entry.endsWith('.md') || entry === 'output-contract.json') {
      files[relative(root, full).replaceAll('\\', '/')] = readFileSync(full, 'utf8');
    }
  }
})(root);
const instructionsSource = `// GENERATED from src/server/ai/instructions/** by scripts/sync-ai-assets.mjs.\n// Do not edit by hand; regenerate with: npm run sync:ai-assets\nexport const INSTRUCTION_FILES = Object.freeze(${JSON.stringify(files, null, 2)});\n`;
const measured = JSON.parse(readFileSync('src/server/ai/groq-measured-models.json', 'utf8'));
const measuredSource = `// GENERATED from groq-measured-models.json (probe evidence in Audit/R12.6.1).\nexport const MEASURED_GROQ_DATA = Object.freeze(${JSON.stringify(measured, null, 2)});\n`;

if (checkOnly) {
  const drift = [];
  const compare = (path, expected) => {
    let current = '';
    try { current = readFileSync(path, 'utf8'); } catch { drift.push({ file: path, reason: 'missing' }); return; }
    if (current !== expected) {
      drift.push({
        file: path,
        reason: 'content_mismatch',
        expectedDigest: createHash('sha256').update(expected).digest('hex').slice(0, 12),
        actualDigest: createHash('sha256').update(current).digest('hex').slice(0, 12),
      });
    }
  };
  compare('src/server/ai/instructions-data.mjs', instructionsSource);
  compare('src/server/ai/groq-measured-models.mjs', measuredSource);
  if (drift.length) {
    console.error(JSON.stringify({ ok: false, drift }, null, 2));
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, instructions: Object.keys(files).length, measuredModels: measured.models.length }));
} else {
  writeFileSync('src/server/ai/instructions-data.mjs', instructionsSource);
  writeFileSync('src/server/ai/groq-measured-models.mjs', measuredSource);
  console.log(JSON.stringify({ instructions: Object.keys(files).length, measuredModels: measured.models.length }));
}
