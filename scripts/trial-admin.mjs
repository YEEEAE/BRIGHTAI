// The trial scheduler is the entry point for retention. Administrative
// inspection uses the same limited role and reports only the eligible count.
if (process.argv[2] !== 'list' || process.argv.length !== 3) {
  console.error('Usage: node scripts/trial-admin.mjs list');
  process.exit(2);
}

process.argv.length = 2;
await import('./trial-lifecycle.mjs');
