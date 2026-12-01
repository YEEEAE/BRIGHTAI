import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { releaseClaimReason } from './build-version.mjs';

// Run from the source root. The manifest deliberately excludes environment files,
// dependencies, generated output, Git metadata and customer data.
//
// Every release response must carry the full commit it describes, otherwise the
// hashes below cannot be tied to a revision and no deploy evidence built on them
// can be accepted. The commit is therefore part of the manifest itself, and a
// tree whose commit cannot be read — or a tree whose AIGAS_RELEASE_SHA names a
// different release — is refused instead of being archived with partial identity.
const REASON = 'RELEASE_MANIFEST_UNVERIFIED';

function refuse(reason) {
  console.error(`${REASON}:${reason}`);
  process.exit(2);
}

function git(...args) {
  return execFileSync('git', ['-c', 'core.fsmonitor=false', '-c', 'safe.directory=*', ...args], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

let commit;
let clean;
try {
  commit = git('rev-parse', 'HEAD').toLowerCase();
  if (!/^[a-f0-9]{40}$/.test(commit)) refuse('commit_unparsed');
  // A dirty tree is allowed: this manifest exists to hash what is on disk. The
  // flag is recorded so a reader can require a clean tree for its own purpose.
  clean = git('status', '--porcelain', '--untracked-files=all') === '';
} catch {
  refuse('git_unavailable');
}

const claimed = releaseClaimReason(commit);
if (claimed) refuse(claimed);

const roots = ['package.json', 'package-lock.json', 'astro.config.mjs', 'render.yaml', 'scripts', 'src', 'public', 'migrations'];
const files = [];
async function visit(path) {
  const entries = await readdir(path, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOTDIR') return null;
    throw error;
  });
  if (!entries) {
    const bytes = await readFile(path);
    files.push({ path, sha256: createHash('sha256').update(bytes).digest('hex') });
    return;
  }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    if (entry.isSymbolicLink()) throw new Error(`Symlink not supported: ${join(path, entry.name)}`);
    if (entry.isFile() || entry.isDirectory()) await visit(join(path, entry.name));
  }
}
for (const root of roots) await visit(root);
const pkg = JSON.parse(await readFile('package.json', 'utf8'));
console.log(JSON.stringify({ schema: 1, package: pkg.name, version: pkg.version, node: pkg.engines.node,
  commit, sourceClean: clean, scope: 'local-candidate-unsigned', lockfile: 'package-lock.json', files }, null, 2));
