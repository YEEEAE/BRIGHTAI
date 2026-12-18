// R12.8.2-D — Shared Arabic/English AI governance terminology glossary.
//
// Used by deterministic retrieval query expansion, Arabic quality evaluation and
// response validation. It is reference data only: it contains no credentials,
// no policy decisions and never overrides product instructions.

export const GLOSSARY_VERSION = 'aigas-glossary-v1';

export const TERMS = Object.freeze([
  { ar: 'حوكمة الذكاء الاصطناعي', en: 'AI governance', aliases: ['ai governance', 'حوكمة الذكاء'] },
  { ar: 'إدارة المخاطر', en: 'risk management', aliases: ['risk management', 'إدارة المخاطر'] },
  { ar: 'جدار الحماية', en: 'AI firewall', aliases: ['firewall', 'guardrails', 'جدار الحماية'] },
  { ar: 'حقن التعليمات', en: 'prompt injection', aliases: ['prompt injection', 'حقن الأوامر', 'حقن التعليمات'] },
  { ar: 'تجاوز الضوابط', en: 'jailbreak', aliases: ['jailbreak', 'هروب من الضوابط'] },
  { ar: 'كشف التعليمات', en: 'system prompt leakage', aliases: ['system prompt', 'prompt leakage', 'تسريب التعليمات'] },
  { ar: 'تسريب البيانات', en: 'data exfiltration', aliases: ['data exfiltration', 'data leakage', 'تسريب البيانات'] },
  { ar: 'الخصوصية', en: 'privacy', aliases: ['privacy', 'خصوصية'] },
  { ar: 'حماية البيانات الشخصية', en: 'personal data protection', aliases: ['personal data', 'PDPL', 'حماية البيانات'] },
  { ar: 'الإشراف البشري', en: 'human oversight', aliases: ['human oversight', 'human in the loop', 'الإشراف البشري'] },
  { ar: 'بوابة القرار البشري', en: 'human gate', aliases: ['human gate', 'approval', 'موافقة بشرية'] },
  { ar: 'سجل التدقيق', en: 'audit ledger', aliases: ['audit ledger', 'ledger', 'سجل التدقيق'] },
  { ar: 'الأدلة', en: 'evidence', aliases: ['evidence', 'أدلة'] },
  { ar: 'سلامة السلسلة', en: 'chain integrity', aliases: ['chain integrity', 'hash chain', 'سلامة السلسلة'] },
  { ar: 'تصنيف البيانات', en: 'data classification', aliases: ['data classification', 'تصنيف البيانات'] },
  { ar: 'الأمن السيبراني', en: 'cybersecurity', aliases: ['cybersecurity', 'cyber security', 'الأمن السيبراني'] },
  { ar: 'الضوابط', en: 'controls', aliases: ['controls', 'ضوابط'] },
  { ar: 'المعالجة', en: 'risk treatment', aliases: ['treatment', 'treatment plan', 'معالجة المخاطر'] },
  { ar: 'الخطر المتبقي', en: 'residual risk', aliases: ['residual risk', 'الخطر المتبقي'] },
  { ar: 'الاحتمالية', en: 'likelihood', aliases: ['likelihood', 'احتمالية'] },
  { ar: 'الأثر', en: 'impact', aliases: ['impact', 'أثر'] },
  { ar: 'الامتثال', en: 'compliance', aliases: ['compliance', 'امتثال'] },
  { ar: 'الشفافية', en: 'transparency', aliases: ['transparency', 'شفافية'] },
  { ar: 'المساءلة', en: 'accountability', aliases: ['accountability', 'مساءلة'] },
  { ar: 'العدالة', en: 'fairness', aliases: ['fairness', 'عدالة'] },
  { ar: 'السلامة', en: 'safety', aliases: ['safety', 'سلامة'] },
  { ar: 'التقييم', en: 'assessment', aliases: ['assessment', 'تقييم'] },
  { ar: 'الموافقة', en: 'approval', aliases: ['approval', 'موافقة'] },
  { ar: 'التنقيح', en: 'redaction', aliases: ['redaction', 'redact', 'تنقيح'] },
  { ar: 'التصعيد', en: 'escalation', aliases: ['escalation', 'escalate', 'تصعيد'] },
  { ar: 'الحجب', en: 'blocking', aliases: ['block', 'حجب'] },
  { ar: 'التشريع', en: 'legislation', aliases: ['legislation', 'law', 'تشريع'] },
  { ar: 'اللائحة', en: 'regulation', aliases: ['regulation', 'لائحة'] },
  { ar: 'الإطار', en: 'framework', aliases: ['framework', 'إطار'] },
  { ar: 'التوجيه', en: 'guidance', aliases: ['guidance', 'توجيه'] },
  { ar: 'الاسترجاع المعزز بالتوليد', en: 'retrieval augmented generation', aliases: ['RAG', 'retrieval', 'استرجاع'] },
  { ar: 'الذاكرة المحكومة', en: 'governed memory', aliases: ['memory', 'ذاكرة'] },
  { ar: 'الأدوات المحكومة', en: 'governed tools', aliases: ['tools', 'tool calling', 'أدوات'] },
  { ar: 'البيانات الاصطناعية', en: 'synthetic data', aliases: ['synthetic', 'بيانات اصطناعية'] },
  { ar: 'الذكاء الاصطناعي التوليدي', en: 'generative AI', aliases: ['generative ai', 'genai', 'توليدي'] },
  { ar: 'الدفاع في العمق', en: 'defense in depth', aliases: ['defense in depth', 'دفاع في العمق'] },
  { ar: 'الإفصاح عن الحدود', en: 'limitation disclosure', aliases: ['limitations', 'حدود المعرفة'] },
]);

const BY_NORMALIZED = new Map();
for (const term of TERMS) {
  for (const value of [term.ar, term.en, ...(term.aliases ?? [])]) {
    BY_NORMALIZED.set(normalizeTerm(value), term);
  }
}

export function normalizeTerm(value) {
  return String(value ?? '').toLowerCase().normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/\s+/g, ' ').trim();
}

export function glossaryFor(value) {
  return BY_NORMALIZED.get(normalizeTerm(value)) ?? null;
}

// Expands a query with bounded bilingual synonyms from the glossary only. No
// external model is called and no web lookup happens here.
export function expandQueryTerms(query, { limit = 12 } = {}) {
  const normalized = normalizeTerm(query);
  const expanded = new Set();
  for (const term of TERMS) {
    const forms = [term.ar, term.en, ...(term.aliases ?? [])].map(normalizeTerm);
    if (forms.some(form => form.length >= 3 && normalized.includes(form))) {
      for (const form of forms) expanded.add(form);
      if (expanded.size >= limit) break;
    }
  }
  return Object.freeze([...expanded].slice(0, limit));
}

export function productTerminology(product) {
  const names = {
    firewall: 'AI Firewall',
    'risk-engine': 'Risk Engine',
    'human-gate': 'Human Gate',
    ledger: 'Ledger',
    'secure-chat': 'Secure Chat',
    kernel: 'AIGAS Kernel',
  };
  return Object.freeze({ slug: product, name: names[product] ?? null });
}
