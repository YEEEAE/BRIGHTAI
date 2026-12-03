import { randomUUID } from 'node:crypto';

// Fixed event names only. No request URL, user profile, credentials or provider output.
export function authEvents() {
  const correlationId = randomUUID();
  return event => console.info(JSON.stringify({ component: 'auth', event, correlationId }));
}
