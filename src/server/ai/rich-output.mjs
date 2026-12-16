// R12.7 — Rich Structured AI Output protocol (server-validated semantic blocks).
//
// The model never emits HTML, JavaScript, CSS or executable markup. It returns
// the strict product JSON contract; this module maps validated fields plus
// deterministic results into a typed block list that a safe renderer displays.
// Every string is plain text and is escaped by DOM textContent on the client.

import { z } from 'zod';
import { KernelError } from '../kernel/core.mjs';

export const RICH_OUTPUT_VERSION = '1.0';

const sanitize = value => String(value)
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
  .replace(/</g, '‹').replace(/>/g, '›')
  .replace(/\b(?:javascript|data|vbscript)\s*:/gi, '')
  .trim();

const text = (max = 800) => z.string().trim().min(1).max(max).transform(sanitize);
const textList = (maxItems, maxLength) => z.array(text(maxLength)).max(maxItems);
const hashRef = z.string().regex(/^[0-9a-f]{64}$/);

export const richBlockSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('summary'), text: text(1200) }),
  z.strictObject({
    type: z.literal('finding'), title: text(160), description: text(900),
    severity: z.enum(['low', 'medium', 'high']), evidence_refs: z.array(text(120)).max(10),
  }),
  z.strictObject({
    type: z.literal('table'), columns: z.array(text(80)).min(2).max(6),
    rows: z.array(z.array(text(400)).min(1).max(6)).max(20),
  }),
  z.strictObject({ type: z.literal('recommendations'), items: textList(10, 600) }),
  z.strictObject({ type: z.literal('checklist'), items: textList(12, 400) }),
  z.strictObject({
    type: z.literal('key_values'),
    items: z.array(z.strictObject({ label: text(120), value: text(400) })).max(12),
  }),
  z.strictObject({
    type: z.literal('timeline'),
    items: z.array(z.strictObject({ label: text(140), detail: text(500).nullable() })).max(12),
  }),
  z.strictObject({ type: z.literal('evidence'), references: z.array(hashRef).max(10) }),
  z.strictObject({ type: z.literal('limitations'), items: textList(8, 400) }),
]);

export const richOutputSchema = z.strictObject({
  schema_version: z.literal(RICH_OUTPUT_VERSION),
  title: text(160),
  summary: text(1200),
  blocks: z.array(richBlockSchema).max(14),
  limitations: textList(6, 400),
});

const SEVERITY_BY_ACTION = Object.freeze({
  BLOCK: 'high', ESCALATE: 'high', REDACT: 'medium', WARN: 'medium', ALLOW: 'low',
});
const PRODUCT_TITLES = Object.freeze({
  firewall: 'تحليل جدار الحماية',
  'risk-engine': 'تحليل المخاطر',
  'human-gate': 'دعم قرار المراجعة البشرية',
  ledger: 'تفسير دليل التدقيق',
  'secure-chat': 'استجابة المحادثة المحكومة',
});

// Builds the rich presentation from server-owned values only. Numeric values
// (risk score, likelihood, impact) come from the deterministic engine result,
// never from the model.
export function buildRichOutput({ product, operation, status = 'COMPLETED', aiOutput, deterministicResult = {} } = {}) {
  const blocks = [];
  const limitations = Array.isArray(aiOutput?.limitations) ? aiOutput.limitations.filter(item => typeof item === 'string') : [];
  blocks.push({ type: 'summary', text: aiOutput?.summary_ar });
  if (product === 'firewall') {
    const action = typeof deterministicResult.action === 'string' ? deterministicResult.action : 'UNKNOWN';
    const severity = SEVERITY_BY_ACTION[action] ?? 'medium';
    blocks.push({
      type: 'finding',
      title: `قرار السياسة الحتمي: ${action}`,
      description: aiOutput?.summary_ar,
      severity,
      evidence_refs: (aiOutput?.evidence_references ?? []).slice(0, 10),
    });
    blocks.push({
      type: 'key_values',
      items: [{ label: 'إجراء جدار الحماية', value: action }, { label: 'الحالة', value: status }],
    });
    if (aiOutput?.recommendations?.length) blocks.push({ type: 'recommendations', items: aiOutput.recommendations });
  } else if (product === 'risk-engine') {
    const items = [];
    for (const key of ['likelihood', 'impact', 'risk_level', 'residual_level']) {
      if (deterministicResult[key] !== undefined && deterministicResult[key] !== null) {
        items.push({ label: key, value: String(deterministicResult[key]) });
      }
    }
    if (items.length) blocks.push({ type: 'key_values', items });
    if (deterministicResult.firewall_action) {
      blocks.push({
        type: 'finding',
        title: 'سياق جدار الحماية المرتبط',
        description: `إجراء الفحص المرتبط: ${deterministicResult.firewall_action}`,
        severity: SEVERITY_BY_ACTION[deterministicResult.firewall_action] ?? 'medium',
        evidence_refs: (aiOutput?.evidence_references ?? []).slice(0, 10),
      });
    }
    if (aiOutput?.recommendations?.length) blocks.push({ type: 'recommendations', items: aiOutput.recommendations });
  } else if (product === 'human-gate') {
    const items = [];
    for (const key of ['status', 'risk_level', 'score', 'residual_level']) {
      if (deterministicResult[key] !== undefined && deterministicResult[key] !== null) {
        items.push({ label: key, value: String(deterministicResult[key]) });
      }
    }
    if (items.length) blocks.push({ type: 'key_values', items });
    if (aiOutput?.recommendations?.length) blocks.push({ type: 'recommendations', items: aiOutput.recommendations });
    blocks.push({
      type: 'checklist',
      items: ['راجع الأدلة المرتبطة قبل القرار.', 'تحقق من المخاطر المرتفعة والفجوات.', 'القرار النهائي للمراجع البشري فقط.'],
    });
  } else if (product === 'ledger') {
    const refs = (aiOutput?.evidence_references ?? []).filter(ref => /^[0-9a-f]{64}$/.test(ref));
    blocks.push({
      type: 'key_values',
      items: [
        { label: 'فئة الحدث', value: String(deterministicResult.category ?? 'other') },
        { label: 'حالة القراءة', value: status },
      ],
    });
    if (refs.length) blocks.push({ type: 'evidence', references: refs.slice(0, 10) });
    blocks.push({
      type: 'checklist',
      items: ['تحقق من سلسلة التجزئة عبر محرك Ledger الحتمي.', 'راجع ربط الحدث بالعملية والتصريح.', 'لا تستنتج امتثالًا قانونيًا من مجرد وجود دليل.'],
    });
  } else if (product === 'secure-chat') {
    blocks.push({
      type: 'key_values',
      items: [
        { label: 'قرار الحماية', value: String(deterministicResult.decision ?? 'ALLOW') },
        { label: 'المستوى المخاطر', value: String(deterministicResult.risk_level ?? '—') },
        ...(deterministicResult.approval_id ? [{ label: 'طلب المراجعة', value: String(deterministicResult.approval_id) }] : []),
      ],
    });
    if (deterministicResult.decision === 'BLOCK') {
      blocks.push({ type: 'finding', title: 'حجب مخرج المحادثة', description: 'لم يُعرض نص النموذج لأن فحص المخرجات رفضه.', severity: 'high', evidence_refs: [] });
    }
    const refs = (aiOutput?.evidence_references ?? []).filter(ref => /^[0-9a-f]{64}$/.test(ref));
    if (refs.length) blocks.push({ type: 'evidence', references: refs.slice(0, 10) });
  }
  if (limitations.length) blocks.push({ type: 'limitations', items: limitations });
  const output = {
    schema_version: RICH_OUTPUT_VERSION,
    title: PRODUCT_TITLES[product] ?? 'مخرج الاستدلال',
    summary: aiOutput?.summary_ar ?? 'لم يتوفر ملخص نصي.',
    blocks: blocks.filter(Boolean).slice(0, 14),
    limitations: limitations.slice(0, 6),
  };
  const parsed = richOutputSchema.safeParse(output);
  if (!parsed.success) {
    throw new KernelError(500, 'INVALID_RICH_OUTPUT', 'تعذر بناء عرض المخرجات المنظمة من بيانات الخادم.');
  }
  return parsed.data;
}
