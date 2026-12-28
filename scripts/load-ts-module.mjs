// Bundle a TypeScript entry for Node-based validation scripts.
// Uses the rolldown dependency already shipped with Vite; no new packages.
import { build } from 'rolldown';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function loadTsModule(entry) {
  const dir = await mkdtemp(join(tmpdir(), 'brightai-ts-'));
  const outfile = join(dir, 'module.mjs');
  await build({ input: entry, output: { file: outfile, format: 'esm' }, platform: 'node', external: ['playwright'] });
  return import(outfile);
}
