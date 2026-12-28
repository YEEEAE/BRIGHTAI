import { appendFileSync, closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, rmdirSync } from 'node:fs';

// A crashed process leaves its lock in place. An operator must reconcile the
// journal and remove that lock explicitly; guessing that it is stale is unsafe.
export async function withJournalLock(file, action) {
  const lock = `${file}.lock`;
  try { mkdirSync(lock, { mode: 0o700 }); }
  catch (error) {
    if (error.code === 'EEXIST') throw new Error('JOURNAL_LOCKED');
    throw error;
  }
  try { return await action(); }
  finally { rmdirSync(lock); }
}

// A local append-only journal. A started attempt with no result remains
// pending and blocks a subsequent run until an operator reconciles it.
export function appendJournal(file, event) {
  const fd = openSync(file, 'a', 0o600);
  try {
    appendFileSync(fd, JSON.stringify(event) + '\n');
    fsyncSync(fd);
  } finally { closeSync(fd); }
}

export function readJournal(file) {
  if (!existsSync(file)) return [];
  const states = new Map();
  for (const line of readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
    const event = JSON.parse(line);
    if (!['ATTEMPT_STARTED', 'ATTEMPT_RESULT'].includes(event.event) || !Array.isArray(event.keys)) {
      throw new Error('INVALID_JOURNAL_EVENT');
    }
    for (const key of event.keys) {
      if (!/^[a-f0-9]{64}$/.test(key)) throw new Error('INVALID_JOURNAL_KEY');
      states.set(key, { idempotencyKey: key, pending: event.event === 'ATTEMPT_STARTED' || event.pending === true,
        accepted: event.event === 'ATTEMPT_RESULT' && event.accepted === true });
    }
  }
  return [...states.values()];
}
