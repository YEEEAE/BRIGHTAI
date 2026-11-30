import { validateRuntimeConfig } from '../src/server/kernel/env.mjs';
const errors = validateRuntimeConfig(process.env);
if (errors.length) {
  for (const error of errors) console.error(error);
  process.exitCode = 1;
} else console.log('Runtime configuration syntax: OK. Readiness and approvals require separate verification.');
