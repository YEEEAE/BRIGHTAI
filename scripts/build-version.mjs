import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chmodSync, lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative, sep } from 'node:path';

// Records what this build was produced from, next to the server entry point.
// The file is read back by /healthz and /readyz, so a running process can prove the commit
// and dependency set it was built from instead of trusting a deploy label.
// Non-secret by design: commit, build time, Node version, lockfile digest.
const COMMIT = /^[a-f0-9]{40}$/;

function commitFrom(value) {
  const normalized = (value ?? '').trim().toLowerCase();
  return COMMIT.test(normalized) ? normalized : null;
}

const root = new URL('../', import.meta.url);
const manifestPath = 'server/version.json';

export function requiresPinnedRelease() {
  return process.env.RENDER === 'true' || process.env.AIGAS_REQUIRE_PINNED_RELEASE === 'true';
}

function claims() {
  return [process.env.AIGAS_RELEASE_SHA, process.env.RENDER_GIT_COMMIT]
    .filter(value => value !== undefined);
}

function matchesDeclaredRelease(commit) {
  const declared = claims();
  return commit && declared.length > 0
    && (process.env.RENDER !== 'true' || (process.env.AIGAS_RELEASE_SHA && process.env.RENDER_GIT_COMMIT))
    && declared.every(value => commitFrom(value) === commit);
}

function git(...args) {
  return execFileSync('git', ['-c', 'core.fsmonitor=false', ...args], {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

function sourceIdentity(strict) {
  let commit = null;
  let clean = false;
  let gitReadable = false;
  try {
    commit = commitFrom(git('rev-parse', 'HEAD'));
    if (process.env.RENDER === 'true') {
      // Render can mark these tracked, non-executable scripts executable.
      // Restore only their execute bits; status below still checks all bytes.
      for (const name of [
        '.opencode/skills/continuous-learning-v2/scripts/lib/homunculus-dir.sh',
        'Audit/outhers/ga4-coverage-verify-2026-11-17/evidence/live-sweep-cb.sh',
        'Audit/outhers/ga4-coverage-verify-2026-11-17/evidence/live-sweep.sh',
      ]) {
        if (!git('ls-tree', 'HEAD', '--', name).startsWith('100644 blob ')) continue;
        const path = new URL(name, root);
        const stat = lstatSync(path);
        if (stat.isFile() && (stat.mode & 0o111)) chmodSync(path, stat.mode & 0o7666);
      }
    }
    const status = git('status', '--porcelain', '--untracked-files=all');
    clean = status === '';
    gitReadable = true;
    if (strict && !clean) {
      const entries = status.split('\n');
      console.error('release source: dirty entries=%d, node_modules_link=%s',
        entries.length, entries.includes('?? node_modules'));
    }
  } catch {
    // Local builds without Git still produce an artifact, with unknown provenance.
  }
  if (strict && (!clean || !matchesDeclaredRelease(commit))) {
    const diagnostics = {
      gitReadable, headValid: Boolean(commit), clean,
      operatorMatches: Boolean(commit && commitFrom(process.env.AIGAS_RELEASE_SHA) === commit),
      renderMatches: Boolean(commit && commitFrom(process.env.RENDER_GIT_COMMIT) === commit),
    };
    throw new Error('RELEASE_SOURCE_UNVERIFIED ' + JSON.stringify(diagnostics));
  }
  return { commit, clean };
}

function digest(bytes) {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

function lockfileDigest() {
  return digest(readFileSync(new URL('package-lock.json', root)));
}

// Hash paths and contents for the entire deployed output. Exclude the manifest
// itself so its digest can be recomputed at startup.
function artifactDigest(directory) {
  const base = fileURLToPath(directory);
  const hash = createHash('sha256');
  function walk(folder) {
    for (const entry of readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : Number(a.name > b.name))) {
      const path = join(folder, entry.name);
      const name = relative(base, path).split(sep).join('/');
      if (name === manifestPath) continue;
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) hash.update(JSON.stringify([name, digest(readFileSync(path))]) + '\n');
      else throw new Error('RELEASE_ARTIFACT_UNSUPPORTED_ENTRY');
    }
  }
  walk(base);
  return `sha256:${hash.digest('hex')}`;
}

export function verifyReleaseArtifact() {
  const directory = new URL('dist/', root);
  const manifest = JSON.parse(readFileSync(new URL(manifestPath, directory), 'utf8'));
  if (manifest.schema !== 1 || manifest.sourceClean !== true || !commitFrom(manifest.commit)
    || !matchesDeclaredRelease(manifest.commit) || process.env.AIGAS_VERSION_FILE
    || manifest.node !== process.version || manifest.packageLock !== lockfileDigest()
    || manifest.outputDigest !== artifactDigest(directory)) {
    throw new Error('RELEASE_ARTIFACT_UNVERIFIED');
  }
}

export default function buildVersion() {
  let outputDir;
  let source;
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  return {
    name: 'brightai-build-version',
    hooks: {
      'astro:config:done': ({ config }) => { outputDir = config.outDir; },
      'astro:build:start': () => { source = sourceIdentity(requiresPinnedRelease()); },
      'astro:build:done': ({ logger }) => {
        const info = {
          schema: 1,
          version,
          commit: source.commit,
          sourceClean: source.clean,
          builtAt: new Date().toISOString(),
          node: process.version,
          packageLock: lockfileDigest(),
          outputDigest: artifactDigest(outputDir),
        };
        writeFileSync(new URL(manifestPath, outputDir), `${JSON.stringify(info, null, 2)}\n`);
        logger.info(`version.json: ${info.commit ? info.commit.slice(0, 12) : 'commit unknown'}`);
      },
    },
  };
}
