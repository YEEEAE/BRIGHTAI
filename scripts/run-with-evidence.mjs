// Run a local verification command and store a sanitized log with its exit code.
// Usage:
//   node scripts/run-with-evidence.mjs --out Audit/.../evidence/test-seo.log --label "test:seo" -- npm run test:seo
// Never prints or stores environment values. Secret-shaped assignments are redacted.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { sanitizeText } from './seo-evidence-index.mjs';

const args = process.argv.slice(2);
const valueAfter = flag => { const index = args.indexOf(flag); return index >= 0 ? args[index + 1] : null; };
const out = valueAfter('--out');
const label = valueAfter('--label') ?? 'command';
const separator = args.indexOf('--');
const commandArgs = separator >= 0 ? args.slice(separator + 1) : [];
if (!out || !commandArgs.length) {
  console.error('Usage: node scripts/run-with-evidence.mjs --out FILE --label LABEL -- COMMAND [ARGS...]');
  process.exit(64);
}
const startedAt = new Date().toISOString();
const result = spawnSync(commandArgs[0], commandArgs.slice(1), {
  cwd: process.cwd(),
  env: process.env,
  encoding: 'utf8',
  maxBuffer: 1024 * 1024 * 64,
  shell: process.platform === 'win32',
});
const stripAnsi = text => String(text ?? '').replace(/\u001b\[[0-9;]*[A-Za-z]/gu, '');
const clean = text => sanitizeText(stripAnsi(text));
const exitCode = result.status ?? (result.signal ? 128 : 1);
const body = [
  `label: ${label}`,
  `startedAt: ${startedAt}`,
  `finishedAt: new Date().toISOString()`,
  `command: ${commandArgs.join(' ')}`,
  `node: ${process.version}`,
  '--- stdout ---',
  clean(result.stdout),
  '--- stderr ---',
  clean(result.stderr),
  `EXIT_CODE=${exitCode}`,
  result.signal ? `SIGNAL=${result.signal}` : '',
  result.error ? `SPAWN_ERROR=${clean(result.error.message)}` : '',
].filter(Boolean).join('\n');
const target = resolve(out);
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, body + '\n');
process.exit(exitCode);
