import test from 'node:test';
import assert from 'node:assert/strict';
import { authDestination } from '../src/shared/auth-navigation.mjs';

test('settings is an exact, safe return destination', () => {
  const destination = value => authDestination(new URLSearchParams({ returnTo: value }));
  assert.deepEqual(destination('/app/settings/'), { path: '/app/settings/', auto: true, product: null });
  for (const value of ['/app/settings/?x=1', '/app/settings/#account', '//example.com/app/settings/']) {
    assert.deepEqual(destination(value), { path: '/app/lab/kernel/', auto: false, product: null });
  }
});
