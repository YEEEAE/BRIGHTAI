import test from 'node:test';
import assert from 'node:assert/strict';
import { authDestination, authPageQuery } from '../src/shared/auth-navigation.mjs';
import {
  isLabEntryPath, isLabPath, labEntryPaths, labOverviewPath, labProducts, labRouteForSlug, safeLabReturnTo,
} from '../src/shared/lab-routes.mjs';

const canonicalLabPaths = [labOverviewPath, ...labProducts.map(product => labRouteForSlug(product.slug))];

test('the lab is one path tree with one canonical route per product', () => {
  for (const path of canonicalLabPaths) assert.equal(isLabPath(path), true, path);
  for (const path of ['/app/', '/app/laboratory/', '/lab/', '/products/', '']) {
    assert.equal(isLabPath(path), false, path);
  }
});

test('exactly seven lab routes are public entry points, and nothing deeper is', () => {
  assert.equal(labEntryPaths.length, 7);
  assert.deepEqual([...labEntryPaths].sort(), [...canonicalLabPaths].sort());
  for (const path of labEntryPaths) {
    assert.equal(isLabEntryPath(path), true, path);
    assert.equal(isLabEntryPath(path.slice(0, -1)), true, `bare variant ${path}`);
  }
  for (const path of ['/app/lab/risk-engine/11111111-1111-4111-8111-111111111111/',
    '/app/lab/firewall/extra/', '/app/', '/lab/', '/app/lab/nope/', '']) {
    assert.equal(isLabEntryPath(path), false, String(path));
  }
});

test('safe return paths accept only exact canonical lab routes and UUID asset links', () => {
  for (const path of canonicalLabPaths) assert.equal(safeLabReturnTo(path), path);
  const asset = '/app/lab/risk-engine/11111111-1111-4111-8111-111111111111/';
  assert.equal(safeLabReturnTo(asset), asset);
  for (const value of [null, undefined, '', 'https://evil.example/app/lab/', '//evil.example/app/lab/',
    '/app/lab/firewall/?next=https://evil.example', '/app/lab/firewall/#x', '/app/lab/%66irewall/',
    '/app/lab/firewall/../ledger/', '/app/lab/firewall//', '/app/lab/nope/', '/app/lab/risk-engine/not-a-uuid/',
    '/app/firewall/', '/auth/sign-in/', 'app/lab/', ['/app/lab/']]) {
    assert.equal(safeLabReturnTo(value), labOverviewPath, String(value));
  }
});

test('sign-in keeps the exact product route so the user returns to it after auth', () => {
  const destination = value => authDestination(new URLSearchParams({ returnTo: value }));
  for (const path of canonicalLabPaths) {
    assert.deepEqual(destination(path), { path, auto: true, product: null }, path);
  }
  assert.deepEqual(destination('/app/lab/firewall/?redirect=https://evil.example'),
    { path: labOverviewPath, auto: false, product: null });
  assert.deepEqual(destination('/app/lab/risk-engine/11111111-1111-4111-8111-111111111111/'),
    { path: '/app/lab/risk-engine/11111111-1111-4111-8111-111111111111/', auto: true, product: null });
  assert.deepEqual(destination('/app/lab/nope/'), { path: labOverviewPath, auto: false, product: null });
});

test('legacy trial entry points resolve to the unified lab, never a parallel app', () => {
  const params = value => authDestination(new URLSearchParams(value));
  assert.equal(params({ trial: 'workspace', product: 'ledger' }).path, '/app/lab/ledger/');
  assert.equal(params({ trial: '48h', product: 'firewall' }).path, '/app/lab/firewall/');
  assert.equal(params({ returnTo: '/app/trial/workspace/' }).path, labOverviewPath);
  assert.equal(params({ returnTo: '/app/trial/' }).path, labOverviewPath);
});

test('the auth page query never forwards an unsafe returnTo', () => {
  const query = authPageQuery(new URLSearchParams({ returnTo: 'https://evil.example/app/lab/' }));
  assert.equal(query.get('returnTo'), null);
  assert.equal(query.get('mode'), 'sign-in');
  assert.equal(authPageQuery(new URLSearchParams({ returnTo: '/app/lab/ledger/' })).get('returnTo'), '/app/lab/ledger/');
});
