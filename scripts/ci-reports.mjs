// T07 — sanitized CI evidence and a fail-closed release gate.
//
// `run` executes one command, redacts secret-shaped values and machine paths,
// tees the sanitized output to the job log and writes a machine-readable report.
// `gate` fails when a required report is missing, did not pass, belongs to a
// different commit, or carries no captured log — so a release cannot proceed on
// absent or stale evidence.
//
// Reports never include environment values: only name, commit, exit code, timing
// and the sanitized log name.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const reportsDir = resolve(root, process.env.CI_REPORTS_DIR ?? 'ci-reports');
const NAME_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/u;

const REDACTIONS = [
  [/-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/gu, '[redacted:private-key]'],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}/gu, '[redacted:github-token]'],
  [/\bgsk_[A-Za-z0-9]{20,}/gu, '[redacted:groq-key]'],
  [/\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/gu, '[redacted:stripe-key]'],
  [/\bAKIA[0-9A-Z]{16}\b/gu, '[redacted:aws-key]'],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}/gu, '[redacted:slack-token]'],
  [/\bpostgres(?:ql)?:\/\/[^\s:'"/]+:[^\s@'"/]+@[^\s/'"]*/gu, '[redacted:dsn]'],
];

function sanitize(text) {
  let output = String(text ?? '').replace(/\u001B\[[0-9;]*m/gu, '');
  for (const [pattern, replacement] of REDACTIONS) output = output.replace(pattern, replacement);
  output = output.replaceAll(root, '<repo>').replaceAll(homedir(), '<home>');
  return output;
}

function currentCommit() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

function parseArgs(argv) {
  const options = { require: [], separator: -1 };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === '--') {
      options.separator = index;
      break;
    }
    if (value === '--name' || value === '--require') {
      const next = argv[index + 1];
      if (next === undefined) throw new Error(`${value} needs a value`);
      if (value === '--name') options.name = next;
      else options.require.push(...next.split(',').filter(Boolean));
      index += 1;
      continue;
    }
    if (value.startsWith('--name=')) options.name = value.slice('--name='.length);
    else if (value.startsWith('--require=')) options.require.push(...value.slice('--require='.length).split(',').filter(Boolean));
    else throw new Error(`unknown argument: ${value}`);
  }
  return { options, argv };
}

async function run(argv) {
  const { options, argv: rest } = parseArgs(argv);
  if (!options.name || !NAME_PATTERN.test(options.name)) throw new Error('--name must be a lowercase slug');
  const separator = rest.indexOf('--');
  if (separator === -1 || separator === rest.length - 1) throw new Error('run needs a command after --');
  const [file, ...args] = rest.slice(separator + 1);

  mkdirSync(reportsDir, { recursive: true });
  const startedAt = new Date().toISOString();
  const started = Date.now();
  let stdout = '';
  let stderr = '';
  const child = spawn(file, args, { cwd: root, env: process.env, stdio: ['inherit', 'pipe', 'pipe'] });
  child.stdout.on('data', chunk => { stdout += chunk; });
  child.stderr.on('data', chunk => { stderr += chunk; });
  const exitCode = await new Promise((resolveExit, rejectExit) => {
    child.on('error', rejectExit);
    child.on('close', (code, signal) => resolveExit(code ?? (signal ? 1 : 0)));
  });

  const log = sanitize(`$ ${[file, ...args].join(' ')}\n${stdout}${stderr}`);
  if (log.trim()) process.stdout.write(`${log}\n`);
  const logFile = `${options.name}.log`;
  writeFileSync(join(reportsDir, logFile), log, 'utf8');

  const report = {
    name: options.name,
    sha: currentCommit(),
    environment: { node: process.version, platform: process.platform, ci: Boolean(process.env.CI) },
    command: [file, ...args].join(' '),
    startedAt,
    durationMs: Date.now() - started,
    exitCode,
    status: exitCode === 0 ? 'PASS' : 'FAIL',
    log: logFile,
  };
  writeFileSync(join(reportsDir, `${options.name}.json`), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  return exitCode;
}

function gate(argv) {
  const { options } = parseArgs(argv);
  const expectedSha = currentCommit();
  if (!options.require.length) {
    console.error('gate needs --require <name[,name]>');
    return 2;
  }
  let failed = false;
  for (const name of options.require) {
    if (!NAME_PATTERN.test(name)) {
      console.error(`FAIL  ${name}  invalid report name`);
      failed = true;
      continue;
    }
    const reportPath = join(reportsDir, `${name}.json`);
    let report;
    try {
      report = JSON.parse(readFileSync(reportPath, 'utf8'));
    } catch {
      console.error(`MISSING  ${name}  ${relative(root, reportPath)}`);
      failed = true;
      continue;
    }
    const problems = [];
    if (report.name !== name) problems.push('name mismatch');
    if (report.status !== 'PASS' || report.exitCode !== 0) problems.push(`status ${report.status}/${report.exitCode}`);
    if (expectedSha !== 'unknown' && report.sha !== expectedSha) problems.push(`sha ${report.sha} != ${expectedSha}`);
    let logBytes = 0;
    try { logBytes = statSync(join(reportsDir, report.log)).size; } catch { problems.push('log missing'); }
    if (!logBytes) problems.push('log empty');
    if (problems.length) {
      console.error(`FAIL  ${name}  ${problems.join('; ')}`);
      failed = true;
    } else {
      console.log(`PASS  ${name}  sha=${report.sha}  ${report.durationMs}ms`);
    }
  }
  if (failed) console.error('release gate CLOSED: required reports are missing, stale, or failing');
  return failed ? 1 : 0;
}

const [command, ...rest] = process.argv.slice(2);
try {
  const code = command === 'run' ? await run(rest) : command === 'gate' ? gate(rest) : 2;
  if (command !== 'run' && command !== 'gate') console.error('usage: ci-reports.mjs run --name <slug> -- <command...> | gate --require <names>');
  process.exit(code);
} catch (error) {
  console.error(sanitize(`ci-reports error: ${error.message}`));
  process.exit(2);
}
