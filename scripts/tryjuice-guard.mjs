#!/usr/bin/env node
// Guard for TryJuice exports and other design artifacts in Design/.
// - Detects credential-shaped values without ever printing them.
// - Sanitizes raw Juice exports while preserving markup, styling and interactions.
// - Supports staged files (pre-commit), unpushed commits (pre-push), and explicit paths.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'build', '.astro', 'coverage', '.next', '.vercel', '.render-static']);
const BINARY_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.pdf', '.zip', '.gz', '.woff', '.woff2', '.ttf', '.otf', '.mp4', '.webm', '.mov']);
const TEXT_EXTENSIONS = new Set(['.html', '.htm', '.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.json', '.css', '.svg', '.md', '.txt', '.xml', '.yaml', '.yml', '.sql', '.map', '.csv', '.sh']);
const PLACEHOLDER_PREFIX = 'DEMO_REDACTED_';

function isSafePlaceholder(value) {
  if (!value) return true;
  if (/^DEMO_/u.test(value)) return true;
  if (/^sk-demo-[A-Za-z0-9_-]+$/u.test(value)) return true;
  if (/^sk_demo_/iu.test(value)) return true;
  if (/^<(?:[^>]*)>$/u.test(value)) return true;
  if (/^\$\{[A-Za-z_$][A-Za-z0-9_.$]*\}/u.test(value)) return true;
  if (/^\$\{?[A-Z][A-Z0-9_]*\}?$/u.test(value)) return true;
  if (/^(?:REDACTED|PLACEHOLDER|EXAMPLE|SAMPLE|CHANGEME|SYNTHETIC)(?:[_-].*)?$/iu.test(value)) return true;
  return false;
}

function isPlaceholderDatabaseUrl(value) {
  if (/(?:DEMO_|REDACTED|placeholder|example|changeme)/iu.test(value)) return true;
  // Local development fixtures such as postgres://user:pass@localhost:5432/db
  // or passwordless fixtures such as postgres://postgres@127.0.0.1:55444/db.
  if (
    /@(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/iu.test(value)
    && /:\/{2}[^:@/]+(?::(?:pass|password|postgres|user|dev))?@/iu.test(value)
  ) return true;
  return false;
}

function isCodeReferenceValue(value) {
  // Member expressions such as appUrl.href or process.env.API_KEY are code
  // references, not embedded credential literals.
  return /^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+$/u.test(value);
}

// Extensions that are literal/config content by default. A bare unquoted value
// in these files is a literal secret candidate, not a JavaScript expression.
const CONFIG_EXTENSIONS = new Set([
  '.env', '.json', '.yaml', '.yml', '.toml', '.ini', '.cfg', '.conf', '.properties',
  '.sh', '.bash', '.sql', '.xml', '.csv', '.txt',
]);
const CODE_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.astro', '.svelte', '.vue']);

export function isCodeLikeFile(file) {
  const name = String(file ?? '').toLowerCase().split('/').pop() ?? '';
  if (name === '.env' || name.startsWith('.env.')) return false;
  const lower = '.' + name.split('.').pop();
  if (CONFIG_EXTENSIONS.has(lower)) return false;
  if (CODE_EXTENSIONS.has(lower)) return true;
  // Unknown text (Markdown, HTML, Design exports) can contain code snippets;
  // provider-shaped secrets and quoted literals are still caught, while code
  // expressions remain recognized.
  return true;
}

function isSafeEmbeddedCredential(value, matchText, context = {}) {
  const codeLike = context.codeLike !== false;
  if (codeLike && isCodeReferenceValue(value)) return true;
  // Quoted right-hand sides are literal candidates; keep scanning them.
  if (/[:=]\s*['"]/u.test(matchText)) return false;
  // In config/literal files an unquoted bare token is a literal secret, not a
  // code reference.
  if (!codeLike) return false;
  // Unquoted bare identifiers, keywords, schema builders and calls are code
  // references (env names, property names, `undefined`, `z.string(`), not
  // credential literals.
  if (/^[A-Za-z_$][\w$]*$/u.test(value)) return true;
  if (/[([{]/u.test(value)) return true;
  return false;
}

export const SECRET_RULES = Object.freeze([
  { id: 'stripe-secret-live', re: /sk_live_[A-Za-z0-9]{10,}/gu },
  { id: 'stripe-secret-test', re: /sk_test_[A-Za-z0-9]{10,}/gu },
  { id: 'stripe-restricted', re: /rk_(?:live|test)_[A-Za-z0-9]{10,}/gu },
  { id: 'stripe-webhook', re: /whsec_[A-Za-z0-9_=\/-]{10,}/gu },
  { id: 'stripe-truncated', re: /sk_(?:live|test)_[A-Za-z0-9]{2,8}\.\.\.[A-Za-z0-9]{2,8}/gu },
  { id: 'stripe-publishable', re: /pk_(?:live|test)_[A-Za-z0-9]{10,}/gu },
  { id: 'groq-api-key', re: /gsk_[A-Za-z0-9]{20,}/gu },
  { id: 'openai-api-key', re: /sk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,}/gu },
  { id: 'github-token', re: /(?:github_pat_[A-Za-z0-9_]{30,}|gh[pousr]_[A-Za-z0-9]{20,})/gu },
  { id: 'google-oauth-secret', re: /GOCSPX-[A-Za-z0-9_-]{10,}/gu },
  { id: 'render-api-key', re: /rnd_[A-Za-z0-9]{16,}/gu },
  { id: 'neon-api-key', re: /napi_[A-Za-z0-9]{16,}/gu },
  { id: 'jwt', re: /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/gu },
  { id: 'bearer-token', re: /Bearer\s+[A-Za-z0-9._~+\/-]{24,}=*/gu },
  { id: 'private-key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/gu },
  { id: 'database-url', re: /\bpostgres(?:ql)?:\/\/[^\s'"<>]+/giu, allow: isPlaceholderDatabaseUrl },
  { id: 'cloudflare-token', re: /\b(?:CLOUDFLARE_API_TOKEN|CF_API_TOKEN)\b\s*[:=]\s*['"]?([A-Za-z0-9_-]{30,})/giu, valueGroup: 1 },
  { id: 'juice-session', re: /\b(?:tryjuice|juice)_(?:session(?:id)?|token|api[_-]?key|cookie)\b\s*[:=]\s*['"]?([^\s'";,<>]{8,})/giu, valueGroup: 1 },
  { id: 'embedded-credential', re: /\b(?:SECRET(?:_KEY)?|API_KEY|APIKEY|ACCESS_TOKEN|AUTH_TOKEN|PASSWORD|PASSWD|PRIVATE_KEY|DATABASE_URL|CONNECTION_STRING|SESSION_TOKEN|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|RENDER_API_KEY|NEON_API_KEY|GROQ_API_KEY|OPENAI_API_KEY)\b[ \t]*[:=][ \t]*['"]?([^\s'"<>;,)]{8,})/giu, valueGroup: 1, allow: isSafeEmbeddedCredential },
]);

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}

export function scanText(text, options = {}) {
  const findings = [];
  for (const rule of SECRET_RULES) {
    const re = new RegExp(rule.re.source, rule.re.flags);
    let match;
    while ((match = re.exec(text)) !== null) {
      if (match[0].length === 0) re.lastIndex += 1;
      const value = rule.valueGroup ? match[rule.valueGroup] : match[0];
      if (!value) continue;
      if (isSafePlaceholder(value) || (rule.allow && rule.allow(value, match[0], options))) continue;
      const start = match.index + (rule.valueGroup ? match[0].indexOf(value) : 0);
      const end = start + value.length;
      if (findings.some((item) => start < item.end && end > item.start)) continue;
      findings.push({
        rule: rule.id,
        start,
        end,
        length: value.length,
        line: lineNumberAt(text, start),
        sha8: createHash('sha256').update(value).digest('hex').slice(0, 8),
      });
    }
  }
  return findings.sort((a, b) => a.start - b.start);
}

function makePlaceholder(length) {
  const prefix = length >= PLACEHOLDER_PREFIX.length ? PLACEHOLDER_PREFIX : 'DEMO_';
  return (prefix + '0'.repeat(length)).slice(0, length);
}

export function sanitizeText(text, options = {}) {
  let next = text;
  let replaced = 0;
  for (const rule of SECRET_RULES) {
    const re = new RegExp(rule.re.source, rule.re.flags);
    next = next.replace(re, (...args) => {
      const match = args[0];
      const value = rule.valueGroup ? args[rule.valueGroup] : match;
      if (!value || isSafePlaceholder(value) || (rule.allow && rule.allow(value, match, options))) return match;
      const placeholder = makePlaceholder(value.length);
      replaced += 1;
      if (!rule.valueGroup) return placeholder;
      const offset = match.indexOf(value);
      return match.slice(0, offset) + placeholder + match.slice(offset + value.length);
    });
  }
  return { text: next, replaced };
}

export function sanitizeTryJuiceHtml(html) {
  const base = sanitizeText(html);
  let text = base.text;
  let removedBlocks = 0;
  const strip = (re) => {
    text = text.replace(re, () => {
      removedBlocks += 1;
      return '';
    });
  };
  // External scripts are never part of a design export.
  strip(/<script\b[^>]*\bsrc\s*=\s*(['"])(?:https?:)?\/\/[^'"]+\1[^>]*>\s*<\/script>\s*/giu);
  // TryJuice export/session metadata blocks.
  strip(/<script\b[^>]*\bid\s*=\s*(['"])__?(?:JUICE|TRYJUICE)[^'"]*\1[^>]*>[\s\S]*?<\/script>\s*/giu);
  strip(/<meta\b[^>]*\bname\s*=\s*(['"])(?:try)?juice[^'"]*\1[^>]*>\s*/giu);
  strip(/<meta\b[^>]*\bcontent\s*=\s*(['"])[^'"]*tryjuice[^'"]*\1[^>]*>\s*/giu);
  strip(/\n?[ \t]*window\.__(?:JUICE|TRYJUICE)[A-Z0-9_]*\s*=\s*[\s\S]*?;\s*/gu);
  text = text.replace(/\sdata-(?:try)?juice-[a-z0-9_-]+(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?/giu, () => {
    removedBlocks += 1;
    return '';
  });
  return { text, replaced: base.replaced, removedBlocks };
}

function isBinary(file, buffer) {
  if (BINARY_EXTENSIONS.has(extname(file).toLowerCase())) return true;
  return buffer.subarray(0, 8192).includes(0);
}

export function scanBuffer(file, buffer) {
  const options = { codeLike: isCodeLikeFile(file), file };
  if (isBinary(file, buffer)) {
    const printable = buffer.toString('latin1').replace(/[^\x20-\x7e\n\r\t]/g, '\n');
    return scanText(printable, options).map((finding) => ({ ...finding, line: 0, binary: true }));
  }
  return scanText(buffer.toString('utf8'), options);
}

function normalize(path) {
  return path.split('\\').join('/');
}

function walk(target) {
  const abs = resolve(target);
  if (!existsSync(abs)) throw new Error(`Path not found: ${target}`);
  const stat = lstatSync(abs);
  if (stat.isFile()) return [abs];
  if (!stat.isDirectory()) return [];
  const out = [];
  for (const entry of readdirSync(abs, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      out.push(...walk(join(abs, entry.name)));
    } else if (entry.isFile()) {
      out.push(join(abs, entry.name));
    }
  }
  return out;
}

function git(args, options = {}) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, ...options });
}

function readStagedPaths() {
  const raw = execFileSync('git', ['diff', '--cached', '--name-only', '--no-renames', '--diff-filter=ACMRT', '-z'], { maxBuffer: 64 * 1024 * 1024 });
  return raw.toString('utf8').split('\0').filter(Boolean);
}

function resolveUnpushedBase() {
  try {
    return git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}']).trim();
  } catch {
    try {
      git(['rev-parse', '--verify', 'origin/main']);
      return 'origin/main';
    } catch {
      return null;
    }
  }
}

function formatFinding(file, finding) {
  const location = finding.line === 0 ? `${file} [binary-metadata]` : `${file}:${finding.line}`;
  return `${location} [${finding.rule}] sha256:${finding.sha8} len:${finding.length}`;
}

function checkFiles(entries) {
  const findings = [];
  for (const entry of entries) {
    for (const finding of scanBuffer(entry.label, entry.buffer)) {
      findings.push({ ...finding, file: entry.label });
    }
  }
  return findings;
}

function collectPathEntries(paths) {
  const entries = [];
  for (const target of paths) {
    for (const file of walk(target)) {
      const label = normalize(relative(process.cwd(), file)) || basename(file);
      entries.push({ label, buffer: readFileSync(file), abs: file });
    }
  }
  return entries;
}

function collectStagedEntries() {
  const paths = readStagedPaths();
  return paths.map((path) => ({
    label: path,
    buffer: execFileSync('git', ['show', `:${path}`], { maxBuffer: 512 * 1024 * 1024 }),
  }));
}

function collectUnpushedEntries() {
  const base = resolveUnpushedBase();
  if (!base) throw new Error('No upstream or origin/main found; cannot determine unpushed commits to scan.');
  const commits = git(['rev-list', '--reverse', `${base}..HEAD`]).trim().split('\n').filter(Boolean);
  if (!commits.length) {
    console.log(`No unpushed commits in ${base}..HEAD.`);
    return [];
  }
  const entries = [];
  for (const commit of commits) {
    const files = git(['diff-tree', '--root', '--no-commit-id', '--no-renames', '--name-only', '-r', '--diff-filter=ACMRT', '-z', commit]).split('\0').filter(Boolean);
    for (const file of files) {
      const buffer = execFileSync('git', ['show', `${commit}:${file}`], { maxBuffer: 512 * 1024 * 1024 });
      entries.push({ label: `${commit.slice(0, 8)}:${file}`, buffer });
    }
  }
  return entries;
}

function defaultFixTargets() {
  return walk('stitch_bright_ai_design_system').filter((file) => /juice/iu.test(basename(file)) && TEXT_EXTENSIONS.has(extname(file).toLowerCase()));
}

function sanitizeFiles(targets) {
  const files = [];
  for (const target of targets) {
    for (const file of walk(target)) {
      if (TEXT_EXTENSIONS.has(extname(file).toLowerCase())) files.push(file);
    }
  }
  let findingsLeft = 0;
  for (const file of files) {
    const label = normalize(relative(process.cwd(), file)) || basename(file);
    const original = readFileSync(file, 'utf8');
    const isHtml = /\.html?$/iu.test(file);
    const options = { codeLike: isCodeLikeFile(label), file: label };
    const result = isHtml ? sanitizeTryJuiceHtml(original) : sanitizeText(original, options);
    if (result.text !== original) {
      writeFileSync(file, result.text);
      console.log(`sanitized ${label} (secrets=${result.replaced}, metadataOrScripts=${result.removedBlocks ?? 0})`);
    }
    const remaining = scanBuffer(label, Buffer.from(result.text, 'utf8'));
    if (remaining.length) {
      findingsLeft += remaining.length;
      for (const finding of remaining) console.error(`REMAINING ${formatFinding(label, finding)}`);
    }
  }
  if (findingsLeft) process.exitCode = 1;
}

function printHelp() {
  console.log(`Usage:
  node scripts/tryjuice-guard.mjs --check [paths...]
  node scripts/tryjuice-guard.mjs --check --staged
  node scripts/tryjuice-guard.mjs --check --unpushed
  node scripts/tryjuice-guard.mjs --check --range <base>..HEAD
  node scripts/tryjuice-guard.mjs --fix [paths...]

Findings print redacted metadata only (rule, hash prefix, length); raw values are never printed.`);
}

function main() {
  const argv = process.argv.slice(2);
  let mode = 'check';
  let staged = false;
  let unpushed = false;
  let range = null;
  const paths = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--check') mode = 'check';
    else if (arg === '--fix') mode = 'fix';
    else if (arg === '--staged') staged = true;
    else if (arg === '--unpushed') unpushed = true;
    else if (arg === '--range') {
      range = argv[i + 1];
      i += 1;
    } else if (arg === '--help' || arg === '-h') {
      printHelp();
      return;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      paths.push(arg);
    }
  }

  if (mode === 'fix') {
    if (staged || unpushed || range) throw new Error('--fix cannot be combined with --staged/--unpushed/--range');
    const targets = paths.length ? paths : defaultFixTargets();
    sanitizeFiles(targets);
    return;
  }

  let entries;
  if (staged) {
    entries = collectStagedEntries();
  } else if (unpushed) {
    entries = collectUnpushedEntries();
  } else if (range) {
    const commits = git(['rev-list', '--reverse', range]).trim().split('\n').filter(Boolean);
    entries = [];
    for (const commit of commits) {
      const files = git(['diff-tree', '--root', '--no-commit-id', '--no-renames', '--name-only', '-r', '--diff-filter=ACMRT', '-z', commit]).split('\0').filter(Boolean);
      for (const file of files) {
        entries.push({ label: `${commit.slice(0, 8)}:${file}`, buffer: execFileSync('git', ['show', `${commit}:${file}`], { maxBuffer: 512 * 1024 * 1024 }) });
      }
    }
  } else {
    entries = collectPathEntries(paths.length ? paths : ['stitch_bright_ai_design_system', 'Audit']);
  }

  if (!entries.length) {
    console.error('No files scanned; refusing to report success (empty scan).');
    process.exitCode = 1;
    return;
  }

  const findings = checkFiles(entries);
  if (findings.length) {
    for (const finding of findings) console.error(`SECRET ${formatFinding(finding.file, finding)}`);
    console.error(`Blocked: ${findings.length} secret-like value(s) found in ${entries.length} file(s). Run --fix on Juice exports, then re-check.`);
    process.exitCode = 1;
    return;
  }
  console.log(`OK: scanned ${entries.length} file(s); no secret-like values found.`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
