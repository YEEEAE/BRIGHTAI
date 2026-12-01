// F-08 regression: the kernel server import graph must stay acyclic.
//
// The scanned graph is every `.mjs` module under `src/server`. Edges come from
// static imports, re-exports and literal dynamic `import('...')` calls. Before
// this regression landed, `service.mjs` reached `administration.mjs` through a
// call-time `import()` while `administration.mjs` imported `service.mjs`
// statically, which formed exactly one cycle.
//
// The assertions are structural, so they need no database and no build output.

import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const serverRoot = join(root, 'src', 'server');

async function collect(dir, out = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await collect(path, out);
    else if (entry.name.endsWith('.mjs')) out.push(path);
  }
  return out;
}

// Comments are stripped so a documented example never becomes a false edge.
const withoutComments = source => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const SPECIFIER = /(?:^|[^.\w$])(?:import|export)\s+(?:[^'"()]*?\sfrom\s*)?['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

function specifiers(source) {
  const found = [];
  let match;
  SPECIFIER.lastIndex = 0;
  while ((match = SPECIFIER.exec(withoutComments(source)))) {
    const value = match[1] ?? match[2];
    if (value?.startsWith('.')) found.push(value);
  }
  return found;
}

async function buildGraph(files) {
  const known = new Set(files);
  const graph = new Map();
  for (const file of files) {
    const edges = new Set();
    for (const value of specifiers(await readFile(file, 'utf8'))) {
      let target = resolve(dirname(file), value);
      if (!target.endsWith('.mjs')) target += '.mjs';
      // Package or generated imports stay out of the module graph under test.
      if (known.has(target)) edges.add(target);
    }
    graph.set(file, [...edges]);
  }
  return graph;
}

function findCycles(graph) {
  const state = new Map();
  const cycles = new Map();
  const visit = (node, stack) => {
    if (state.get(node) === 'done') return;
    if (state.get(node) === 'open') {
      const cycle = [...stack.slice(stack.indexOf(node)), node];
      cycles.set([...cycle.slice(0, -1)].sort().join('|'), cycle);
      return;
    }
    state.set(node, 'open');
    stack.push(node);
    for (const next of graph.get(node) ?? []) visit(next, stack);
    stack.pop();
    state.set(node, 'done');
  };
  for (const node of graph.keys()) visit(node, []);
  return [...cycles.values()];
}

test('F-08 kernel: server import graph has no cycle and the roster read stays a leaf', async () => {
  const files = await collect(serverRoot);
  assert.ok(files.length > 100, 'the scan must cover the server module tree');

  const graph = await buildGraph(files);
  const cycles = findCycles(graph).map(cycle => cycle.map(file => relative(root, file)).join(' -> '));
  assert.deepEqual(cycles, [], `kernel import cycle reintroduced: ${cycles.join(' | ')}`);

  const service = join(serverRoot, 'kernel', 'service.mjs');
  const administration = join(serverRoot, 'kernel', 'administration.mjs');
  const invitations = join(serverRoot, 'kernel', 'invitations.mjs');

  // The exact edge that formed the cycle. A call-time import is an edge too.
  assert.deepEqual(
    (graph.get(service) ?? []).map(file => relative(root, file)).filter(file => file.endsWith('administration.mjs')),
    [],
    'service.mjs must not reach administration.mjs, statically or at call time',
  );

  // The shared read model is the leaf both callers rely on: no relative imports.
  assert.deepEqual((graph.get(invitations) ?? []).map(file => relative(root, file)), []);
  assert.ok((graph.get(administration) ?? []).includes(invitations), 'administration.mjs must consume the shared read model');

  // The consumer-facing surface is unchanged: the function stays importable from
  // both the leaf and the administration module that used to define it.
  const leaf = await import('../src/server/kernel/invitations.mjs');
  const admin = await import('../src/server/kernel/administration.mjs');
  assert.equal(typeof leaf.invitationState, 'function');
  assert.equal(admin.invitationState, leaf.invitationState);

  // Roster and membership contracts keep the same public names on service.mjs.
  const serviceModule = await import('../src/server/kernel/service.mjs');
  for (const name of ['tenantMembers', 'memberships', 'tenantGuard', 'enforceWorkspaceSso', 'audit', 'dashboard']) {
    assert.equal(typeof serviceModule[name], 'function', `service.mjs must keep exporting ${name}`);
  }
});
