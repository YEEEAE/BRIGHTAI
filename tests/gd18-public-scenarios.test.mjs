import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { test } from 'node:test';
import { governanceProducts, governanceScenarios } from '../src/data/governance-scenarios.mjs';

test('public scenarios have unique IDs and connect to existing product pages and lab entries', async () => {
  const products = Object.keys(governanceProducts);
  assert.equal(governanceScenarios.length, 7);
  assert.equal(new Set(governanceScenarios.map(({ id }) => id)).size, governanceScenarios.length);
  assert.deepEqual([...new Set(governanceScenarios.map(({ product }) => product))].sort(), products.sort());
  for (const { product, next } of governanceScenarios) {
    assert.ok(Object.hasOwn(governanceProducts, next));
    const publicPage = next === 'kernel' ? 'kernel' : `products/${next}`;
    await access(new URL(`../src/pages/${publicPage}.astro`, import.meta.url));
    await access(new URL(`../src/pages/app/${product}/index.astro`, import.meta.url));
  }
});
