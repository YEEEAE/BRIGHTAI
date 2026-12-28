import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'parse5';

const dist = join(process.cwd(), 'dist', 'client');
const flattenText = node => (node.childNodes ?? [])
  .map(child => child.nodeName === '#text' ? child.value : flattenText(child))
  .join(' ')
  .replace(/\s+/g, ' ')
  .trim();

function walk(node, visit) {
  visit(node);
  for (const child of node.childNodes ?? []) walk(child, visit);
  if (node.content) walk(node.content, visit);
}

test('the ChatGPT data-safety answer is visible, extractable, and source-attributed in built HTML', {
  skip: existsSync(dist) ? false : 'run npm run build first',
}, () => {
  const html = readFileSync(join(dist, 'knowledge/protect-company-data-chatgpt/index.html'), 'utf8');
  const document = parse(html);
  const nodes = [];
  walk(document, node => nodes.push(node));
  const section = nodes.find(node => node.nodeName === 'section'
    && node.attrs?.some(attr => attr.name === 'id' && attr.value === 'data-safety-answer'));

  assert.ok(section, 'answer section exists in initial HTML');
  assert.match(flattenText(section), /هل البيانات آمنة مع ChatGPT؟/);
  assert.match(flattenText(section), /لا يمكن الحكم على أمان البيانات من اسم ChatGPT وحده/);
  const links = [];
  walk(section, node => {
    if (node.nodeName === 'a') links.push(node.attrs?.find(attr => attr.name === 'href')?.value);
  });
  assert.ok(links.includes('https://openai.com/policies/row-privacy-policy/'));
  assert.ok(links.some(href => href?.includes('dgp.sdaia.gov.sa')));
});

test('the dedicated responsibility-evidence matrix has exactly one built route', {
  skip: existsSync(dist) ? false : 'run npm run build first',
}, () => {
  const route = 'resources/responsibility-evidence-matrix';
  assert.ok(existsSync(join(dist, route, 'index.html')));
  const duplicates = readdirSync(join(dist, 'resources'))
    .filter(name => /^responsibility-evidence-matrix(?:\s+\d+)?$/.test(name));
  assert.deepEqual(duplicates, ['responsibility-evidence-matrix']);
});
