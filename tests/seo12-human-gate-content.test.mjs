import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const product = readFileSync('dist/client/products/human-gate/index.html', 'utf8');

test('Human Gate authority section states the supported scope and key decision boundaries', () => {
  for (const phrase of [
    'كيف تعمل منصة الإشراف البشري',
    'الموافقة وحدها أن التطبيق نفّذ الإجراء',
    'طلب المعلومات',
    'ولا تمنح موافقة',
    'لا يثبت دعم كل أدوات الوكلاء',
    'لا يعني أن كل قرار آلي يحتاج موافقة بشرية',
    'مصفوفة مسؤوليات لجنة الحوكمة',
  ]) assert.ok(product.includes(phrase), `missing supported-scope statement: ${phrase}`);
});

test('Human Gate page links a public checklist and existing supporting guides', () => {
  assert.match(product, /href="\/resources\/human-review-checklist\.md"/);
  assert.match(product, /href="\/governance-lab\/approval-information\/"/);
  assert.match(product, /href="\/governance-lab\/approval-review\/"/);
  assert.ok(existsSync('dist/client/resources/human-review-checklist.md'));
});

test('the protected product title, H1 intent, and canonical remain present', () => {
  assert.match(product, /<title>الرقابة البشرية على قرارات الذكاء الاصطناعي \| AIGAS Human Gate<\/title>/);
  assert.match(product, /rel="canonical" href="https:\/\/brightai\.live\/products\/human-gate\//);
  assert.match(product, /عندما يصبح القرار مهمًا/);
});
