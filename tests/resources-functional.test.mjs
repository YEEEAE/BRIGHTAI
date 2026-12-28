import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { loadTsModule } from '../scripts/load-ts-module.mjs';

const root = resolve('.');
const [readiness, risk, checklist, raci, shaping, pdf, docx, xlsx, csv] = await Promise.all([
  loadTsModule(resolve(root, 'src/data/resources/readiness-questions.ts')),
  loadTsModule(resolve(root, 'src/data/resources/risk-calculator.ts')),
  loadTsModule(resolve(root, 'src/data/resources/security-checklist.ts')),
  loadTsModule(resolve(root, 'src/data/resources/raci.ts')),
  loadTsModule(resolve(root, 'src/lib/resources/arabic-shaping.ts')),
  loadTsModule(resolve(root, 'src/lib/resources/pdf.ts')),
  loadTsModule(resolve(root, 'src/lib/resources/docx.ts')),
  loadTsModule(resolve(root, 'src/lib/resources/xlsx.ts')),
  loadTsModule(resolve(root, 'src/lib/resources/csv.ts')),
]);

const baseRisk = {
  useCase: 'اختبار اصطناعي', likelihood: 1, impact: 1, dataSensitivity: 'public',
  autonomy: 'suggestion', humanReview: 'always', controls: 'strong',
  monitoring: 'continuous', detectability: 'immediate', individualsImpact: 'none',
};
const decodePdfText = bytes => new TextDecoder('latin1').decode(bytes);
const zipEntries = bytes => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const entries = new Map();
  let offset = 0;
  while (offset + 4 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    assert.equal(method, 0, 'resource ZIP entries must remain stored/uncompressed');
    entries.set(decoder.decode(bytes.subarray(nameStart, nameStart + nameLength)),
      decoder.decode(bytes.subarray(dataStart, dataStart + compressedSize)));
    offset = dataStart + compressedSize;
  }
  assert.ok(entries.size > 0, 'expected a readable ZIP local-file directory');
  return entries;
};

test('readiness results link the policy generator to its interactive route', async () => {
  const source = await readFile(resolve(root, 'src/pages/resources/ai-governance-readiness.astro'), 'utf8');
  const results = source.split('<div data-readiness-result hidden aria-live="polite">')[1]?.split('<script type="application/json" id="readiness-model"')[0];
  const related = source.split('<section id="related">')[1]?.split('</section>')[0];
  assert.ok(results && related);
  for (const section of [results, related]) {
    assert.match(section, /href="\/resources\/ai-use-policy-generator\/">مولد سياسة استخدام الذكاء الاصطناعي/);
  }
});

test('readiness bank has 36 unique questions across the required weighted axes', () => {
  assert.equal(readiness.QUESTIONS.length, 36);
  assert.equal(new Set(readiness.QUESTIONS.map(question => question.id)).size, 36);
  assert.deepEqual(readiness.AXES.map(axis => axis.weight), [20, 20, 20, 15, 15, 10]);
  assert.equal(readiness.AXES.reduce((sum, axis) => sum + axis.weight, 0), 100);
  for (const axis of readiness.AXES) {
    assert.equal(readiness.QUESTIONS.filter(question => question.axis === axis.id).length, 6);
  }
});

test('readiness distinguishes zero, unknown, N/A, missing, invalid, and critical gaps', () => {
  const allZero = Object.fromEntries(readiness.QUESTIONS.map(question => [question.id, 0]));
  assert.equal(readiness.scoreReadiness(allZero).overall, 0);
  assert.equal(readiness.scoreReadiness(allZero).criticalRisks.length > 0, true);
  assert.equal(readiness.scoreReadiness(allZero).resultValidity, 'valid');

  const allFour = Object.fromEntries(readiness.QUESTIONS.map(question => [question.id, 4]));
  assert.equal(readiness.scoreReadiness(allFour).overall, 100);
  assert.equal(readiness.scoreReadiness(allFour).validAnswerCount, 36);
  assert.equal(readiness.scoreReadiness(allFour).resultValidity, 'valid');

  const unknown = Object.fromEntries(readiness.QUESTIONS.map(question => [question.id, 'unknown']));
  const unknownResult = readiness.scoreReadiness(unknown);
  assert.equal(unknownResult.overall, null);
  assert.equal(unknownResult.axes.every(axis => axis.answered === 0), true);
  assert.equal(unknownResult.unknownAnswerCount, 36);
  assert.equal(unknownResult.missingAnswerCount, 0);
  assert.equal(unknownResult.resultValidity, 'invalid');

  const allNa = Object.fromEntries(readiness.QUESTIONS.map(question => [question.id, 'na']));
  assert.equal(readiness.scoreReadiness(allNa).overall, null);
  assert.equal(readiness.scoreReadiness({}).overall, null);
  assert.equal(readiness.scoreReadiness(allNa).notApplicableCount, 36);
  assert.equal(readiness.scoreReadiness(allNa).resultValidity, 'invalid');
  assert.equal(readiness.scoreReadiness({}).missingAnswerCount, 36);

  const invalid = { ...allFour, 'GOV-01': Number.NaN, 'DATA-01': Infinity, 'SEC-01': -1, 'RISK-01': 5 };
  const invalidResult = readiness.scoreReadiness(invalid);
  assert.equal(invalidResult.overall, null);
  assert.equal(invalidResult.calculatedScore, 100);
  assert.equal(invalidResult.invalidAnswerCount, 4);
  assert.equal(invalidResult.resultValidity, 'partial');
  assert.match(invalidResult.warnings.join(' '), /غير صالحة/);
  assert.equal(invalidResult.gaps.some(gap => gap.id === 'SEC-01'), false);

  const criticalUnknown = { ...allFour, 'GOV-01': 'unknown' };
  const criticalUnknownResult = readiness.scoreReadiness(criticalUnknown);
  assert.equal(criticalUnknownResult.overall, null);
  assert.equal(criticalUnknownResult.calculatedScore, 100);
  assert.equal(criticalUnknownResult.criticalUnanswered.includes('GOV-01'), true);
  assert.equal(criticalUnknownResult.resultValidity, 'partial');
  assert.equal(criticalUnknownResult.incomplete, true);
});

test('all 25 risk cells use the stated ranges and invalid values fail closed', () => {
  const expected = (score) => score <= 4 ? 'low' : score <= 9 ? 'medium' : score <= 16 ? 'high' : 'critical';
  const grid = risk.matrixGrid();
  assert.equal(grid.length, 5);
  assert.equal(grid.flat().length, 25);
  for (let likelihood = 1; likelihood <= 5; likelihood++) {
    for (let impact = 1; impact <= 5; impact++) {
      const result = risk.scoreRisk({ ...baseRisk, likelihood, impact });
      assert.equal(result.inherent, likelihood * impact);
      assert.equal(result.band, expected(likelihood * impact));
    }
  }
  for (const bad of [0, -1, 1.5, 6, NaN, Infinity]) {
    assert.throws(() => risk.scoreRisk({ ...baseRisk, likelihood: bad }));
  }
  assert.throws(() => risk.scoreRisk({ ...baseRisk, autonomy: 'unknown' }));
});

test('risk signals never silently change inherent score and residual risk is independently checked', () => {
  const clear = risk.scoreRisk({ ...baseRisk, likelihood: 3, impact: 4 });
  const risky = risk.scoreRisk({
    ...baseRisk, likelihood: 3, impact: 4, dataSensitivity: 'sensitive',
    autonomy: 'autonomous', humanReview: 'none', controls: 'none',
    monitoring: 'none', detectability: 'difficult', individualsImpact: 'severe',
  }, { residualLikelihood: 5, residualImpact: 5 });
  assert.equal(clear.inherent, 12);
  assert.equal(risky.inherent, 12);
  assert.ok(risky.hazardPoints > 0);
  assert.equal(risky.residual.score, 25);
  assert.equal(risky.residual.valid, false);
  assert.match(risky.residual.note, /أعلى من المتأصلة/);
  assert.match(risk.DATA_SENSITIVITY.sensitive.detail, /لا يكفي/);
});

test('risk calculator methodology describes escalation by inherent band as well as hazard signals', async () => {
  const criticalWithoutSignals = risk.scoreRisk({ ...baseRisk, likelihood: 5, impact: 5 });
  assert.equal(criticalWithoutSignals.hazardPoints, 0);
  assert.equal(criticalWithoutSignals.escalation, 'stop');
  const source = await readFile(resolve(root, 'src/pages/resources/ai-risk-calculator.astro'), 'utf8');
  assert.match(source, /التصعيد[^<]*تصنيف الدرجة الأولى[^<]*إشارات الخطر/);
  assert.match(source, /الدرجة الحرجة أو مجموع إشارات 18 فأكثر[^<]*اعتماد الإدارة العليا والمراجعة البشرية/);
  assert.match(source, /الدرجة المرتفعة أو مجموع 12 فأكثر[^<]*لجنة الحوكمة/);
  assert.match(source, /الدرجة المتوسطة أو مجموع 6 فأكثر[^<]*معالجة المالك/);
  const choices = [
    ['dataSensitivity', risk.DATA_SENSITIVITY], ['autonomy', risk.AUTONOMY],
    ['humanReview', risk.HUMAN_REVIEW], ['controls', risk.CONTROLS],
    ['monitoring', risk.MONITORING], ['detectability', risk.DETECTABILITY],
    ['individualsImpact', risk.INDIVIDUALS_IMPACT],
  ];
  let candidates = [{ ...baseRisk }];
  for (const [field, options] of choices) {
    candidates = candidates.flatMap(candidate => Object.keys(options).map(value => ({ ...candidate, [field]: value })));
  }
  for (const [points, expected] of [[5, 'none'], [6, 'single_owner'], [11, 'single_owner'], [12, 'governance_committee'], [17, 'governance_committee'], [18, 'stop']]) {
    const input = candidates.find(candidate => risk.scoreRisk(candidate).hazardPoints === points);
    assert.ok(input, `missing fixture for ${points} signal points`);
    assert.equal(risk.scoreRisk(input).escalation, expected);
  }
  for (const [likelihood, impact, expected] of [[2, 3, 'single_owner'], [3, 4, 'governance_committee'], [5, 5, 'stop']]) {
    assert.equal(risk.scoreRisk({ ...baseRisk, likelihood, impact }).escalation, expected);
  }
  const highSignals = candidates.find(candidate => risk.scoreRisk(candidate).hazardPoints === 18);
  assert.equal(risk.scoreRisk({ ...highSignals, likelihood: 2, impact: 3 }).escalation, 'stop');
});

test('security checklist and default RACI have usable coverage and catch missing assignments', () => {
  assert.ok(checklist.CHECK_ITEMS.length >= 40);
  assert.equal(new Set(checklist.CHECK_ITEMS.map(item => item.id)).size, checklist.CHECK_ITEMS.length);
  assert.equal(raci.validateRaci(raci.DEFAULT_RACI).valid, true);
  const invalid = { ...raci.DEFAULT_RACI, approve_case: { owner: 'A' } };
  const result = raci.validateRaci(invalid);
  assert.equal(result.valid, false);
  assert.ok(result.issues.some(issue => issue.kind === 'missing_responsible'));
  assert.ok(result.issues.some(issue => issue.kind === 'multiple_accountable') === false);
});

test('Arabic shaping preserves logical text and lam-alef is only formed for lam plus alef', () => {
  const phrase = 'الذكاء الاصطناعي في المملكة العربية السعودية';
  const shaped = shaping.shapeText(phrase);
  assert.equal(shaped.logical.map(item => item.source).join(''), phrase);
  assert.equal(shaped.logical.some(item => item.source === 'كا'), false);
  assert.equal(shaping.shapeToVisual('AI Firewall — جدار حماية الذكاء الاصطناعي').includes('AI Firewall'), true);
  assert.equal(shaping.shapeToVisual('لا').length, 1);

  const cases = [
    'الذكاء الاصطناعي',
    'السعودية 2026',
    'AIGAS (حوكمة)',
    'A (outer (عربي) end) Z',
    'مُرَاجَعَة',
    'لا إله',
  ];
  const script = [
    'import json, sys, arabic_reshaper',
    'from bidi.algorithm import get_display',
    'reshaper = arabic_reshaper.ArabicReshaper(configuration={"delete_harakat": False, "support_ligatures": True, "shift_harakat_position": True})',
    'for text in json.load(sys.stdin):',
    ' print(json.dumps(get_display(reshaper.reshape(text)), ensure_ascii=False))',
  ].join('\n');
  const child = spawnSync('python3', ['-c', script], {
    input: JSON.stringify(cases),
    encoding: 'utf8',
  });
  assert.equal(child.status, 0, child.stderr);
  const oracle = child.stdout.trim().split('\n').map(value => JSON.parse(value));
  for (const [index, text] of cases.entries()) {
    const actual = shaping.shapeToVisual(text);
    assert.equal(actual, oracle[index], `Arabic visual order differs for: ${text}; got ${[...actual].map(c => c.codePointAt(0).toString(16)).join(',')}; expected ${[...oracle[index]].map(c => c.codePointAt(0).toString(16)).join(',')}`);
  }
});

test('DOCX and XLSX exports are valid stored ZIP packages with Arabic RTL and working workbook features', () => {
  const arabic = 'سياسة استخدام الذكاء الاصطناعي — AI governance policy';
  const docEntries = zipEntries(docx.buildDocx({
    title: arabic,
    subject: 'اختبار اصطناعي',
    blocks: [
      { kind: 'heading', level: 1, text: 'نطاق السياسة' },
      { kind: 'paragraph', text: 'تُراجع السياسة دوريًا؛\nmixed RTL/LTR: ISO/IEC 42001.' },
      { kind: 'list', items: ['تصنيف البيانات', 'مراجعة بشرية'] },
      { kind: 'table', header: ['الخطر', 'المعالجة'], rows: [['تسرب بيانات', 'تقليل البيانات']] },
    ],
  }));
  assert.ok(docEntries.has('[Content_Types].xml'));
  assert.ok(docEntries.has('word/document.xml'));
  assert.ok(docEntries.has('word/styles.xml'));
  const documentXml = docEntries.get('word/document.xml');
  assert.match(documentXml, /<w:bidi\/>/);
  assert.match(documentXml, /<w:bidiVisual\/>/);
  assert.match(documentXml, /سياسة استخدام الذكاء الاصطناعي/);
  assert.match(documentXml, /ISO\/IEC 42001/);
  assert.match(documentXml, /<w:tbl>/);
  assert.match(documentXml, /<w:br\/>/);

  const bookEntries = zipEntries(xlsx.buildXlsx({
    sheets: [{
      name: 'سجل المخاطر',
      columns: [{ header: 'الخطر' }, { header: 'الاحتمالية' }, { header: 'الأثر' }, { header: 'المجموع' }],
      rows: [{ cells: [{ text: 'تسرب بيانات' }, { number: 3 }, { number: 4 }, { formula: 'B2*C2' }] }],
      rightToLeft: true,
      freezeHeader: true,
      autofilter: true,
      validations: [{ range: 'B2:B20', list: ['1', '2', '3', '4', '5'], allowBlank: false }],
      conditionalFormats: [{
        range: 'D2:D20',
        rules: [{ type: 'expression', formula: 'D2>=15', fill: 'red' }],
      }],
    }],
  }));
  assert.ok(bookEntries.has('[Content_Types].xml'));
  assert.ok(bookEntries.has('xl/workbook.xml'));
  const sheetXml = bookEntries.get('xl/worksheets/sheet1.xml');
  assert.match(sheetXml, /rightToLeft="1"/);
  assert.match(sheetXml, /state="frozen"/);
  assert.match(sheetXml, /<autoFilter/);
  assert.match(sheetXml, /<dataValidation/);
  assert.match(sheetXml, /<conditionalFormatting/);
  assert.match(sheetXml, /<f>B2\*C2<\/f>/);
  assert.match(sheetXml, /تسرب بيانات/);
});

test('CSV cells stay quoted and spreadsheet formula prefixes are neutralized', () => {
  assert.equal(csv.safeCsvCell('normal, text'), '"normal, text"');
  assert.equal(csv.safeCsvCell('say "hello"'), '"say ""hello"""');
  for (const value of ['=1+1', '+SUM(A1:A2)', '-1+1', '@SUM(A1:A2)', '\t=1+1']) {
    assert.ok(csv.safeCsvCell(value).startsWith('"\''));
  }
  assert.equal(csv.safeCsvCell(12), '12');
});

test('PDF is structurally emitted with embedded TrueType, ToUnicode, ActualText and multi-page layout', async t => {
  globalThis.fetch = async url => new Response(await readFile(
    String(url).includes('600') ? resolve(root, 'public/fonts/plex-arabic-600.ttf') : resolve(root, 'public/fonts/plex-arabic-400.ttf'),
  ));
  const paragraph = 'حوكمة الذكاء الاصطناعي في المملكة العربية السعودية — ISO/IEC 42001:2023؛ نسبة الجاهزية 85%.';
  const document = {
    title: 'تقرير حوكمة',
    blocks: [
      { kind: 'paragraph', text: paragraph },
      { kind: 'tableRow', cells: ['المخاطر المتبقية', '12 من 25'] },
      ...Array.from({ length: 500 }, (_, index) => ({
        kind: 'paragraph', text: `${index + 1}. حماية البيانات الشخصية وإدارة المخاطر (Risk Management).`,
      })),
    ],
  };
  const bytes = await pdf.buildPdf(document);
  const source = decodePdfText(bytes);
  const outputDirectory = await mkdtemp(join(tmpdir(), 'brightai-resource-pdf-'));
  t.after(() => rm(outputDirectory, { recursive: true, force: true }));
  const outputPath = join(outputDirectory, 'seo19-synthetic-validation.pdf');
  await (await import('node:fs/promises')).writeFile(outputPath, bytes);
  assert.equal(source.startsWith('%PDF-1.7'), true);
  assert.match(source, /\/Subtype \/Type0/);
  assert.match(source, /\/Encoding \/Identity-H/);
  assert.match(source, /\/ToUnicode/);
  assert.match(source, /\/FontFile2/);
  assert.match(source, /\/ActualText/);
  assert.match(source, /\/W \[0 \[/);
  assert.match(source, /startxref\n\d+\n%%EOF/);
  assert.ok((source.match(/\/Type \/Page\b/g) ?? []).length > 10);
  assert.match(source, /00490053004F002F004900450043002000340032003000300031003A0032003000320033/);

  const extraction = spawnSync('python3', ['-c', [
    'import fitz, json, sys',
    'doc = fitz.open(sys.argv[1])',
    'text = "\\\\n".join(page.get_text() for page in doc)',
    'pix = doc[0].get_pixmap(matrix=fitz.Matrix(1, 1), alpha=False)',
    'pix.save(sys.argv[2])',
    'print(json.dumps({"pages": len(doc), "text": text}, ensure_ascii=False))',
  ].join('\n'), outputPath, `${outputPath}.png`], { encoding: 'utf8' });
  assert.equal(extraction.status, 0, extraction.stderr);
  const extracted = JSON.parse(extraction.stdout);
  assert.ok(extracted.pages > 10);
  const normalizedExtracted = extracted.text.replace(/\s+/gu, '');
  for (const text of [paragraph, 'المخاطر المتبقية', 'حماية البيانات الشخصية وإدارة المخاطر', 'ISO/IEC 42001:2023', '85%']) {
    const normalizedText = text.replace(/\s+/gu, '');
    assert.ok(normalizedExtracted.includes(normalizedText), `PDF text extraction lost or corrupted: ${text}`);
  }
  assert.ok((await readFile(`${outputPath}.png`)).byteLength > 10_000, 'rendered PDF page should contain visible content');
});
