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

test('Secure Chat answer distinguishes the current build from conceptual source retrieval', {
  skip: existsSync(dist) ? false : 'run npm run build first',
}, () => {
  const document = parse(readFileSync(join(dist, 'products/secure-chat/index.html'), 'utf8'));
  let answer;
  walk(document, node => {
    if (node.nodeName === 'section' && node.attrs?.some(attr => attr.name === 'id' && attr.value === 'answer-brief')) answer = node;
  });
  assert.ok(answer, 'answer brief exists in initial HTML');
  const text = flattenText(answer);
  assert.match(text, /لا تسترجع مصادر مؤسسية/);
  assert.match(text, /بيانات اصطناعية/);
  assert.doesNotMatch(text, /ثم ترتبط الإجابة بمراجع يمكن فتحها بحسب الصلاحية/);
  let trial;
  walk(answer, node => {
    if (node.nodeName === 'article' && flattenText(node).includes('كيف يختبر الفريق Secure Chat قبل التعاقد؟')) trial = node;
  });
  assert.ok(trial, 'trial answer is present');
  const trialText = flattenText(trial);
  assert.match(trialText, /بيانات اصطناعية/);
  assert.match(trialText, /تنقيح المدخل أو حجبه/);
  assert.match(trialText, /فحص الرد/);
  assert.match(trialText, /لا يمكن اختبار استرجاع مراجع مؤسسية في النسخة الحالية/);
  assert.doesNotMatch(trialText, /اختلاف المصدرين/);
});

test('the Firewall buyer comparison has a stable visible answer in built HTML', {
  skip: existsSync(dist) ? false : 'run npm run build first',
}, () => {
  const document = parse(readFileSync(join(dist, 'products/firewall/index.html'), 'utf8'));
  let answer;
  walk(document, node => {
    if (node.nodeName === 'article' && node.attrs?.some(attr => attr.name === 'id' && attr.value === 'firewall-vs-waf')) answer = node;
  });
  assert.ok(answer, 'buyer comparison anchor exists in initial HTML');
  const text = flattenText(answer);
  assert.match(text, /ما الفرق بين جدار حماية الذكاء الاصطناعي وجدار حماية تطبيقات الويب/);
  assert.match(text, /لا يحل أحدهما محل الآخر/);
  assert.match(text, /لا يضمن الفحص اكتشاف جميع الهجمات/);
});

test('enterprise answer does not promise compliance from a checklist', {
  skip: existsSync(dist) ? false : 'run npm run build first',
}, () => {
  const document = parse(readFileSync(join(dist, 'solutions/enterprise/index.html'), 'utf8'));
  let section;
  walk(document, node => {
    if (node.nodeName === 'section' && node.attrs?.some(attr => attr.name === 'aria-labelledby' && attr.value === 'direct-answer-title')) section = node;
  });
  assert.ok(section, 'visible direct-answer section exists');
  const text = flattenText(section);
  assert.doesNotMatch(text, /تضمن الشركة الالتزام بأن تحدد/);
  assert.match(text, /تدعم الشركة الالتزام بتحديد/);
});

test('product purchase FAQ distinguishes introductory prices from an approved offer', {
  skip: existsSync(dist) ? false : 'run npm run build first',
}, () => {
  const document = parse(readFileSync(join(dist, 'products/index.html'), 'utf8'));
  let section;
  walk(document, node => {
    if (node.nodeName === 'section' && node.attrs?.some(attr => attr.name === 'aria-labelledby' && attr.value === 'faq-products-3')) section = node;
  });
  assert.ok(section, 'visible purchase FAQ exists');
  const text = flattenText(section);
  assert.match(text, /مبالغ بداية تسويقية/);
  assert.match(text, /ليست عرضًا تعاقديًا/);
});
