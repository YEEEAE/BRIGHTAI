// Generate the static resource downloads shipped under public/resources/.
// Uses the real TypeScript builders via the rolldown loader, so the committed
// files are byte-for-byte what the browser generator would produce.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { loadTsModule } from './load-ts-module.mjs';

const root = new URL('..', import.meta.url).pathname;
const out = (...segments) => join(root, 'public', 'resources', ...segments);

const register = await loadTsModule(join(root, 'src/lib/resources/risk-register.ts'));
const policy = await loadTsModule(join(root, 'src/data/resources/policy-generator.ts'));
const docxLib = await loadTsModule(join(root, 'src/lib/resources/docx.ts'));

const versionDir = out('v1.1-2026-12-28');
const policyDir = out('v1.0-2026-12-28');
await mkdir(versionDir, { recursive: true });
await mkdir(policyDir, { recursive: true });

// 1. Real XLSX risk register.
const xlsx = register.buildRiskRegisterXlsx();
await writeFile(join(versionDir, 'ai-risk-register-xlsx-template.xlsx'), xlsx);

// 2. Blank policy template: Markdown + DOCX (fields left as placeholders).
const blank = policy.generatePolicy({
  organization: '', sector: '', size: 'unspecified', tools: [], dataTypes: [],
  approval: 'unspecified', reviewOwner: '', reviewCycle: 'unspecified',
  allowance: 'balanced', sharing: 'approved-tools', policyId: 'POL-AI-001', effectiveDate: '',
});
await writeFile(join(policyDir, 'ai-use-policy-generator-blank-template.md'), policy.policyAsPlainText(blank));
const blankDocx = docxLib.buildDocx({
  title: blank.title, subject: 'قالب سياسة استخدام الذكاء الاصطناعي',
  blocks: [
    ...blank.meta.map(m => ({ kind: 'paragraph', text: `${m.label}: ${m.value}` })),
    ...blank.sections.flatMap(section => [
      { kind: 'heading', level: 1, text: section.title },
      ...section.paragraphs.map(text => ({ kind: 'paragraph', text })),
      ...(section.bullets ? [{ kind: 'list', items: section.bullets }] : []),
    ]),
    { kind: 'note', text: 'حدود الاستخدام: هذه مسودة تنظيمية أولية تحتاج تخصيصًا ومراجعة من المختصين قبل الاعتماد؛ ليست استشارة قانونية ولا وثيقة معتمدة.' },
  ],
});
await writeFile(join(policyDir, 'ai-use-policy-generator-blank-template.docx'), blankDocx);

console.log('generated:', xlsx.length, 'bytes xlsx,', blankDocx.length, 'bytes docx');
