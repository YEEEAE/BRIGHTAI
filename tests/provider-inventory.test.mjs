import test from 'node:test';
import assert from 'node:assert/strict';
import { providerInventory } from '../src/server/kernel/provider-inventory.mjs';

const at = '2026-01-01T00:00:00.000Z';

test('provider inventory exposes methods without provider secrets', () => {
  const rows = providerInventory([
    { id: 'acc-1', providerId: 'credential', accountId: 'user@example.test', createdAt: at, accessToken: 'secret-a', refreshToken: 'secret-b', password: 'hash' },
    { providerId: 'google', createdAt: at, accessToken: 'secret-c' },
  ]);
  assert.deepEqual(rows, [{ providerId: 'credential', createdAt: at }, { providerId: 'google', createdAt: at }]);
  assert.ok(!JSON.stringify(rows).includes('secret'));
  assert.ok(!JSON.stringify(rows).includes('user@example.test'));
});
test('provider inventory rejects unusable payloads', () => {
  assert.equal(providerInventory(null), null);
  assert.equal(providerInventory({}), null);
  assert.equal(providerInventory([]), null);
  assert.equal(providerInventory([{ providerId: 'google' }]), null);
  assert.equal(providerInventory([{ providerId: 'google', createdAt: 'not-a-date' }]), null);
  assert.equal(providerInventory([{ providerId: 'bad provider!', createdAt: at }]), null);
  assert.deepEqual(providerInventory([{ providerId: 'google', createdAt: at }, { providerId: '', createdAt: at }]), [{ providerId: 'google', createdAt: at }]);
  assert.equal(providerInventory(Array.from({ length: 21 }, () => ({ providerId: 'google', createdAt: at }))), null);
});
