import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, statSync, writeFileSync } from 'node:fs';
const dsn = process.env.DSN;
if (!dsn) { console.error('NO_DSN'); process.exit(2); }
const u = new URL(dsn);
const out = process.argv[2];
const bin = '/opt/homebrew/opt/postgresql@18/bin/pg_dump';
const env = { ...process.env, PGHOST: u.hostname, PGDATABASE: decodeURIComponent(u.pathname.slice(1)), PGUSER: decodeURIComponent(u.username), PGPASSWORD: decodeURIComponent(u.password), PGSSLMODE: 'require' };
const child = spawn(bin, ['-Fc', '--no-owner', '--no-privileges', '-f', out], { env });
let err = ''; child.stderr.on('data', d => err += d);
child.on('exit', code => {
  if (code !== 0) { console.error('DUMP_FAILED', err.split('\n')[0]); process.exit(1); }
  const size = statSync(out).size;
  createReadStream(out).on('data', () => {}).on('end', () => {});
  const h = createHash('sha256'); const s = createReadStream(out);
  s.on('data', d => h.update(d));
  s.on('end', () => {
    const record = { file: out, bytes: size, sha256: h.digest('hex'), host: u.hostname, database: decodeURIComponent(u.pathname.slice(1)), createdAt: new Date().toISOString(), format: 'custom (-Fc), --no-owner --no-privileges' };
    writeFileSync(out + '.manifest.json', JSON.stringify(record, null, 2));
    console.log(JSON.stringify(record));
  });
});
