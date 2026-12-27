// Capture a local command without a shell, raw argv, or unredacted output.
// node scripts/run-with-evidence.mjs --phase SEO-NN --out evidence/check.log --label check -- COMMAND [ARGS...]
import { spawnSync } from 'node:child_process';
import { closeSync, mkdirSync, openSync, writeFileSync } from 'node:fs';
import { constants } from 'node:os';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { ROOT, checkedPath, isRelativeFile, loadManifest, sanitizeText } from './seo-evidence-index.mjs';

const sensitiveName = /(?:secret|token|password|passwd|(?:^|_)pwd|(?:^|_)key|database.*url|(?:^|_)ds[n]?|cookie|authorization|credential)/iu;

export function runEvidence({ phase, out, label, command, root = ROOT, env = process.env }) {
  if (loadManifest(phase, root).mode !== 'current') throw new Error('Historical phase is read-only');
  if (!isRelativeFile(out) || !/^evidence\/.+\.log$/u.test(out)) throw new Error('Invalid output: expected evidence/<name>.log');
  if (typeof label !== 'string' || !/^[a-z0-9][a-z0-9 .:_/-]{0,95}$/iu.test(label)) throw new Error('Invalid log label');
  if (!Array.isArray(command) || !command[0]) throw new Error('A command is required');

  const relative = `Audit/SEO-MASTER/${phase}/${out}`;
  checkedPath(root, `Audit/SEO-MASTER/${phase}`, 'directory');
  const target = checkedPath(root, relative, 'file', { allowMissing: true });
  mkdirSync(dirname(target), { recursive: true });
  checkedPath(root, relative, 'file', { allowMissing: true });
  const file = openSync(target, 'wx', 0o600);
  try {
    const startedAt = new Date().toISOString();
    const result = spawnSync(command[0], command.slice(1), {
      cwd: root, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: false,
    });
    const values = [
      ...Object.entries(env).filter(([key, value]) => sensitiveName.test(key) && value).map(([, value]) => value),
      ...command.slice(1).filter(arg => arg.length >= 12),
    ].sort((a, b) => b.length - a.length);
    const clean = text => sanitizeText(text, values)
      .replace(/^(?:EXIT_CODE=|SIGNAL=|SPAWN_ERROR=|--- (?:stdout|stderr) ---)/gmu, 'child: $&');
    const exitCode = result.status ?? (result.signal ? 128 + (constants.signals[result.signal] ?? 0) :
      result.error?.code === 'ENOENT' ? 127 : 1);
    const body = [
      `phase: ${phase}`,
      `label: ${clean(label)}`,
      `startedAt: ${startedAt}`,
      `finishedAt: ${new Date().toISOString()}`,
      `node: ${process.version}`,
      '--- stdout ---',
      result.error?.code === 'ENOBUFS' ? '[Discarded truncated output]' : clean(result.stdout),
      '--- stderr ---',
      result.error?.code === 'ENOBUFS' ? '[Discarded truncated output]' : clean(result.stderr),
      `EXIT_CODE=${exitCode}`,
      ...(result.signal ? [`SIGNAL=${result.signal}`] : []),
      ...(result.error ? [`SPAWN_ERROR=${result.error.code ?? 'UNKNOWN'}`] : []),
    ];
    writeFileSync(file, body.join('\n') + '\n');
    return exitCode;
  } finally { closeSync(file); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2);
    const delimiter = args.indexOf('--');
    if (delimiter < 0) throw new Error('Separate the command from the evidence options with --');
    const { values } = parseArgs({ args: args.slice(0, delimiter), options: {
      phase: { type: 'string' }, out: { type: 'string' }, label: { type: 'string' },
    } });
    process.exitCode = runEvidence({ ...values, command: args.slice(delimiter + 1) });
  } catch (error) {
    console.error(error.name === 'TypeError' ? 'Invalid evidence runner arguments' : sanitizeText(error.message));
    process.exitCode = 1;
  }
}
