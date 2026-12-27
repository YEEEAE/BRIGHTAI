// SEO-16 — Single source of truth for BRIGHT AI identity facts.
//
// Every field carries an explicit evidence status. Only VERIFIED_* values are
// allowed to be rendered as code/Schema facts; OWNER_DECLARED, UNVERIFIED and
// NOT_VERIFIED stay in the internal register and never reach public JSON-LD.
// Nothing here proves incorporation, tax registration, certification or an
// external profile; `legalName` and `sameAs` stay absent until a source exists.
//
// Publication rule: publicJsonLd = 'PUBLISH' | 'WITHHOLD'. A claim changes to
// PUBLISH only after a primary document or owner-approved verification link is
// recorded in Audit/SEO-MASTER/SEO-16/ and the value is refreshed here.

export type EvidenceType =
  | 'VERIFIED_PRIMARY_SOURCE'
  | 'VERIFIED_OWNER_DOCUMENT'
  | 'VERIFIED_INDEPENDENT_SOURCE'
  | 'VERIFIED_PRODUCT_IMPLEMENTATION'
  | 'OWNER_DECLARED_UNVERIFIED'
  | 'PARTIALLY_VERIFIED'
  | 'EXPIRED'
  | 'CONFLICTING'
  | 'NOT_VERIFIED'
  | 'UNSUPPORTED'
  | 'NOT_APPLICABLE';

export interface IdentityFact {
  id: string;
  field: string;
  value: string | null;
  evidenceType: EvidenceType;
  evidenceLocation: string;
  issuer: string | null;
  scope: string;
  asOf: string;
  verificationStatus: 'VERIFIED' | 'PARTIAL' | 'NOT_VERIFIED';
  publication: 'PUBLISH' | 'WITHHOLD';
}

const OWNER_CONTEXT = 'Owner-supplied identity context, SEO-16 phase brief (2026-12-28)';
const REPO = 'Repository source-of-truth checked at HEAD 2b6c5aadbf0c5497569f4b8cf21ac385de2bd19c';

// Approved public identity currently rendered by the site. The baseline uses the
// market name "مؤسسة مُشرقة BRIGHT AI"; the owner brief supplies
// "مؤسسة مُشرقة للخدمات التجارية" as the legal-name candidate, which is not yet
// verified by an official document and therefore stays withheld from schema.
export const identityFacts: readonly IdentityFact[] = [
  {
    id: 'E-001', field: 'brand.name', value: 'BRIGHT AI',
    evidenceType: 'VERIFIED_OWNER_DOCUMENT', evidenceLocation: 'src/data/organization.ts; src/data/brand.ts',
    issuer: 'Owner naming baseline (docs/MASTER-PROJECT-BLUEPRINT.md §00)', scope: 'Public brand display name, Arabic + Latin',
    asOf: '2026-12-28', verificationStatus: 'VERIFIED', publication: 'PUBLISH',
  },
  {
    id: 'E-002', field: 'brand.visualMark', value: 'BRIGHTAI',
    evidenceType: 'VERIFIED_PRODUCT_IMPLEMENTATION', evidenceLocation: 'src/data/brand.ts; src/components/BrandLogo.astro',
    issuer: null, scope: 'Logo alt and compact site mark; does not change legal name',
    asOf: '2026-12-28', verificationStatus: 'VERIFIED', publication: 'PUBLISH',
  },
  {
    id: 'E-003', field: 'organization.alternateName', value: 'مؤسسة مُشرقة BRIGHT AI',
    evidenceType: 'VERIFIED_OWNER_DOCUMENT', evidenceLocation: 'src/data/organization.ts',
    issuer: 'Owner naming baseline (docs/MASTER-PROJECT-BLUEPRINT.md §00)', scope: 'Trader name used across the public site',
    asOf: '2026-12-28', verificationStatus: 'VERIFIED', publication: 'PUBLISH',
  },
  {
    id: 'E-004', field: 'organization.legalName', value: 'مؤسسة مُشرقة للخدمات التجارية',
    evidenceType: 'OWNER_DECLARED_UNVERIFIED', evidenceLocation: OWNER_CONTEXT,
    issuer: 'Owner; not yet matched to a commercial-registry document',
    scope: 'Legal-name candidate only; do not publish as Schema legalName until a registry document is supplied',
    asOf: '2026-12-28', verificationStatus: 'NOT_VERIFIED', publication: 'WITHHOLD',
  },
  {
    id: 'E-005', field: 'organization.type', value: 'منشأة سعودية (نوع الكيان القانوني غير مثبت)',
    evidenceType: 'NOT_VERIFIED', evidenceLocation: OWNER_CONTEXT,
    issuer: null, scope: 'Entity type / incorporation status; owner brief describes a مؤسسة but supplies no document',
    asOf: '2026-12-28', verificationStatus: 'NOT_VERIFIED', publication: 'WITHHOLD',
  },
  {
    id: 'E-006', field: 'organization.url', value: 'https://brightai.live/',
    evidenceType: 'VERIFIED_PRODUCT_IMPLEMENTATION', evidenceLocation: 'src/data/organization.ts; src/layouts/BaseLayout.astro',
    issuer: null, scope: 'Official website origin',
    asOf: '2026-12-28', verificationStatus: 'VERIFIED', publication: 'PUBLISH',
  },
  {
    id: 'E-007', field: 'organization.areaServed', value: 'المملكة العربية السعودية',
    evidenceType: 'VERIFIED_OWNER_DOCUMENT', evidenceLocation: 'src/data/organization.ts; domain page copy',
    issuer: 'Owner naming baseline', scope: 'Target market; not a registration of legal presence',
    asOf: '2026-12-28', verificationStatus: 'VERIFIED', publication: 'PUBLISH',
  },
  {
    id: 'E-008', field: 'organization.description', value: 'هوية متخصصة في حوكمة وأمان الذكاء الاصطناعي، ومنظومة AIGAS للمنتجات الموجهة للجهات الحكومية والقطاع الخاص السعودي.',
    evidenceType: 'VERIFIED_OWNER_DOCUMENT', evidenceLocation: 'src/data/organization.ts',
    issuer: 'Owner naming baseline', scope: 'Approved one-line description',
    asOf: '2026-12-28', verificationStatus: 'VERIFIED', publication: 'PUBLISH',
  },
  {
    id: 'E-009', field: 'organization.knowsAbout', value: 'AI governance, AI safety, AI risk management, AI audit evidence',
    evidenceType: 'VERIFIED_PRODUCT_IMPLEMENTATION', evidenceLocation: 'src/data/knowledge-hubs.ts; src/data/product-entities.ts',
    issuer: null, scope: 'Subject coverage evidenced by published knowledge hubs',
    asOf: '2026-12-28', verificationStatus: 'VERIFIED', publication: 'PUBLISH',
  },
  {
    id: 'E-010', field: 'organization.contactPoint', value: null,
    evidenceType: 'PARTIALLY_VERIFIED', evidenceLocation: 'src/pages/contact.astro',
    issuer: null, scope: 'Public email + WhatsApp displayed on the contact page; no verified role-specific contactPoint, so schema contactPoint is withheld',
    asOf: '2026-12-28', verificationStatus: 'PARTIAL', publication: 'WITHHOLD',
  },
  {
    id: 'E-011', field: 'organization.sameAs', value: null,
    evidenceType: 'NOT_VERIFIED', evidenceLocation: 'Audit/SEO-MASTER/SEO-16/SAMEAS-VERIFICATION.csv',
    issuer: null, scope: 'No social, directory or editorial profile is verified as an official identity link',
    asOf: '2026-12-28', verificationStatus: 'NOT_VERIFIED', publication: 'WITHHOLD',
  },
  {
    id: 'E-012', field: 'organization.logo', value: 'https://brightai.live/images/brightai-logo.png',
    evidenceType: 'VERIFIED_PRODUCT_IMPLEMENTATION', evidenceLocation: 'src/data/brand.ts',
    issuer: null, scope: 'Approved canonical PNG logo',
    asOf: '2026-12-28', verificationStatus: 'VERIFIED', publication: 'PUBLISH',
  },
  {
    id: 'E-013', field: 'brand.disambiguation', value: 'BRIGHT AI / BRIGHTAI',
    evidenceType: 'VERIFIED_INDEPENDENT_SOURCE', evidenceLocation: 'Audit/SEO-MASTER/SEO-16/BRAND-DISAMBIGUATION-MATRIX.csv',
    issuer: 'Brand SERP probe (Firecrawl search, 2026-12-28)',
    scope: 'Multiple unrelated entities use the same or similar name; site copy must distinguish the Saudi AI-governance entity and never link to them',
    asOf: '2026-12-28', verificationStatus: 'VERIFIED', publication: 'PUBLISH',
  },
] as const;

// Public schema-facing facts (only PUBLISH entries). Consumed by organization.ts
// so JSON-LD and visible copy share one source.
export const approvedIdentity = {
  brandName: 'BRIGHT AI',
  visualMark: 'BRIGHTAI',
  traderName: 'مؤسسة مُشرقة BRIGHT AI',
  officialUrl: 'https://brightai.live/',
  areaServed: 'المملكة العربية السعودية',
  description: 'هوية متخصصة في حوكمة وأمان الذكاء الاصطناعي، ومنظومة AIGAS للمنتجات الموجهة للجهات الحكومية والقطاع الخاص السعودي.',
  logo: 'https://brightai.live/images/brightai-logo.png',
  knowsAbout: ['AI governance', 'AI safety', 'AI risk management', 'AI audit evidence'],
} as const;

export const withheldIdentityFields = identityFacts
  .filter(fact => fact.publication === 'WITHHOLD')
  .map(fact => fact.field);

// Public-facing disclosure of what this identity does NOT yet prove. Used verbatim
// on /about/ and /trust/ so the limitation stays visible, not only in JSON.
export const identityLimitations = [
  'الصيغة القانونية ورقم السجل التجاري والعنوان المسجل غير مثبتة بمستند رسمي بعد؛ «مؤسسة مُشرقة للخدمات التجارية» اسم مقدم من المالك لا يُنشر كاسم قانوني.',
  'لا توجد شهادة ISO/IEC 42001 أو أي مؤهل مهني منشور لكيان BRIGHT AI أو لمنتجاتها؛ وظائف المؤهلات الشخصية تخص حاملها ولا تمثل المنشأة.',
  'لا توجد حسابات تواصل اجتماعي أو ملفات خارجية موثقة كروابط رسمية (sameAs)؛ العلامة تحمل أسماء مشابهة لجهات غير مرتبطة ولا تُربط بها.',
] as const;
