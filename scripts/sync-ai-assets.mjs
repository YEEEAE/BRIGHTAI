// Regenerates the embedded instruction asset from its source files so the
// bundled server does not depend on filesystem paths under dist/. Run after
// editing instructions. `--check` verifies the generated file matches the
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
  if (drift.length) {
    console.error(JSON.stringify({ ok: false, drift }, null, 2));
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, instructions: Object.keys(files).length }));
} else {
  writeFileSync('src/server/ai/instructions-data.mjs', instructionsSource);
  console.log(JSON.stringify({ instructions: Object.keys(files).length }));
}
