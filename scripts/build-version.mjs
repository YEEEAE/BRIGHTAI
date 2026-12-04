import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative, sep } from 'node:path';
import { SERVICE_NAME, canonicalNodeService, evaluateOriginService, isolatedStagingOrigin } from '../src/shared/origin-contract.mjs';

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

// Same contract as src/server/kernel/version.mjs: a platform commit
// (RENDER_GIT_COMMIT) is itself a valid claim, and AIGAS_RELEASE_SHA is an
// optional operator claim that must agree when present. Requiring both on
// Render made every deploy depend on manually duplicating a value the platform
// already attested, so a missing dashboard variable blocked the build.
function matchesDeclaredRelease(commit) {
  const declared = claims();
  return Boolean(commit) && declared.length > 0
    && declared.every(value => commitFrom(value) === commit);
}

// An operator claim is not a hint: setting AIGAS_RELEASE_SHA says "this artifact
// is that release". When it names a different commit than the one that was
// checked out, the build cannot be shipped as that release, so the disagreement
// is refused at build time instead of being discovered when the process refuses
// to become ready. It applies off-platform too: a stale exported value must fail
// the build, not silently produce an artifact with unresolvable provenance.
// The value never reaches the reason code verbatim; only 40-hex claims and
// short identifier-shaped strings do, so a pasted secret cannot land in a log.
const CLAIM_VALUE = /^[a-z0-9._-]{1,64}$/;

function claimValue(value) {
  return CLAIM_VALUE.test(value) ? value : 'invalid';
}

export function releaseClaimReason(commit) {
  const raw = process.env.AIGAS_RELEASE_SHA;
  if (raw === undefined) return null;
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return 'release_sha_missing_value';
  const claimed = commitFrom(normalized);
  if (!claimed) return `release_sha_invalid(claimed=${claimValue(normalized)})`;
  if (!commit) return `release_sha_unbound(claimed=${claimed})`;
  if (claimed !== commit) return `release_sha_mismatch(built=${commit},claimed=${claimed})`;
  return null;
}

function git(...args) {
  // The checkout is platform-owned but may be owned by a different user than the
  // build process. These are read-only queries, so trust the working tree instead
  // of failing the whole build on Git's ownership guard.
  return execFileSync('git', ['-c', 'core.fsmonitor=false', '-c', 'safe.directory=*', ...args], {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
}

// Returns { commit, clean } plus refuses an artifact whose provenance cannot be
// tied to one commit: always when AIGAS_RELEASE_SHA names a different release,
// and otherwise in strict mode. The reason code names the failed check so a
// deploy log is actionable; it carries only SHAs and paths, never configuration
// values.
export function sourceIdentity(strict) {
  let commit = null;
  let clean = false;
  let reason = null;
  let claimedRelease = null;
  // Read before Git runs: a named release is binding even when the checkout
  // cannot be inspected, because then the claim is the only identity available
  // and it cannot be confirmed.
  const namedRelease = process.env.AIGAS_RELEASE_SHA !== undefined;
  try {
    commit = commitFrom(git('rev-parse', 'HEAD'));
    claimedRelease = releaseClaimReason(commit);
    // Render's checkout can mark tracked, non-executable scripts executable in
    // its own working tree. The execute bit belongs to the host that unpacked
    // the files, not to the source the artifact is built from, so it is not
    // evidence that the tree diverged from the commit. It is ignored only for
    // this platform query: committed modes already live in HEAD, and content,
    // additions, deletions and renames are still compared byte for byte. The
    // check previously kept a hand-maintained list of paths to chmod back, so
    // moving a script (skills -> skills.disabled) silently left the tree dirty
    // and failed every deploy.
    const status = git(
      ...(process.env.RENDER === 'true' ? ['-c', 'core.fileMode=false'] : []),
      'status', '--porcelain', '--untracked-files=all',
    );
    clean = status === '';
    if (!commit) reason = 'commit_unparsed';
    else if (claimedRelease) reason = claimedRelease;
    else if (!clean) reason = `dirty_tree(${status.split('\n').slice(0, 5).join(',')})`;
    else if (claims().length === 0) reason = 'no_claim';
    else if (!matchesDeclaredRelease(commit)) {
      reason = `claim_mismatch(head=${commit},claims=${claims().map(value => commitFrom(value) ?? 'invalid').join(',')})`;
    } else {
      // One Node origin: an artifact built for a service the blueprint does not
      // name would make a second origin deployable. Absent platform service
      // metadata (local, CI, isolated fixture) is not a mismatch.
      const origin = evaluateOriginService({
        blueprintText: blueprintText(),
        observedService: process.env.RENDER_SERVICE_NAME,
        required: true,
      });
      // The public static site builds the same Astro project but publishes only
      // dist/client. It is not a Node origin; keep all source checks above and
      // permit only the existing Render static-site identity here.
      const publicStaticSite = process.env.RENDER_SERVICE_ID === 'srv-d7m5bcjbc2fs73826v20'
        && process.env.RENDER_SERVICE_NAME === 'brightai-4x39';
      const isolatedStaging = isolatedStagingOrigin(process.env);
      if (origin.mismatch && !publicStaticSite && !isolatedStaging) reason = `origin_service_mismatch(observed=${origin.observed},canonical=${origin.canonical})`;
    }
  } catch {
    // Local builds without Git still produce an artifact, with unknown provenance.
    reason ??= 'git_unavailable';
  }
  // A named release that disagrees with the built commit is fatal on every
  // build, not only under the pinned-release gate.
  if ((strict || namedRelease) && reason) throw new Error(`RELEASE_SOURCE_UNVERIFIED:${reason}`);
  return { commit, clean };
}

function digest(bytes) {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

// The blueprint is the single declaration of which service is the Node origin.
// A missing or unreadable file is treated as "no declaration" so a local build
// or an isolated fixture is not failed for lacking deployment metadata.
function blueprintText() {
  try {
    return readFileSync(new URL('render.yaml', root), 'utf8');
  } catch {
    return null;
  }
}

function originSnapshot() {
  const observed = SERVICE_NAME.test(process.env.RENDER_SERVICE_NAME ?? '') ? process.env.RENDER_SERVICE_NAME : null;
  try {
    const service = canonicalNodeService(blueprintText());
    const staging = isolatedStagingOrigin(process.env);
    return { service, observedService: observed, matches: observed ? observed === service : null,
      ...(staging ? { isolatedStagingHost: staging.host } : {}) };
  } catch {
    return { service: null, observedService: observed, matches: null };
  }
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
  // Name the operator claim disagreement before the generic verdict so a deploy
  // log says which SHA was claimed instead of only that something was unverified.
  const claim = commitFrom(manifest.commit) ? releaseClaimReason(commitFrom(manifest.commit)) : null;
  if (claim) throw new Error(`RELEASE_ARTIFACT_UNVERIFIED:${claim}`);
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
          // Which service this artifact was built for, per render.yaml. The
          // runtime service is reported separately by /readyz service.name, so a
          // deploy to a second Node origin is visible rather than assumed.
          origin: originSnapshot(),
        };
        writeFileSync(new URL(manifestPath, outputDir), `${JSON.stringify(info, null, 2)}\n`);
        logger.info(`version.json: ${info.commit ? info.commit.slice(0, 12) : 'commit unknown'}`);
      },
    },
  };
}
