import { appendFileSync, closeSync, existsSync, fsyncSync, openSync, readFileSync } from 'node:fs';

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
      states.set(key, { idempotencyKey: key, pending: event.event === 'ATTEMPT_STARTED',
        accepted: event.event === 'ATTEMPT_RESULT' && event.accepted === true });
    }
  }
  return [...states.values()];
}
