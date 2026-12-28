import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const routes = [
  ['/solutions/government/', '/resources/saudi-ai-regulatory-tracker/'],
  ['/solutions/finance/', '/resources/ai-risk-register/'],
  ['/solutions/healthcare/', '/knowledge/ai-data-residency-saudi/'],
];

for (const [source, destination] of routes) {
  test(`contextual sector link: ${source} to ${destination}`, () => {
    const html = readFileSync(`dist/client${source}index.html`, 'utf8');
    const related = html.match(/<section[^>]*aria-labelledby="related-title"[\s\S]*?<\/section>/)?.[0];
    assert.ok(related, 'related section must exist');
    assert.ok(related.includes(`href="${destination}"`), 'link must appear in the related section');
    const target = readFileSync(`dist/client${destination}index.html`, 'utf8');
    assert.ok(target.includes(`href="https://brightai.live${destination}"`), 'target must be canonical');
  });
}
