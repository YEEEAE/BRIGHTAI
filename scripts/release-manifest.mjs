import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

// Run from the source root. The manifest deliberately excludes environment files,
// dependencies, generated output, Git metadata and customer data.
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
  scope: 'local-candidate-unsigned', lockfile: 'package-lock.json', files }, null, 2));
