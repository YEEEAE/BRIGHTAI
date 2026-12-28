// SEO-16 — Brand consistency gate regression tests.
// The built-site check runs against `dist/client` and fails on any technical
// blocker: unverified org fields, wrong product count, wrong brand name,
// invented person/reviewer, or @id collision. Editorial warnings never fail.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { evaluateBrandConsistency } from '../scripts/seo-brand-consistency-gate.mjs';

const dist = new URL('../dist/client/', import.meta.url).pathname;
const hasBuild = existsSync(join(dist, 'index.html'));

function mutatedCopy(relativeFile, mutate) {
  const root = mkdtempSync(join(tmpdir(), 'brand-gate-'));
  cpSync(dist, root, { recursive: true });
  const file = join(root, relativeFile);
  writeFileSync(file, mutate(readFileSync(file, 'utf8')));
  return root;
}

test('built site passes the brand consistency gate with zero blockers', { skip: !hasBuild }, () => {
  const result = evaluateBrandConsistency();
  assert.equal(result.status, 'PASS', JSON.stringify(result.blockers, null, 2));
  assert.equal(result.products, 5);
  assert.equal(result.pages, 90);
  assert.equal(result.blockers.length, 0);
});

test('adding an unverified sameAs or legalName fails the gate', { skip: !hasBuild }, () => {
  const root = mutatedCopy('index.html', html => html
    .replace('"@type":"Organization"', '"@type":"Organization","sameAs":["https://x.com/other"],"legalName":"Fake LLC"'));
  try {
    const result = evaluateBrandConsistency({ dist: root });
    assert.equal(result.status, 'FAIL');
    assert.ok(result.blockers.some(blocker => blocker.type === 'UNVERIFIED_ORG_FIELD'));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a product page without its own SoftwareApplication fails', { skip: !hasBuild }, () => {
  const root = mutatedCopy('products/firewall/index.html', html => html
    .replace('"@id":"https://brightai.live/products/firewall/#software"', '"@id":"https://brightai.live/products/other/#software"'));
  try {
    const result = evaluateBrandConsistency({ dist: root });
    assert.equal(result.status, 'FAIL');
    assert.ok(result.blockers.some(blocker => blocker.path === '/products/firewall/'));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a Person node inside an authors page is rejected', { skip: !hasBuild }, () => {
  const root = mutatedCopy('authors/index.html', html => html
    .replace('"@graph":[', '"@graph":[{"@type":"Person","@id":"https://brightai.live/#person","name":"Invented"},'));
  try {
    const result = evaluateBrandConsistency({ dist: root });
    assert.equal(result.status, 'FAIL');
    assert.ok(result.blockers.some(blocker => blocker.type === 'AUTHOR_PERSON_ENTITY'));
  } finally { rmSync(root, { recursive: true, force: true }); }
});
