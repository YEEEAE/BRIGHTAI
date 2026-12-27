// SEO-16 — Claim Integrity Gate.
//
// Guards the public HTML against the specific claims the SEO-10..15 phases
// established as unproven or boundary-limited. It is a regression guard, not a
// truth oracle: a passing gate means no forbidden absolute claim reappeared in
// the rendered copy, not that every sentence was independently verified.
//
// Rules (technical blockers):
//   - no absolute security/compliance promise ("يمنع جميع", "امتثال كامل",
//     "100%", "guaranteed", "zero retention" as a stated fact);
//   - no certification/credential claim for BRIGHT AI, AIGAS or products
//     (ISO/IEC 42001 certificate, AIGP, Lead Auditor, NCA approval, etc.);
//   - no customer-logo / testimonial / quantified-savings / SLA claim;
//   - Secure Chat must not be described as a Ledger event source, RAG, memory,
//     file uploads, streaming, E2EE or data-residency-proven;
//   - Ledger must not be described as blockchain or as legally conclusive;
//   - Kernel is never presented as a sixth product.
//
// Usage:
//   node scripts/seo-claim-integrity-gate.mjs --out Audit/SEO-MASTER/SEO-16/CLAIM-INTEGRITY-GATE-RESULTS.json
//   node scripts/seo-claim-integrity-gate.mjs --check

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { publicPages } from '../src/server/seo/indexability.mjs';

const DEFAULT_DIST = new URL('../dist/client/', import.meta.url).pathname;

const TEXT_RULES = [
  { id: 'ABSOLUTE_SECURITY', re: /(?:يمنع|تمنع|يحجب|تحجب|يمتنع|يضمن)\s+(?:جميع|كل)\s+(?:الهجمات|الهجمات السيبرانية|التسربات|تسرب البيانات|التسربات|المخاطر)/u },
  { id: 'ABSOLUTE_COMPLIANCE', re: /(?:امتثال\s+كامل|ضمان\s+الامتثال|يلتزم\s+بالكامل|fully\s+compliant)/iu },
  { id: 'PERCENT_GUARANTEE', re: /(?:100\s*%|١٠٠\s*٪)\s*(?:حماية|أمان|امتثال|دقة)/u },
  { id: 'ZERO_RETENTION_CLAIM', re: /(?:احتفاظ\s+صفري|zero\s+retention)/iu },
  { id: 'E2EE_CLAIM', re: /(?:تشفير\s+من\s+الطرف\s+إلى\s+الطرف|end-to-end\s+encryption)/iu },
  { id: 'SAUDI_RESIDENCY_CLAIM', re: /(?:إقامة\s+البيانات\s+في\s+السعودية\s*(?:مضمونة|مثبتة|متوفرة)|data\s+residency\s+is\s+guaranteed)/iu },
  { id: 'SECURE_CHAT_LEDGER_SOURCE', re: /(?:Secure\s+Chat)[^.]{0,60}(?:مصدر\s+(?:مباشر\s+)?لأحداث|source\s+of\s+events)/iu },
  { id: 'LEDGER_BLOCKCHAIN', re: /(?:Ledger)[^.]{0,40}(?:blockchain|بلوكتشين)/iu },
  { id: 'KERNEL_SIXTH_PRODUCT', re: /(?:Kernel)[^.]{0,30}(?:المنتج\s+السادس|sixth\s+product)/iu },
];

// Certification/credential assertions. We only flag when the sentence asserts
// the holder IS certified; the reference guide pages discussing ISO/IEC 42001
// describe the standard and explicitly say it is not a certificate.
const CERT_RULES = [
  { id: 'ISO_42001_CERT_CLAIM', re: /(?:BRIGHT\s*AI|BRIGHTAI|مؤسسة\s+مُشرقة|نحن|منتجات\s+AIGAS|منتجاتنا|شركتنا)[^.]{0,60}(?:حاصلة\s+على\s+شهادة|حاصلون\s+على\s+شهادة|معتمد(?:ة)?\s+في|certified)[^.]{0,40}ISO\/IEC\s*42001|\bISO\/IEC\s*42001\b[^.]{0,40}(?:حاصلة\s+على\s+شهادة|معتمد(?:ة)?\s+في|certified)/iu },
  { id: 'NCA_APPROVAL_CLAIM', re: /(?:BRIGHT\s*AI|BRIGHTAI|AIGAS)[^.]{0,50}(?:معتمد(?:ة)?\s+من\s+(?:الهيئة الوطنية للأمن السيبراني|NCA)|NCA\s+approved)/iu },
  { id: 'CREDENTIAL_CLAIM', re: /(?:BRIGHT\s*AI|BRIGHTAI|AIGAS)[^.]{0,50}\(?(?:AIGP|ISO\/IEC\s*42001\s+Lead\s+(?:Implementer|Auditor)|TAISE|CompTIA\s+SecAI\+|CRAGE)\)?/iu },
];

const CUSTOMER_RULES = [
  { id: 'CUSTOMER_PROOF_CLAIM', re: /(?:يتعاون\s+معنا|عملاؤنا\s+يشملون|trusted\s+by\s+\d+|قال\s+(?:العميل|العميل\s+رائد)|testimonial)/iu },
  { id: 'SLA_CLAIM', re: /(?:SLA\s+(?:بنسبة|مضمون|99\.\d|موثوق)|استرجاع\s+نسبة\s+موثقة|تخفيض\s+بنسبة\s+\d+\s*%)/iu },
];

function htmlPages(dist) {
  const pages = [];
  for (const page of publicPages) {
    const file = join(dist, page.path === '/' ? '' : page.path.replace(/^\/|\/$/g, ''), 'index.html');
    if (existsSync(file)) pages.push({ path: page.path, html: readFileSync(file, 'utf8') });
  }
  return pages;
}

function visibleText(html) {
  const main = /<main\b[\s\S]*?<\/main>/i.exec(html)?.[0] ?? html;
  return main
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

export function evaluateClaimIntegrity({ dist = DEFAULT_DIST } = {}) {
  const blockers = [];
  const pages = htmlPages(dist);
  // Known-ledge pages that legitimately quote a term while describing it as a
  // boundary or negative statement (they say "لا" / "لا يعني" before the term).
  const negative = /\b(?:لا|ليس|ليست|بدون|دون|غير|نفي|not|no|without|لم)\b/iu;

  for (const { path, html } of pages) {
    const text = visibleText(html);
    for (const rule of [...TEXT_RULES, ...CERT_RULES, ...CUSTOMER_RULES]) {
      const re = new RegExp(rule.re.source, rule.re.flags.includes('g') ? rule.re.flags : `${rule.re.flags}g`);
      for (const match of text.matchAll(re)) {
        // Inspect the sentence containing the match. A claim negated in the same
        // sentence ("لا ندّعي احتفاظاً صفرياً", "ولا شبكة blockchain") or listed
        // under "ما لا ندّعيه" is not a claim.
        const boundary = /[.!؟?\n]/u;
        let left = match.index;
        while (left > 0 && !boundary.test(text[left - 1])) left -= 1;
        let right = match.index + match[0].length;
        while (right < text.length && !boundary.test(text[right])) right += 1;
        const sentence = text.slice(left, right);
        const before = text.slice(Math.max(0, match.index - 220), match.index);
        // Same-sentence negation, explicit "not claimed" lists, or a disclaimer
        // sentence ("لا تستخدم وعودًا مطلقة مثل ...").
        const negated = negative.test(sentence)
          || /(?:ما لا ندّعيه|ما لا|لا ندّعي|لا تستخدم|بدون|لم نثبت|غير مثبت|وعودًا مطلقة|لا يُستنتج|لا نعلن)/u.test(before + sentence)
          || /(?:مثل|مثال|أو\s*«)/u.test(before.slice(-160));
        if (negated) continue;
        blockers.push({ type: rule.id, path, match: match[0].slice(0, 120) });
        break;
      }
    }
  }
  return { scope: 'Rendered <main> copy; regression guard, not a truth oracle.', pages: pages.length, blockers,
    status: blockers.length ? 'FAIL' : 'PASS' };
}

function main(args) {
  const outIndex = args.indexOf('--out');
  const out = outIndex >= 0 ? args[outIndex + 1] : null;
  const check = args.includes('--check');
  if (!check && !out) throw new Error('Usage: seo-claim-integrity-gate.mjs (--out FILE | --check)');
  const result = evaluateClaimIntegrity();
  if (out) writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({ status: result.status, pages: result.pages, blockers: result.blockers.length }));
  if (result.blockers.length) console.log(JSON.stringify(result.blockers.slice(0, 20)));
  if (check && result.blockers.length) process.exitCode = 1;
}

if (process.argv[1] && process.argv[1].endsWith('seo-claim-integrity-gate.mjs')) main(process.argv.slice(2));
