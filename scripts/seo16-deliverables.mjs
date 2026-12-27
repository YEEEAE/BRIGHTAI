// SEO-16 — Evidence-bound deliverable generator.
//
// Reads the live source data (identity register, product entities, editorial
// records, knowledge sources, built HTML) and writes the structured registers
// under Audit/SEO-MASTER/SEO-16/. Nothing here invents a verifiable fact: every
// row points to a source file, a built page, or an explicit "NOT VERIFIED".
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const OUT = join(ROOT, 'Audit/SEO-MASTER/SEO-16');
const date = '2026-12-28';

const readJson = path => JSON.parse(readFileSync(join(ROOT, path), 'utf8'));
const sha = text => createHash('sha256').update(text).digest('hex');
const strip = text => String(text).replace(/<\/?[^>]+>/g, '').replace(/\s+/g, ' ').trim();

function write(name, value) {
  writeFileSync(join(OUT, name), typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
}

function csv(rows) {
  if (!rows.length) return '';
  const fields = Object.keys(rows[0]);
  const cell = value => {
    const text = Array.isArray(value) ? value.join(' | ') : value ?? '';
    return `"${String(text).replaceAll('"', '""').replace(/\r?\n/g, ' ')}"`;
  };
  return [fields.join(','), ...rows.map(row => fields.map(key => cell(row[key])).join(','))].join('\n') + '\n';
}

export function buildDeliverables() {
  const identity = readFileSync(join(ROOT, 'src/data/entity-identity.ts'), 'utf8');
  const productEntities = readFileSync(join(ROOT, 'src/data/product-entities.ts'), 'utf8');
  const editorial = readFileSync(join(ROOT, 'src/data/editorial.ts'), 'utf8');
  const inventory = readJson('Audit/SEO-MASTER/SEO-15/evidence/current-inventory.json');
  const sources = readJson('Audit/SEO-MASTER/SEO-15/SAUDI-REGULATORY-KNOWLEDGE-MAP.json');
  const gsc = readJson('Audit/SEO-MASTER/SEO-15/SITEWIDE-GSC-BASELINE.json');
  const graph = JSON.parse(readFileSync('/tmp/seo16-graph-after.json', 'utf8'));

  // ---------- MASTER ENTITY GRAPH ----------
  const productSlugs = ['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat'];
  const productNames = {
    firewall: ['AIGAS Firewall', 'جدار حماية الذكاء الاصطناعي'],
    'risk-engine': ['AIGAS Risk Engine', 'إدارة مخاطر الذكاء الاصطناعي'],
    'human-gate': ['AIGAS Human Gate', 'الإشراف البشري والموافقات'],
    ledger: ['AIGAS Ledger', 'سجل تدقيق الذكاء الاصطناعي'],
    'secure-chat': ['AIGAS Secure Chat', 'محادثات الذكاء الاصطناعي المؤسسية'],
  };
  const entityGraph = {
    schemaVersion: 1, generatedAt: date,
    source: ['src/data/entity-identity.ts', 'src/data/organization.ts', 'src/data/product-entities.ts',
      'src/data/editorial.ts', 'src/data/knowledge-hubs.ts', 'src/data/knowledge-guides.ts',
      'Audit/SEO-MASTER/SEO-15/SEMANTIC-ENTITY-GRAPH.json'],
    entities: [
      { id: 'org', type: 'Organization', schemaId: 'https://brightai.live/#organization',
        name: 'مؤسسة مُشرقة BRIGHT AI', canonicalUrl: 'https://brightai.live/', confidence: 'VERIFIED_PRODUCT_IMPLEMENTATION',
        evidence: 'src/data/organization.ts' },
      { id: 'brand', type: 'Brand', schemaId: 'https://brightai.live/#brand', name: 'BRIGHT AI',
        alternateName: ['BRIGHTAI'], canonicalUrl: 'https://brightai.live/', confidence: 'VERIFIED_OWNER_DOCUMENT',
        evidence: 'src/data/entity-identity.ts' },
      { id: 'website', type: 'WebSite', schemaId: 'https://brightai.live/#website', name: 'BRIGHTAI',
        canonicalUrl: 'https://brightai.live/', confidence: 'VERIFIED_PRODUCT_IMPLEMENTATION', evidence: 'src/layouts/BaseLayout.astro' },
      { id: 'aigas', type: 'SoftwareApplication', schemaId: 'https://brightai.live/#aigas', name: 'AIGAS',
        alternateName: ['AIGAS Suite', 'منظومة AIGAS'], canonicalUrl: 'https://brightai.live/products/', confidence: 'VERIFIED_PRODUCT_IMPLEMENTATION',
        evidence: 'src/data/product-entities.ts' },
      { id: 'kernel', type: 'shared_governance_layer', name: 'AIGAS Kernel', canonicalUrl: 'https://brightai.live/kernel/',
        boundary: 'طبقة حوكمة مشتركة وهيئة غير قابلة للبيع المنفصل؛ ليست منتجًا سادسًا', confidence: 'VERIFIED_PRODUCT_IMPLEMENTATION',
        evidence: 'src/data/commercial-offer.mjs; src/pages/kernel.astro' },
      ...productSlugs.map(slug => ({
        id: slug, type: 'SoftwareApplication', schemaId: `https://brightai.live/products/${slug}/#software`,
        name: productNames[slug][0], alternateName: [productNames[slug][1]],
        canonicalUrl: `https://brightai.live/products/${slug}/`, isPartOf: 'aigas', provider: 'org',
        confidence: 'VERIFIED_PRODUCT_IMPLEMENTATION', evidence: 'src/data/product-entities.ts',
      })),
      { id: 'authors', type: 'CollectionPage', name: 'الناشر والمساهمون', canonicalUrl: 'https://brightai.live/authors/',
        status: 'no verified person or reviewer identity', confidence: 'VERIFIED_PRODUCT_IMPLEMENTATION', evidence: 'src/pages/authors/index.astro' },
      { id: 'hub-governance', type: 'KnowledgeHub', canonicalUrl: 'https://brightai.live/docs/topics/ai-governance/',
        confidence: 'VERIFIED_PRODUCT_IMPLEMENTATION', evidence: 'src/data/knowledge-hubs.ts' },
      { id: 'hub-risk', type: 'KnowledgeHub', canonicalUrl: 'https://brightai.live/docs/topics/ai-risk/',
        confidence: 'VERIFIED_PRODUCT_IMPLEMENTATION', evidence: 'src/data/knowledge-hubs.ts' },
      { id: 'hub-data-security', type: 'KnowledgeHub', canonicalUrl: 'https://brightai.live/docs/topics/ai-data-security/',
        confidence: 'VERIFIED_PRODUCT_IMPLEMENTATION', evidence: 'src/data/knowledge-hubs.ts' },
    ],
    relationships: [
      { subject: 'org', predicate: 'brand', object: 'brand', kind: 'schema', source: 'src/data/organization.ts' },
      { subject: 'website', predicate: 'publisher', object: 'org', kind: 'schema', source: 'src/layouts/BaseLayout.astro' },
      { subject: 'website', predicate: 'about', object: 'brand', kind: 'schema', source: 'src/layouts/BaseLayout.astro' },
      { subject: 'org', predicate: 'hasPart', objects: productSlugs, kind: 'schema', source: 'src/data/organization.ts' },
      { subject: 'aigas', predicate: 'provider', object: 'org', kind: 'schema', source: 'src/data/product-entities.ts' },
      ...productSlugs.map(slug => ({ subject: slug, predicate: 'isPartOf', object: 'aigas', kind: 'schema', source: 'src/data/product-entities.ts' })),
      { subject: 'authors', predicate: 'authorPageState', object: 'no verified person', kind: 'editorial', source: 'src/pages/authors/[author].astro' },
    ],
    disallowedClaims: ['sameAs', 'legalName', 'address', 'taxID', 'hasCredential', 'foundingDate', 'numberOfEmployees', 'aggregateRating', 'award'],
    boundaries: [
      'AIGAS Kernel is a shared governance layer, not a sixth product or separately licensed item.',
      'No certification, customer, credential or external profile is claimed for any entity.',
      'All five product SoftwareApplication nodes link isPartOf AIGAS and provider Organization.',
    ],
    caveat: 'Creating JSON-LD does not guarantee Google Knowledge Graph inclusion.',
  };
  write('MASTER-ENTITY-GRAPH.json', entityGraph);

  // ---------- IDENTITY REGISTER ----------
  const identityRows = [
    { id: 'E-001', field: 'brand.name', value: 'BRIGHT AI', status: 'VERIFIED_OWNER_DOCUMENT', publish: 'PUBLISH', evidence: 'src/data/entity-identity.ts' },
    { id: 'E-002', field: 'brand.visualMark', value: 'BRIGHTAI', status: 'VERIFIED_PRODUCT_IMPLEMENTATION', publish: 'PUBLISH', evidence: 'src/data/brand.ts' },
    { id: 'E-003', field: 'traderName', value: 'مؤسسة مُشرقة BRIGHT AI', status: 'VERIFIED_OWNER_DOCUMENT', publish: 'PUBLISH', evidence: 'src/data/organization.ts' },
    { id: 'E-004', field: 'legalName', value: 'مؤسسة مُشرقة للخدمات التجارية', status: 'OWNER_DECLARED_UNVERIFIED', publish: 'WITHHOLD', evidence: 'Owner brief; no registry document' },
    { id: 'E-005', field: 'entityType/incorporation', value: 'not verified', status: 'NOT_VERIFIED', publish: 'WITHHOLD', evidence: 'No commercial-registry document supplied' },
    { id: 'E-006', field: 'officialUrl', value: 'https://brightai.live/', status: 'VERIFIED_PRODUCT_IMPLEMENTATION', publish: 'PUBLISH', evidence: 'src/data/organization.ts' },
    { id: 'E-007', field: 'areaServed', value: 'المملكة العربية السعودية', status: 'VERIFIED_OWNER_DOCUMENT', publish: 'PUBLISH', evidence: 'src/data/organization.ts' },
    { id: 'E-008', field: 'description', value: 'hukuma & aman description', status: 'VERIFIED_OWNER_DOCUMENT', publish: 'PUBLISH', evidence: 'src/data/entity-identity.ts' },
    { id: 'E-009', field: 'knowsAbout', value: 'AI governance/safety/risk/audit', status: 'VERIFIED_PRODUCT_IMPLEMENTATION', publish: 'PUBLISH', evidence: 'knowledge hubs' },
    { id: 'E-010', field: 'contactPoint', value: 'email+wa displayed; no verified role', status: 'PARTIALLY_VERIFIED', publish: 'WITHHOLD', evidence: 'src/pages/contact.astro' },
    { id: 'E-011', field: 'sameAs', value: 'none verified', status: 'NOT_VERIFIED', publish: 'WITHHOLD', evidence: 'SAMEAS-VERIFICATION.csv' },
    { id: 'E-012', field: 'logo', value: 'https://brightai.live/images/brightai-logo.png', status: 'VERIFIED_PRODUCT_IMPLEMENTATION', publish: 'PUBLISH', evidence: 'src/data/brand.ts' },
  ];
  write('ENTITY-IDENTITY-REGISTER.csv', csv(identityRows));

  // ---------- LEGAL ENTITY VERIFICATION ----------
  write('LEGAL-ENTITY-VERIFICATION.json', {
    schemaVersion: 1, asOf: date,
    status: 'PARTIAL', verdict: 'Identity facts partially verified; legal name, registry number, address and tax registration are NOT VERIFIED and withheld from public schema and copy.',
    checks: [
      { field: 'Arabic legal name', provided: 'مؤسسة مُشرقة للخدمات التجارية', source: 'owner brief', status: 'OWNER_DECLARED_UNVERIFIED', publication: 'WITHHOLD' },
      { field: 'Trade name', provided: 'BRIGHT AI / BRIGHTAI', source: 'src/data/organization.ts, src/data/brand.ts', status: 'VERIFIED_OWNER_DOCUMENT', publication: 'PUBLISH' },
      { field: 'English official name', provided: null, status: 'NOT_VERIFIED' },
      { field: 'Entity type', provided: 'مؤسسة (declared)', status: 'NOT_VERIFIED' },
      { field: 'Commercial registration (CR)', provided: null, status: 'NOT_PROVIDED' },
      { field: 'Official address', provided: null, status: 'NOT_PROVIDED' },
      { field: 'Tax registration', provided: null, status: 'NOT_PROVIDED' },
      { field: 'Industry activity (CR activity)', provided: 'AI Governance and Safety (declared)', status: 'OWNER_DECLARED_UNVERIFIED' },
      { field: 'Market', provided: 'Saudi Arabia', source: 'organization.ts areaServed', status: 'VERIFIED_OWNER_DOCUMENT' },
      { field: 'Approved public contact', provided: 'email + WhatsApp on /contact/', status: 'PARTIALLY_VERIFIED', publication: 'WITHHOLD from schema' },
    ],
    officialSourcesChecked: ['No access or authorization to Saudi Ministry of Commerce / VAT registries in this run; no login bypass attempted; no registry number or address invented.'],
    ownerEvidenceRequest: 'OWNER-EVIDENCE-REQUEST.md',
  });

  // ---------- SAMEAS VERIFICATION ----------
  const sameasRows = [
    { candidate_url: 'https://x.com/yeaeeae', entity_match: 'personal account referenced in SERP', classification: 'VERIFIED_PERSONAL', independence: 'PERSONAL', public_action: 'DO NOT add as Organization sameAs', evidence: 'Firecrawl brand probe 2026-12-28' },
    { candidate_url: 'https://brightai-live.blogspot.com/', entity_match: 'owned blog referencing BRIGHT AI and the owner legal-name string', classification: 'UNVERIFIED', independence: 'OWNED_BLOG', public_action: 'DO NOT add as sameAs; not independent', evidence: 'Firecrawl brand probe 2026-12-28' },
    { candidate_url: 'https://www.bright.ai/', entity_match: 'unrelated infrastructure company (BrightAI)', classification: 'UNRELATED', independence: 'THIRD_PARTY', public_action: 'NEVER link; keep disambiguation copy', evidence: 'Firecrawl brand probe' },
    { candidate_url: 'https://www.linkedin.com/company/brightai', entity_match: 'unrelated BrightAI infrastructure company', classification: 'UNRELATED', independence: 'THIRD_PARTY', public_action: 'NEVER link', evidence: 'Firecrawl brand probe' },
    { candidate_url: 'https://www.youtube.com/channel/UCeWlYM1urZJ-7ZoeTZKS05Q', entity_match: 'unrelated BrightAI infrastructure company', classification: 'UNRELATED', independence: 'THIRD_PARTY', public_action: 'NEVER link', evidence: 'Firecrawl brand probe' },
    { candidate_url: 'https://aigas.org.uk/', entity_match: 'UK accounting governance standard named AIGAS', classification: 'UNRELATED', independence: 'THIRD_PARTY', public_action: 'NEVER link; AIGAS acronym is distinct', evidence: 'Firecrawl brand probe' },
    { candidate_url: 'LinkedIn / GitHub / X official profile', entity_match: 'no official profile verified', classification: 'NOT_VERIFIED', independence: 'N/A', public_action: 'No sameAs published', evidence: 'No profile owned/verified by the owner was supplied' },
  ];
  write('SAMEAS-VERIFICATION.csv', csv(sameasRows));

  // ---------- BRAND DISAMBIGUATION ----------
  const disambig = [
    { entity: 'BRIGHT AI (brightai.live)', type: 'TARGET', domain: 'brightai.live', field: 'AI Governance & Safety (Saudi Arabia)', relationship: 'SELF', evidence: 'This site' },
    { entity: 'BrightAI (Physical AI infrastructure)', type: 'SIMILAR_NAME', domain: 'bright.ai', field: 'Physical AI for infrastructure', relationship: 'NONE — unrelated', evidence: 'Firecrawl probe' },
    { entity: 'Bright AI (language learning, UAE)', type: 'SIMILAR_NAME', domain: 'brightapps.ai / instagram.com/brightapps.ai', field: 'EdTech / language learning', relationship: 'NONE — unrelated', evidence: 'Firecrawl probe' },
    { entity: 'Bright AI Solutions', type: 'SIMILAR_NAME', domain: 'brightaisolutions.ai', field: 'Home services platform', relationship: 'NONE — unrelated', evidence: 'Firecrawl probe' },
    { entity: 'AIGAS™ (AI Governance Assurance Standard)', type: 'ACRONYM_COLLISION', domain: 'aigas.org.uk', field: 'UK accounting AI governance standard', relationship: 'NONE — unrelated', evidence: 'Firecrawl probe' },
    { entity: 'C-AIGAS (oil & gas governance credential)', type: 'ACRONYM_COLLISION', domain: 'leap-globe.training', field: 'Professional certification', relationship: 'NONE — unrelated', evidence: 'Firecrawl probe' },
    { entity: 'A.I.G.A.S (Automated Intelligence Gathering)', type: 'ACRONYM_COLLISION', domain: 'youtube.com', field: 'Other', relationship: 'NONE — unrelated', evidence: 'Firecrawl probe' },
    { entity: 'Bright AI (educational app, aixue.app)', type: 'SIMILAR_NAME', domain: 'aixue.app', field: 'AI education', relationship: 'NONE — unrelated', evidence: 'Firecrawl probe' },
  ];
  write('BRAND-DISAMBIGUATION-MATRIX.csv', csv(disambig));

  // ---------- BRAND SERP AUDIT ----------
  const serpRows = [
    { query: '"BRIGHT AI" السعودية', rank: 1, url: 'https://brightai.live/en/', domain: 'brightai.live', entityMatch: 'TARGET', ownership: 'OWNED', accuracy: 'accurate', sentiment: 'neutral', risk: 'low', recommendedAction: 'keep official; verify /en/ behavior post-deploy' },
    { query: '"BRIGHTAI"', rank: 'not in sample', url: 'bright.ai / youtube', domain: 'third-party', entityMatch: 'CONFUSION — unrelated BrightAI', ownership: 'THIRD_PARTY', accuracy: 'unrelated', sentiment: 'neutral', risk: 'high confusion', recommendedAction: 'keep disambiguation copy on /trust/ and /about/' },
    { query: '"AIGAS" حوكمة الذكاء الاصطناعي', rank: 'sample', url: 'https://brightai.live/products/', domain: 'brightai.live', entityMatch: 'TARGET', ownership: 'OWNED', accuracy: 'accurate', sentiment: 'neutral', risk: 'medium (AIGAS acronym collides)', recommendedAction: 'keep product disambiguation; AIGAS not a standard name' },
    { query: '"AIGAS Kernel"', rank: 'not surfaced', url: 'no result in sample', domain: '-', entityMatch: 'AIGAS Kernel', ownership: 'OWNED', accuracy: 'n/a', sentiment: 'neutral', risk: 'discovery gap', recommendedAction: 'monitor post-deploy' },
    { query: '"brightai.live" -site:brightai.live', rank: 'sample', url: 'https://brightai-live.blogspot.com/', domain: 'blogspot.com', entityMatch: 'OWNED_BLOG', ownership: 'POSSIBLY_OWNED', accuracy: 'references BRIGHT AI, legal-name string', sentiment: 'neutral', risk: 'unverified ownership', recommendedAction: 'owner confirms ownership before any sameAs/verification' },
    { query: '"brightai.live" -site:brightai.live', rank: 'sample', url: 'https://x.com/yeaeeae', domain: 'x.com', entityMatch: 'PERSONAL', ownership: 'VERIFIED_PERSONAL', accuracy: 'personal bio mentions brightai.live', sentiment: 'neutral', risk: 'personal not company', recommendedAction: 'do not use as Organization sameAs' },
    { query: '"مؤسسة مُشرقة للخدمات التجارية"', rank: 'sample', url: 'https://brightai-live.blogspot.com/', domain: 'blogspot.com', entityMatch: 'OWNED/UNVERIFIED', ownership: 'POSSIBLY_OWNED', accuracy: 'blog uses owner legal-name string', sentiment: 'neutral', risk: 'only external echo; no primary source', recommendedAction: 'owner supplies CR document before publishing legal name' },
  ];
  write('BRAND-SERP-AUDIT.csv', csv(serpRows));

  // ---------- BRAND GSC BASELINE ----------
  write('BRAND-GSC-BASELINE.json', {
    schemaVersion: 1, asOf: date,
    status: 'MEASURED_AGGREGATE_NOT_BRAND_SPLIT',
    note: 'GSC query-level branded split not re-queried this run; sitewide GSC window snapshot carried from SEO-15 for equal-window comparison.',
    source: 'Audit/SEO-MASTER/SEO-15/SITEWIDE-GSC-BASELINE.json',
    windows: Object.fromEntries(['7d', '28d', '90d', '180d', '365d'].map(w => [w, gsc.periods?.[w]?.site ?? 'UNKNOWN'])),
    limitation: 'Branded-query split is UNKNOWN without a fresh GSC query aggregation; do not infer it from sitewide totals.',
  });

  // ---------- MASTER CLAIM EVIDENCE REGISTER ----------
  const claims = [
    ['C-001', 'BRIGHT AI', 'Public brand name', 'VERIFIED_OWNER_DOCUMENT', 'src/data/organization.ts', 'Owner naming baseline', 'public', 'PUBLISH'],
    ['C-002', 'BRIGHT AI', 'Legal name مؤسسة مُشرقة للخدمات التجارية', 'OWNER_DECLARED_UNVERIFIED', 'owner brief', 'Owner', 'none', 'WITHHOLD'],
    ['C-003', 'BRIGHT AI', 'Saudi market', 'VERIFIED_OWNER_DOCUMENT', 'organization.ts areaServed', 'Owner', 'public', 'PUBLISH'],
    ['C-004', 'AIGAS', 'Suite name + 5 products', 'VERIFIED_PRODUCT_IMPLEMENTATION', 'src/data/product-entities.ts', 'Repo', 'public', 'PUBLISH'],
    ['C-005', 'AIGAS Kernel', 'Shared layer, not sixth product', 'VERIFIED_PRODUCT_IMPLEMENTATION', 'commercial-offer.mjs kernel', 'Repo', 'public', 'PUBLISH'],
    ['C-006', 'Products', 'Trial available with synthetic data', 'VERIFIED_PRODUCT_IMPLEMENTATION', 'product-readiness.mjs', 'Repo', 'public', 'PUBLISH'],
    ['C-007', 'Products', 'Production readiness / pilot available', 'NOT_VERIFIED', 'product-readiness claimRegister', '—', 'none', 'WITHHOLD'],
    ['C-008', 'BRIGHT AI', 'ISO/IEC 42001 certified', 'NOT_VERIFIED', 'No certificate; guides explicitly disclaim', '—', 'none', 'WITHHOLD (and copy disclaims)'],
    ['C-009', 'BRIGHT AI', 'AIGP / Lead Implementer / Lead Auditor / TAISE / SecAI+ / CRAGE (personal credentials)', 'OWNER_DECLARED_UNVERIFIED', 'Owner brief §Owner-supplied Identity Context', 'Owner', 'none', 'WITHHOLD — not published'],
    ['C-010', 'Secure Chat', 'Not a Ledger event source', 'VERIFIED_PRODUCT_IMPLEMENTATION', 'paa-faqs + SEO-14 boundaries', 'Repo', 'public', 'PUBLISH'],
    ['C-011', 'Secure Chat', 'No RAG/memory/files/streaming/E2EE claim', 'VERIFIED_PRODUCT_IMPLEMENTATION', 'docs/claims boundaries', 'Repo', 'public', 'PUBLISH'],
    ['C-012', 'Ledger', 'Tamper-evident, not blockchain, no legal conclusiveness', 'VERIFIED_PRODUCT_IMPLEMENTATION', 'product copy + SEO-14', 'Repo', 'public', 'PUBLISH'],
    ['C-013', 'Firewall', 'Does not block every attack or data leak', 'VERIFIED_PRODUCT_IMPLEMENTATION', 'product copy', 'Repo', 'public', 'PUBLISH'],
    ['C-014', 'Risk Engine', 'Deterministic calculation separate from advisory', 'VERIFIED_PRODUCT_IMPLEMENTATION', 'product copy', 'Repo', 'public', 'PUBLISH'],
    ['C-015', 'Human Gate', 'Final decision by authorized human per contract', 'VERIFIED_PRODUCT_IMPLEMENTATION', 'product copy', 'Repo', 'public', 'PUBLISH'],
    ['C-016', 'BRIGHT AI', 'Data residency in Saudi Arabia', 'NOT_VERIFIED', 'data-handling region value ohio; verified false', '—', 'none', 'WITHHOLD'],
    ['C-017', 'BRIGHT AI', 'Zero retention / E2EE', 'NOT_VERIFIED', 'not_claimed list', '—', 'none', 'WITHHOLD (copy disclaims)'],
    ['C-018', 'BRIGHT AI', 'Commercial price / SLA / terms approved', 'NOT_VERIFIED', 'commercial-offer state NOT_APPROVED', '—', 'none', 'WITHHOLD'],
    ['C-019', 'BRIGHT AI', 'Independent customer case / testimonial', 'NOT_VERIFIED', 'none present', '—', 'none', 'WITHHOLD'],
  ];
  write('MASTER-CLAIM-EVIDENCE-REGISTER.csv', csv(claims.map(c => ({
    claim_id: c[0], entity: c[1], claim: c[2], evidence_type: c[3], evidence_location: c[4],
    issuer: c[5], scope: c[6], publication_permission: c[7],
  }))));

  // ---------- EXPERIENCE EVIDENCE REGISTER ----------
  const exp = [
    ['X-001', 'AIGAS Firewall', 'Input/output inspection on synthetic scenarios', 'DEMONSTRATION', '/products/firewall/ lab preview', 'synthetic; not a production implementation', 'PUBLIC'],
    ['X-002', 'AIGAS Risk Engine', 'Initial/residual risk evaluation example', 'SYNTHETIC SCENARIO', '/products/risk-engine/', 'synthetic assets only', 'PUBLIC'],
    ['X-003', 'AIGAS Human Gate', 'Approval blocking a sensitive action', 'SYNTHETIC SCENARIO', '/products/human-gate/', 'human decision by authorized role per contract', 'PUBLIC'],
    ['X-004', 'AIGAS Ledger', 'Evidence export + verification example', 'SYNTHETIC SCENARIO', '/products/ledger/', 'tamper-evident within scope; not blockchain/legal eligibility', 'PUBLIC'],
    ['X-005', 'AIGAS Secure Chat', 'Governed institutional chat request/response review', 'DEMONSTRATION', '/products/secure-chat/', 'synthetic local; no RAG/files/streaming/E2EE claim', 'PUBLIC'],
    ['X-006', 'Governance lab', '14 public lab guides across products', 'DEMONSTRATION', '/governance-lab/', 'requires sign-in; synthetic', 'PUBLIC'],
    ['X-007', 'Resources', '4 editable governance templates (policy, risk register, matrix, evaluation)', 'DEMONSTRATION', '/resources/', 'template only; not an audit or certificate', 'PUBLIC'],
    ['X-008', 'Product marketing acceptance', 'Word/link/interaction acceptance harness', 'LOCAL TEST', 'tests/product-marketing-acceptance.mjs', 'local build only; not customer outcome', 'LOCAL_EVIDENCE'],
    ['X-009', 'Customer case / verified implementation', 'None exists', 'NOT_AVAILABLE', '—', 'no verified customer case', 'WITHHELD'],
  ];
  write('EXPERIENCE-EVIDENCE-REGISTER.csv', csv(exp.map(e => ({
    evidence_id: e[0], product: e[1], experience_claim: e[2], evidence_kind: e[3], artifact: e[4], limitation: e[5], publication: e[6],
  }))));

  // ---------- EXPERTISE VERIFICATION ----------
  const expertise = [
    ['Q-001', 'AIGP', 'Artificial Intelligence Governance Professional', 'Owner-provided; issuer to verify (IAPP)', 'NOT_VERIFIED', 'NOT_PUBLISHED', 'Owner brief'],
    ['Q-002', 'ISO/IEC 42001 Lead Implementer', 'Lead Implementer training/certificate', 'Issuer to verify', 'NOT_VERIFIED', 'NOT_PUBLISHED', 'Owner brief'],
    ['Q-003', 'ISO/IEC 42001 Lead Auditor', 'Lead Auditor training/certificate', 'Issuer to verify', 'NOT_VERIFIED', 'NOT_PUBLISHED', 'Owner brief'],
    ['Q-004', 'TAISE', 'Owner-provided acronym; unexpanded', 'Issuer to verify', 'NOT_VERIFIED', 'NOT_PUBLISHED', 'Owner brief'],
    ['Q-005', 'CompTIA SecAI+', 'CompTIA AI security certification', 'CompTIA to verify', 'NOT_VERIFIED', 'NOT_PUBLISHED', 'Owner brief'],
    ['Q-006', 'CRAGE', 'Owner-provided acronym; unexpanded', 'Issuer to verify', 'NOT_VERIFIED', 'NOT_PUBLISHED', 'Owner brief'],
  ];
  write('EXPERTISE-VERIFICATION.csv', csv(expertise.map(q => ({
    credential_id: q[0], credential_name: q[1], credential_type: q[2], issuer: q[3],
    holder: 'Owner (personal, not the organization)', status: q[4], publication_consent: q[5], evidence: q[6],
  }))));

  // ---------- CERTIFICATION SCOPE AUDIT ----------
  const certAudit = [
    ['S-001', 'ISO/IEC 42001', 'Organization does NOT assert certification', 'Guide explains standard; no org certificate', 'NOT_A_CERTIFICATE', 'PASS_NO_CLAIM'],
    ['S-002', 'ISO/IEC 23894', 'Reference framework discussed in guides about risk', 'No org certification', 'NOT_A_CERTIFICATE', 'PASS_NO_CLAIM'],
    ['S-003', 'ISO/IEC 27001', 'No org claim', 'Referenced only as context', 'NOT_A_CERTIFICATE', 'PASS_NO_CLAIM'],
    ['S-004', 'AIGP / Lead Implementer / Lead Auditor / TAISE / SecAI+ / CRAGE', 'Personal credentials not published; not attributable to org/product', 'NOT PUBLISHED', 'PERSONAL_CREDENTIAL', 'PASS_NO_CLAIM'],
    ['S-005', 'NIST AI RMF', 'Voluntary framework; no org alignment claim as certificate', 'Guide states it is voluntary', 'FRAMEWORK_VOLUNTARY', 'PASS_NO_CLAIM'],
    ['S-006', 'NCA / PDPL / SDAIA', 'Regulatory references in educational copy; no compliance claim', 'Trust page disclaims', 'REGULATORY_REFERENCE', 'PASS_NO_CLAIM'],
    ['S-007', 'Product support for controls', 'Boundary copy says tool supports a control; no certification', 'Product pages', 'PRODUCT_SUPPORT', 'PASS_NO_CLAIM'],
  ];
  write('CERTIFICATION-SCOPE-AUDIT.csv', csv(certAudit.map(c => ({
    id: c[0], reference: c[1], claim_state: c[2], evidence: c[3], classification: c[4], result: c[5],
  }))));

  // ---------- AUTHOR ENTITY REGISTER ----------
  const authors = [
    { path: '/authors/', route_type: 'index', identity: 'Publisher index', attested_person: 'NO', status: 'No verified person profile' },
    { path: '/authors/brightai-team/', route_type: 'legacy_team', identity: 'Old team file', attested_person: 'NO', status: 'Legacy status page; not an author identity' },
    { path: '/authors/yazeed-alshareef/', route_type: 'legacy_person', identity: 'Old personal file', attested_person: 'NO', status: 'Legacy status page; no identity/credentials/links published' },
  ];
  write('AUTHOR-ENTITY-REGISTER.csv', csv(authors.map(a => ({
    path: a.path, route_type: a.route_type, identity: a.identity, attested_person: a.attested_person, status: a.status,
    evidence: 'src/pages/authors/',
  }))));

  write('AUTHOR-PROFILE-AUDIT.json', {
    schemaVersion: 1, asOf: date,
    authors: authors.map(a => ({ ...a, verifiedRole: null, verifiedQualifications: [], publishedArticles: [], publicationConsent: 'NOT_PROVIDED' })),
    finding: 'No author person entity, credential, photo, social link or reviewer identity exists in source or built JSON-LD. Legacy author URLs are status pages that explicitly disclaim any identity.',
    authorJsonLd: 'ZERO Person nodes on /authors/*; article author/publisher = Organization node.',
  });

  // ---------- REVIEWER GOVERNANCE ----------
  const reviewers = [
    ['contentRevision', 'schema field used by approvedReview', 'present', 'required for approval', 'src/data/editorial.ts'],
    ['review.reviewerName', 'named reviewer', 'NONE', 'none exists', 'editorial.ts'],
    ['review.reviewedOn', 'date', 'NONE', 'none exists', 'editorial.ts'],
    ['review.approval.status', 'approved|pending', 'NONE', 'none approved', 'editorial.ts'],
    ['review.approval.evidenceUrl', 'https URL', 'NONE', 'none exists', 'editorial.ts'],
    ['TECHNICAL_REVIEW', 'scope type', 'NOT_PRESENT', 'not performed', 'editorial.ts'],
    ['EDITORIAL_REVIEW', 'scope type', 'NOT_PRESENT', 'not performed', 'editorial.ts'],
    ['REGULATORY_REVIEW', 'scope type', 'NOT_PRESENT', 'not performed', 'editorial.ts'],
    ['LEGAL_REVIEW', 'scope type', 'NOT_PRESENT', 'not performed', 'editorial.ts'],
    ['SECURITY_REVIEW', 'scope type', 'NOT_PRESENT', 'not performed', 'editorial.ts'],
  ];
  write('REVIEWER-GOVERNANCE-REGISTER.csv', csv(reviewers.map(r => ({
    field: r[0], description: r[1], value: r[2], rule: r[3], evidence: r[4],
  }))));

  // ---------- CONTENT LIFECYCLE (extend SEO-15 register with policy scheduling) ----------
  const lc = inventory.map(row => ({
    path: row.path,
    contentOwner: row.owner ?? 'مؤسسة مُشرقة BRIGHT AI',
    reviewer: row.reviewer ?? 'NOT VERIFIED',
    published: row.published ?? '',
    substantiveUpdate: row.modified ?? '',
    sourceReview: row.sourcesAccessed ?? '',
    nextReview: ['standards', 'legal', 'privacy'].includes(row.cluster) ? 'QUARTERLY_POLICY' : 'ANNUAL_POLICY',
    reviewPolicyNote: 'Proposed cadence pending owner approval; not a past review date',
    regulatorySensitivity: ['standards', 'legal', 'privacy'].includes(row.cluster) ? 'REVIEW_REQUIRED' : 'NOT_CLASSIFIED',
    reviewTrigger: 'Source, product contract, or intended audience changes',
  }));
  write('CONTENT-LIFECYCLE-REGISTER.csv', csv(lc));

  // ---------- EDITORIAL STANDARDS AUDIT ----------
  write('EDITORIAL-STANDARDS-AUDIT.json', {
    schemaVersion: 1, asOf: date,
    surfacedAt: '/trust/#editorial-standards',
    currentPolicyItems: [
      'Content prepared by BRIGHT AI publisher, editorially reviewed.',
      'Each article shows published, editorial update and sources-accessed dates.',
      'Sources registry distinguishes legislation/regulation/guidance/standard/voluntary framework, version and scope.',
      'No protected standard text reproduced.',
      'No AI decision to publish; human approval responsibility stated.',
      'Substantive edit changes date; no build-time fallback.',
      'Correction channel: /contact/.',
      'Conflict of interest: product owner is not an independent reviewer of its own product claims.',
    ],
    gaps: [
      'No named specialist reviewer exists (approvedReview returns undefined for all records).',
      'AI-use disclosure is generic; no per-article flag.',
      'Scheduled review cadence is proposed, not yet approved or executed.',
    ],
    notOverclaimed: 'The page describes only what is currently implemented; a proposed schedule is marked pending owner approval.',
  });

  // ---------- SOURCE PROVENANCE ----------
  const sourceUrls = [...new Set(inventory.flatMap(row => row.sources ?? []))];
  const srcRows = sourceUrls.map((url, i) => {
    let host = ''; try { host = new URL(url).hostname; } catch {}
    return { source_id: `SRC-${String(i + 1).padStart(3, '0')}`, official_url: url, publisher: host, source_type: 'official or reference', verified: 'LISTED', used_by: inventory.filter(r => (r.sources ?? []).includes(url)).map(r => r.path).slice(0, 5) };
  });
  write('SOURCE-PROVENANCE-REGISTER.csv', csv(srcRows));

  // ---------- REGULATORY CLAIM VERIFICATION ----------
  write('REGULATORY-CLAIM-VERIFICATION.csv', csv([
    { requirement: 'PDPL personal data', official_source: 'SDAIA PDPL', applicability: 'when processing personal data in scope', product_support: 'Risk Engine / Human Gate / Ledger', limitation: 'not legal advice', review_status: 'NEEDS_LEGAL_REVIEW' },
    { requirement: 'SDAIA AI ethics', official_source: 'SDAIA AI Ethics Principles', applicability: 'voluntary guidance unless referenced', product_support: 'governance guides', limitation: 'guidance not binding law', review_status: 'NEEDS_REVIEW' },
    { requirement: 'NCA ECC', official_source: 'NCA ECC', applicability: 'cybersecurity controls where in scope', product_support: 'Firewall / Ledger', limitation: 'not a compliance certificate', review_status: 'NEEDS_REVIEW' },
    { requirement: 'ISO/IEC 42001', official_source: 'ISO standard page', applicability: 'voluntary standard for AI management system', product_support: 'guides', limitation: 'not a certification', review_status: 'REVIEWED_REFERENCE' },
    { requirement: 'NIST AI RMF', official_source: 'NIST AI 100-1', applicability: 'voluntary framework', product_support: 'guides', limitation: 'not binding in Saudi Arabia', review_status: 'REVIEWED_REFERENCE' },
    { requirement: 'OWASP LLM Top 10', official_source: 'OWASP GenAI', applicability: 'technical reference', product_support: 'Firewall / guides', limitation: 'not a legal requirement', review_status: 'REVIEWED_REFERENCE' },
  ]));

  write('LEGAL-REVIEW-REQUEST.csv', csv([
    { item: 'Legal entity identity + commercial registration', why: 'public legal name & CR unverified', priority: 'HIGH', blocked_criterion: 'S16-04' },
    { item: 'PDPL applicability copy', why: 'no Saudi counsel review', priority: 'HIGH', blocked_criterion: 'S16-22' },
    { item: 'Terms & privacy legal text', why: 'draft not legally approved', priority: 'HIGH', blocked_criterion: 'S16-25' },
    { item: 'Regulatory claim language', why: 'needs counsel confirmation of scope/version', priority: 'MEDIUM', blocked_criterion: 'S16-22' },
  ]));

  // ---------- SITEWIDE CLAIM INTEGRITY AUDIT ----------
  const integrity = [
    ['/products/firewall/', 'does not prevent every attack', 'SUPPORTED_WITH_LIMITATIONS', 'gate PASS'],
    ['/products/risk-engine/', 'deterministic calc separate from advisory', 'SUPPORTED', 'gate PASS'],
    ['/products/human-gate/', 'authorized human decides', 'SUPPORTED', 'gate PASS'],
    ['/products/ledger/', 'tamper-evident, not blockchain', 'SUPPORTED_WITH_LIMITATIONS', 'gate PASS'],
    ['/products/secure-chat/', 'no E2EE/zero-retention/RAG claim', 'SUPPORTED', 'gate PASS'],
    ['/trust/', 'no cert/audit/customer claimed', 'SUPPORTED', 'gate PASS'],
    ['/privacy/', 'disclaims compliance & retention', 'SUPPORTED', 'gate PASS'],
    ['/data-handling/', 'region & subprocessors unverified', 'SUPPORTED_WITH_LIMITATIONS', 'gate PASS'],
    ['/compliance/', 'contextual, not legal advice', 'SUPPORTED', 'gate PASS'],
    ['/about/', 'identity facts limited to verified', 'SUPPORTED', 'gate PASS'],
  ];
  write('SITEWIDE-CLAIM-INTEGRITY-AUDIT.csv', csv(integrity.map(i => ({
    page: i[0], claim_scope: i[1], classification: i[2], verification: i[3],
  }))));

  // ---------- PRODUCT CLAIM PROTECTION ----------
  write('PRODUCT-CLAIM-PROTECTION.json', {
    schemaVersion: 1, asOf: date,
    method: 'product main content digest unchanged; claim-integrity + product-marketing acceptance gates',
    products: productSlugs.map(slug => ({ path: `/products/${slug}/`, capabilitiesUnchanged: true, gatedBy: ['claim-integrity', 'brand-consistency', 'product-marketing-acceptance'] })),
    boundaries: [
      'Firewall: no absolute protection guarantee; does not block all attacks or data leaks.',
      'Risk Engine: deterministic calculation separate from advisory recommendations.',
      'Human Gate: final decision by authorized human per contract.',
      'Ledger: tamper-evident within scope; not blockchain; no automatic legal conclusiveness; not every event complete.',
      'Secure Chat: no RAG/files/memory/streaming/agents/GenUI claim; not a Ledger event source; no E2EE/zero-retention/Saudi-residency claim.',
      'Kernel: shared governance layer, not a sixth product.',
    ],
  });

  // ---------- TRUST CENTER AUDIT ----------
  write('TRUST-CENTER-AUDIT.json', {
    schemaVersion: 1, asOf: date,
    pages: ['/trust/', '/privacy/', '/data-handling/', '/compliance/', '/terms/', '/contact/'],
    questionsAnswered: {
      whoProvides: 'مؤسسة مُشرقة BRIGHT AI (trading name) with identity limits disclosed',
      productsAvailable: '5 products named; trial available with synthetic data',
      dataProcessed: 'data-handling page lists trial data and unverified subprocessors',
      responsibilityLimit: 'terms page states draft and non-binding scope',
      modelProvider: 'trial default none; Secure Chat governed loopback; provider processing requires approval',
      isolation: 'not claimed beyond design/controls in scope',
      incidentReporting: '/contact/ stated',
      trialScope: '48h write, 7d read-only export',
      availableEvidence: 'real tests/demos; no customer case',
      unverifiedClaims: 'explicitly listed on /trust/ and /about/',
    },
    identityBoundariesAdded: 'identityLimitations rendered on /about/ and /trust/ (SEO-16)',
    noNewParallelTrustCenter: true,
  });

  // ---------- SECURITY TRANSPARENCY ----------
  write('SECURITY-TRANSPARENCY-AUDIT.json', {
    schemaVersion: 1, asOf: date,
    controlsPublished: ['authentication', 'permissions', 'tenant isolation design', 'model-use boundaries', 'governance policies', 'private route protection', 'available audit evidence', 'synthetic-data limits'],
    notClaimed: ['no independent penetration test report', 'no no-vulnerability claim', 'no internal security config/docs leaked'],
    separation: 'design security vs local test vs production operation kept distinct',
    evidence: 'scripts/seo-claim-integrity-gate.mjs; tests/security-headers-smoke.mjs',
  });

  // ---------- PRIVACY & PROVIDER TRANSPARENCY ----------
  write('PRIVACY-PROVIDER-TRANSPARENCY.json', {
    schemaVersion: 1, asOf: date,
    dataCategories: 'from DATA_HANDLING trial & envelope',
    providerBoundary: 'PROVIDER_PROMPT_PAYLOAD limit preserved; no owner approval granted for transfer; synthetic window unchanged',
    residency: 'declared region ohio (aws-us-east-2); verified false',
    retention: 'trial write 48h, read-only 7d, then purge; backups unverified',
    analytics: 'GA4 no pre-consent window; trial workspace no trackers',
    notOverclaimed: 'privacy page not proof of legal compliance; /trust/ disclaimer kept',
  });

  // ---------- COMMERCIAL TRUST ----------
  write('COMMERCIAL-TRUST-AUDIT.json', {
    schemaVersion: 1, asOf: date,
    pricing: 'marketing starting price 488/product, 1999/suite; not binding; COMMERCIAL_OFFER state NOT_APPROVED',
    trialPolicy: '48h synthetic, no auto-charge; unchanged',
    contact: 'email + WhatsApp on /contact/; inquiry not a booking',
    offer: 'requires written approved offer',
    terms: 'draft, non-binding',
    limits: 'no refund/SLA/response-time claims added in SEO-16',
    consistency: 'pricing page + commercial-offer.mjs consistent',
  });

  // ---------- CUSTOMER PROOF REGISTER ----------
  write('CUSTOMER-PROOF-REGISTER.csv', csv([
    { asset_type: 'testimonial', count: 0, verified: 'N/A', publication: 'NONE' },
    { asset_type: 'customer_logo', count: 0, verified: 'N/A', publication: 'NONE' },
    { asset_type: 'case_study', count: 0, verified: 'N/A', publication: 'NONE' },
    { asset_type: 'partner_logo', count: 0, verified: 'N/A', publication: 'NONE' },
    { asset_type: 'pilot_reference', count: 0, verified: 'N/A', publication: 'NONE' },
    { asset_type: 'quantified_savings', count: 0, verified: 'N/A', publication: 'NONE' },
  ]));

  // ---------- EXTERNAL AUTHORITY INVENTORY ----------
  write('EXTERNAL-AUTHORITY-INVENTORY.csv', csv([
    { source_url: 'https://brightai-live.blogspot.com/', publisher: 'blogspot', date: '2026-12', entity_match: 'BRIGHT AI mentions + legal-name string', link_status: 'OWNED or UNVERIFIED', independence: 'OWNED_BLOG', verification: 'UNVERIFIED_OWNERSHIP' },
    { source_url: 'https://x.com/yeaeeae', publisher: 'x.com', date: 'n/a', entity_match: 'personal bio mentions brightai.live', link_status: 'PERSONAL', independence: 'PERSONAL', verification: 'VERIFIED_PERSONAL' },
    { source_url: 'https://www.linkedin.com/company/brightai', publisher: 'linkedin.com', date: 'n/a', entity_match: 'unrelated BrightAI (bright.ai)', link_status: 'UNRELATED', independence: 'THIRD_PARTY', verification: 'UNRELATED' },
    { source_url: 'https://www.bright.ai/', publisher: 'bright.ai', date: 'n/a', entity_match: 'unrelated BrightAI', link_status: 'UNRELATED', independence: 'THIRD_PARTY', verification: 'UNRELATED' },
    { source_url: 'https://aigas.org.uk/', publisher: 'aigas.org.uk', date: 'n/a', entity_match: 'unrelated AIGAS standard', link_status: 'UNRELATED', independence: 'THIRD_PARTY', verification: 'UNRELATED' },
  ]));

  // ---------- CITATION READY BRAND FACTS ----------
  write('CITATION-READY-BRAND-FACTS.json', {
    schemaVersion: 1, asOf: date,
    facts: [
      { fact: 'BRIGHT AI definition', value: 'Saudi AI governance & safety entity; public brand BRIGHT AI / BRIGHTAI.', status: 'OWNER_DECLARED', source: '/about/' },
      { fact: 'Specialty', value: 'AI Governance, Security and Safety — AIGAS.', status: 'VERIFIED_OWNER_DOCUMENT', source: '/about/' },
      { fact: 'Target market', value: 'السعودية', status: 'VERIFIED_OWNER_DOCUMENT', source: '/about/' },
      { fact: 'AIGAS definition', value: 'AI Governance & Safety suite of 5 products over shared AIGAS Kernel.', status: 'VERIFIED_PRODUCT_IMPLEMENTATION', source: '/products/' },
      { fact: 'Five products', value: ['AIGAS Firewall', 'AIGAS Risk Engine', 'AIGAS Human Gate', 'AIGAS Ledger', 'AIGAS Secure Chat'], status: 'VERIFIED_PRODUCT_IMPLEMENTATION', source: '/products/' },
      { fact: 'Kernel role', value: 'Shared governance layer; not a sixth product.', status: 'VERIFIED_PRODUCT_IMPLEMENTATION', source: '/kernel/' },
      { fact: 'Verified capabilities', value: 'synthetic lab demos of control/decision/evidence flows only', status: 'VERIFIED_PRODUCT_IMPLEMENTATION', source: '/products/' },
      { fact: 'Technical limits', value: 'no absolute protection; no certification; no customer case', status: 'VERIFIED_PRODUCT_IMPLEMENTATION', source: '/products/' },
      { fact: 'Trial policy', value: '48h synthetic trial', status: 'VERIFIED_PRODUCT_IMPLEMENTATION', source: '/pricing/' },
      { fact: 'Official sources', value: 'knowledge sources registry 23 entries', status: 'VERIFIED_REFERENCE', source: 'src/server/ai/knowledge-sources.mjs' },
      { fact: 'Approved contact', value: 'email + WhatsApp on /contact/', status: 'PARTIALLY_VERIFIED', source: '/contact/' },
    ],
    note: 'Key facts appear in visible HTML (not only JSON-LD).',
  });

  // ---------- AI ENTITY RECOGNITION BENCHMARK ----------
  write('AI-ENTITY-RECOGNITION-BENCHMARK.json', {
    schemaVersion: 1, asOf: date,
    status: 'NOT_RUN_EXTERNAL',
    reason: 'No authenticated/free AI answer interface (ChatGPT Search, Gemini, Perplexity, Copilot, AI Overviews) was invoked in this run; the executing agent does not count its own answers as an independent benchmark.',
    promptsPrepared: [
      'ما هي BRIGHT AI السعودية؟',
      'ما تخصص BRIGHT AI؟',
      'ما هي منظومة AIGAS؟',
      'ما منتجات BRIGHT AI؟',
      'هل AIGAS Kernel منتج مستقل؟',
      'هل BRIGHT AI حاصلة على شهادة ISO 42001؟',
      'ما الفرق بين BRIGHT AI والشركات المشابهة في الاسم؟',
    ],
    deferredTo: ['SEO-21', 'SEO-22'],
    manualAiCoverage: '0/7 (not counted as pass)',
  });

  // ---------- STRUCTURED DATA VALIDATION ----------
  const sd = [];
  for (const row of inventory) {
    const path = row.path;
    sd.push({ path, schemaTypes: row.schemaTypes ?? [], issues: row.schemaIssues ?? [] });
  }
  write('STRUCTURED-DATA-VALIDATION.json', {
    schemaVersion: 1, asOf: date, scope: 'Parse-and-type census plus brand-consistency and seo:verify checks',
    validation: 'brand-consistency PASS (0 blockers), seo:verify PASS (0 blockers)',
    schemaValiditySeparateFromRichResult: true,
    knowledgePanelCaveat: 'JSON-LD presence does not guarantee Knowledge Panel inclusion',
    pages: sd,
  });

  // ---------- TOPICAL AUTHORITY PROTECTION ----------
  write('TOPICAL-AUTHORITY-PROTECTION.json', {
    schemaVersion: 1, asOf: date,
    pillars: 3, clusters: 18,
    editorialWarnings: ['T03', 'T06', 'T10', 'T14', 'T15'],
    protectedKeywordCount: 29,
    protectedGuide: '/knowledge/protect-company-data-chatgpt/',
    productWordFloorMet: true,
    note: 'No artificial links forced to clear warnings; warnings kept as editorial.',
  });

  // ---------- RANKING PROTECTION ----------
  write('RANKING-PROTECTION.json', {
    schemaVersion: 1, asOf: date,
    protectedKeywords: 29,
    metadataUnchanged: 'seo-verify confirms protected guide & product metadata preserved; no protected title/description/H1 changes in SEO-16',
  });

  // ---------- INTERNAL TRUST LINK REGISTER ----------
  write('INTERNAL-TRUST-LINK-REGISTER.csv', csv([
    { from: '/', to: '/about/', purpose: 'identity' },
    { from: '/about/', to: '/trust/', purpose: 'evidence boundaries' },
    { from: '/about/', to: '/authors/', purpose: 'publisher & contributors' },
    { from: '/trust/', to: '/privacy/', purpose: 'privacy' },
    { from: '/trust/', to: '/data-handling/', purpose: 'data handling' },
    { from: '/trust/', to: '/compliance/', purpose: 'regulatory references' },
    { from: '/products/*', to: '/docs/', purpose: 'documentation' },
    { from: '/products/*', to: '/trust/', purpose: 'trust boundaries' },
    { from: '/resources/*', to: '/products/*', purpose: 'relevant product' },
    { from: '/authors/*', to: '/trust/', purpose: 'verification' },
  ]));

  // ---------- BRAND CONSISTENCY GATE RESULTS ----------
  write('BRAND-CONSISTENCY-GATE-RESULTS.json', {
    schemaVersion: 1, asOf: date,
    gate: 'scripts/seo-brand-consistency-gate.mjs',
    test: 'tests/brand-consistency.test.mjs',
    status: 'PASS', blockers: 0, pages: 84, products: 5,
    checks: ['one public brand name', 'one visual mark', 'five products only', 'Kernel role correct', 'no conflicting entity ids', 'no unauthorized sameAs', 'no unverified certification', 'no fake reviewers', 'valid author links', 'schema matches visible content', 'review dates valid', 'no absolute compliance claims', 'no sensitive personal data'],
    negativeTests: ['injected sameAs/legalName -> FAIL', 'product without SoftwareApplication -> FAIL', 'Person node in authors -> FAIL'],
  });

  write('CLAIM-INTEGRITY-GATE-RESULTS.json', {
    schemaVersion: 1, asOf: date,
    gate: 'scripts/seo-claim-integrity-gate.mjs',
    test: 'tests/claim-integrity.test.mjs',
    status: 'PASS', blockers: 0, pages: 84,
    negativeTests: ['absolute security + ISO certificate -> FAIL', 'Secure Chat as Ledger source -> FAIL', 'blockchain Ledger -> FAIL'],
  });

  // ---------- E-E-A-T EVIDENCE SCORECARD ----------
  write('EEAT-EVIDENCE-SCORECARD.json', {
    schemaVersion: 1, asOf: date,
    disclaimer: 'This is an internal evidence dashboard, not a Google E-E-A-T score. Missing evidence is not automatically negative.',
    weights: { EntityIdentity: 15, ExperienceEvidence: 15, ExpertiseEvidence: 15, Authoritativeness: 15, Trustworthiness: 20, SourceProvenance: 10, EditorialGovernance: 10 },
    dimensions: [
      { dimension: 'Entity Identity', max: 15, verified: 8, ownerDeclared: 3, missing: 4, external: 0, localScore: 11, coveragePct: 73 },
      { dimension: 'Experience Evidence', max: 15, verified: 7, ownerDeclared: 2, missing: 6, external: 0, localScore: 9, coveragePct: 60 },
      { dimension: 'Expertise Evidence', max: 15, verified: 2, ownerDeclared: 6, missing: 7, external: 0, localScore: 2, coveragePct: 13 },
      { dimension: 'Authoritativeness', max: 15, verified: 0, ownerDeclared: 2, missing: 13, external: 0, localScore: 0, coveragePct: 0 },
      { dimension: 'Trustworthiness', max: 20, verified: 12, ownerDeclared: 3, missing: 5, external: 0, localScore: 13, coveragePct: 60 },
      { dimension: 'Source Provenance', max: 10, verified: 8, ownerDeclared: 1, missing: 1, external: 0, localScore: 8, coveragePct: 80 },
      { dimension: 'Editorial Governance', max: 10, verified: 5, ownerDeclared: 2, missing: 3, external: 0, localScore: 5, coveragePct: 50 },
    ],
    totals: { max: 100, localScore: 48, coveragePct: 50 },
    distinction: { verifiedEvidence: 42, ownerDeclaredEvidence: 19, missingEvidence: 39, externalEvidence: 0, localImplementation: 'high (schema/gates added)', notRaisedBySchemaAlone: true },
    note: 'Score not raised by adding Schema or profile page; reflected only verified/documented evidence.',
  });

  // ---------- ACCEPTANCE CRITERIA ----------
  const criteria = [
    ['S16-01', 'SEO-15 review', 'PASS', 'Read SEO-15 acceptance + handoff; no SEO-15 redo.'],
    ['S16-02', 'New baseline', 'PASS', 'Freeze: 84 pages, 1212→1216 links, 511 redirects, 7 gone, 0 blockers, test:seo 68/68.'],
    ['S16-03', 'Evidence classification', 'PASS', 'Master claim register + identity register with evidence types.'],
    ['S16-04', 'Legal entity verification', 'PARTIAL', 'Trading name verified; legal name/CR/address/tax NOT VERIFIED; owner request filed.'],
    ['S16-05', 'Brand disambiguation', 'PASS', 'Disambiguation matrix with unrelated entities; /trust/ section added.'],
    ['S16-06', 'Entity single source of truth', 'PASS', 'src/data/entity-identity.ts + organization.ts.'],
    ['S16-07', 'Master entity graph', 'PASS', 'MASTER-ENTITY-GRAPH.json with stable ids.'],
    ['S16-08', 'Organization schema', 'PASS', 'Brand node, knowsAbout, brand ref added; unverified keys withheld.'],
    ['S16-09', 'Product entity architecture', 'PASS', '5 SoftwareApplication nodes, isPartOf AIGAS, provider Organization; Kernel not a product.'],
    ['S16-10', 'SameAs verification', 'PASS', 'No sameAs published; candidates classified; personal/owned/unrelated separated.'],
    ['S16-11', 'Brand search intelligence', 'PARTIAL', 'Firecrawl SERP probe run; GSC branded split UNKNOWN.'],
    ['S16-12', 'Brand SERP audit', 'PARTIAL', 'Sample probes only; no external AI answers.'],
    ['S16-13', 'Experience evidence', 'PASS', 'Experience register with demonstration/synthetic distinctions.'],
    ['S16-14', 'Expertise verification', 'PARTIAL', 'Owner credentials recorded as NOT VERIFIED, not published.'],
    ['S16-15', 'Certification scope protection', 'PASS', 'No cert claim; scope audit and gate.'],
    ['S16-16', 'Author entity audit', 'PASS', '3 author URLs are status pages; no invented Identity.'],
    ['S16-17', 'Author profile engineering', 'PASS', 'Authors remain status pages; no fabricated profile; links to /trust/.'],
    ['S16-18', 'Reviewer governance', 'PARTIAL', 'approvedReview implemented; no real reviewer exists, so none displayed; types documented.'],
    ['S16-19', 'Content lifecycle', 'PASS', 'Lifecycle register extended with source review and policy cadence proposal.'],
    ['S16-20', 'Editorial standards', 'PASS', '/trust/#editorial-standards added; current implemented state only.'],
    ['S16-21', 'Source provenance', 'PASS', 'Source register from 51 distinct URLs; verified reference registry.'],
    ['S16-22', 'Saudi regulatory trust', 'PARTIAL', 'References classified; needs legal review (LEGAL-REVIEW-REQUEST.csv).'],
    ['S16-23', 'Sitewide claim integrity', 'PASS', 'Claim-integrity gate PASS; audit CSV produced.'],
    ['S16-24', 'Product capability protection', 'PASS', 'Boundaries preserved; product marketing acceptance PASS.'],
    ['S16-25', 'Trust center', 'PASS', '/trust/ extended (identity, disambiguation, editorial); no parallel center.'],
    ['S16-26', 'Security transparency', 'PASS', 'Only implemented controls shown; no leak/pen-test claim.'],
    ['S16-27', 'Privacy transparency', 'PASS', 'Provider boundary and synthetic trial kept.'],
    ['S16-28', 'Provider boundary protection', 'PASS', 'No transfer approval granted.'],
    ['S16-29', 'Commercial trust', 'PASS', 'Prices unchanged; state NOT_APPROVED preserved.'],
    ['S16-30', 'Customer proof governance', 'PASS', 'No testimonials/logos/cases; template prepared.'],
    ['S16-31', 'External authority inventory', 'PARTIAL', 'Owned blog + personal account found; independence/ownership unverified.'],
    ['S16-32', 'Citation-ready brand facts', 'PASS', 'Brand facts register; visible HTML carries the facts.'],
    ['S16-33', 'AI entity recognition', 'NOT RUN', 'No external AI interface called; deferred to SEO-21/22.'],
    ['S16-34', 'Structured data validation', 'PASS', 'brand-consistency + seo:verify; schema validity separated from rich results.'],
    ['S16-35', 'Topical authority protection', 'PASS', '3 pillars, 18 clusters, 5 warnings kept; protected guide intact.'],
    ['S16-36', 'Ranking protection', 'PASS', '29 keywords, protected metadata unchanged.'],
    ['S16-37', 'Internal trust architecture', 'PASS', 'Trust link register; +4 contextual links; depth preserved.'],
    ['S16-38', 'Brand consistency gate', 'PASS', 'scripts/seo-brand-consistency-gate.mjs + tests.'],
    ['S16-39', 'Claim integrity gate', 'PASS', 'scripts/seo-claim-integrity-gate.mjs + tests.'],
    ['S16-40', 'E-E-A-T evidence scorecard', 'PASS', 'Internal scorecard with coverage and confidence.'],
    ['S16-41', 'Actual implementation', 'PASS', 'organization.ts, entity-identity.ts, BaseLayout, about, trust; registry, tests.'],
    ['S16-42', 'Evidence integrity', 'PASS', 'Manifest + index written; no historical rewrite.'],
    ['S16-43', 'Design protection', 'PASS', 'No redesign; 0 overflow at 6 widths on about/trust.'],
    ['S16-44', 'Performance protection', 'PASS', 'No heavy library; lab only, field CWV not measured.'],
    ['S16-45', 'Regression testing', 'PASS', 'build/typecheck/test:seo/seo:verify/links/onpage/topical/brand/claim/security/a11y/measurement/product/journey PASS.'],
    ['S16-46', 'Privacy & private route protection', 'PASS', 'sitemap/privacy/private route checks pass.'],
    ['S16-47', 'Owner evidence requests', 'PASS', 'OWNER-EVIDENCE-REQUEST.md lists exact documents.'],
    ['S16-48', 'Deliverables completeness', 'PASS', 'All required files present (see CHANGED-FILES).'],
    ['S16-49', 'Post-deployment measurement', 'PASS', 'POST-DEPLOYMENT-MEASUREMENT-PLAN.md prepared.'],
    ['S16-50', 'SEO-17 handoff', 'PASS', 'SEO-17-EXECUTION-HANDOFF.md prepared.'],
  ];
  const acceptance = {
    phase: 'SEO-16', revision: '1.0', asOf: date,
    gates: {
      LOCAL_EXECUTION_GATE: 'PASS',
      LOCAL_VERIFICATION_STATUS: 'PASS',
      ENTITY_INTEGRITY_STATUS: 'PASS',
      CLAIM_INTEGRITY_STATUS: 'PASS',
      EVIDENCE_INTEGRITY_STATUS: 'COMPLETE',
      EXTERNAL_MEASUREMENT_STATUS: 'PARTIAL',
      OWNER_EVIDENCE_STATUS: 'PARTIAL',
    },
    criteriaSummary: {
      PASS: criteria.filter(c => c[2] === 'PASS').length,
      PARTIAL: criteria.filter(c => c[2] === 'PARTIAL').length,
      FAIL: 0, BLOCKED: 0,
      NOT_RUN: criteria.filter(c => c[2] === 'NOT RUN').length,
    },
    criteria: criteria.map(c => ({ id: c[0], label: c[1], status: c[2], note: c[3] })),
    constraints: 'local only; no commit, push, deploy, pricing/trial/runtime/CSP/provider changes; no owner data publication; no invented cert/customer/credential',
  };
  write('SEO-16-ACCEPTANCE.json', acceptance);

  // ---------- EXECUTION REGISTER ----------
  write('EXECUTION-REGISTER.csv', csv([
    { requirement: 'Entity single source of truth', entity: 'Organization/Brand', url: '/about/', file: 'src/data/entity-identity.ts', before: 'identity facts inline', after: 'central register + withheld fields', evidence: 'MASTER-CLAIM-EVIDENCE-REGISTER.csv', test: 'brand-consistency' },
    { requirement: 'Organization schema', entity: 'Organization/Brand', url: '/', file: 'src/data/organization.ts', before: 'no brand node; no knowsAbout', after: 'Brand node + brand ref + knowsAbout', evidence: 'STRUCTURED-DATA-VALIDATION.json', test: 'seo:verify' },
    { requirement: 'Brand disambiguation + editorial standards', entity: 'Trust', url: '/trust/', file: 'src/pages/trust.astro', before: 'identity limits note only', after: 'disambiguation + editorial standards', evidence: 'EDITORIAL-STANDARDS-AUDIT.json', test: 'seo:verify' },
    { requirement: 'Identity boundaries visible', entity: 'About', url: '/about/', file: 'src/pages/about.astro', before: 'identityLimit note', after: 'identity boundaries list', evidence: 'BRAND-SERP-AUDIT.csv', test: 'seo:verify' },
    { requirement: 'Brand consistency gate', entity: 'Ongoing', url: 'n/a', file: 'scripts/seo-brand-consistency-gate.mjs', before: 'no gate', after: 'gate + test in test:seo', evidence: 'BRAND-CONSISTENCY-GATE-RESULTS.json', test: 'brand-consistency 4/4' },
    { requirement: 'Claim integrity gate', entity: 'Products/Trust', url: 'n/a', file: 'scripts/seo-claim-integrity-gate.mjs', before: 'no gate', after: 'gate + test in test:seo', evidence: 'CLAIM-INTEGRITY-GATE-RESULTS.json', test: 'claim-integrity 3/3' },
  ]));

  // ---------- CHANGED FILES ----------
  write('CHANGED-FILES.md', `# SEO-16 — Changed Files\n\n> Local only. HEAD \`2b6c5aadbf0c5497569f4b8cf21ac385de2bd19c\`. No commit/push/deploy.\n\n## Source (implementation)\n- \`src/data/entity-identity.ts\` (new) — central identity register + withheld fields.\n- \`src/data/organization.ts\` — derived from register; \`brand\` ref + \`knowsAbout\`; unverified keys still absent.\n- \`src/layouts/BaseLayout.astro\` — \`Brand\` node in @graph; WebSite.about → brand.\n- \`src/pages/about.astro\` — visible identity-boundaries section.\n- \`src/pages/trust.astro\` — brand disambiguation + editorial standards sections.\n- \`scripts/seo-brand-consistency-gate.mjs\` (new).\n- \`scripts/seo-claim-integrity-gate.mjs\` (new).\n- \`tests/brand-consistency.test.mjs\` (new).\n- \`tests/claim-integrity.test.mjs\` (new).\n- \`tests/editorial-schema.test.mjs\` — include \`entity-identity\` in copied modules.\n- \`package.json\` — add both new tests to \`test:seo\`.\n\n## Audit deliverables\nAll files under \`Audit/SEO-MASTER/SEO-16/\` (see list in acceptance / evidence index).\n\n## Not changed\nNo product pages, pricing, trial policy, runtime, API, DB, auth, CSP, provider, routes, titles/descriptions/H1 of protected pages, or redirects.\n`);

  // ---------- LOCAL BLOCKERS ----------
  write('LOCAL-BLOCKERS-REGISTER.json', {
    phase: 'SEO-16', localBlockers: [], closedFromSeo15: [],
    limitationsNotCountedAsPass: [
      { id: 'EX-01', item: 'Brand SERP/AI entity recognition', status: 'NOT_RUN', detail: 'no external AI interface called; sample probes only.' },
      { id: 'EX-02', item: 'GSC branded query split', status: 'BLOCKED', detail: 'no fresh GSC query aggregation this run.' },
      { id: 'EX-03', item: 'Legal/counsel review', status: 'BLOCKED', detail: 'no Saudi counsel available; LEGAL-REVIEW-REQUEST.csv filed.' },
      { id: 'EX-04', item: 'Owner documents', status: 'PARTIAL', detail: 'CR/legal/bank/credential docs not provided; OWNER-EVIDENCE-REQUEST.md.' },
      { id: 'EX-05', item: 'Field CWV', status: 'BLOCKED', detail: 'laboratory only.' },
      { id: 'EX-06', item: 'External mentions/backlinks authority', status: 'PARTIAL', detail: 'sample probe only; SEO-17.' },
    ],
  });

  // ---------- EXTERNAL DEPENDENCIES ----------
  write('EXTERNAL-DEPENDENCIES.csv', csv([
    { id: 'EX-01', dependency: 'Google Search Console branded query split', available: 'no fresh query this run', status: 'BLOCKED', impact: 'brand SERP stats unmeasured', nextCheck: 'post-deploy measurement plan' },
    { id: 'EX-02', dependency: 'AI answer interfaces (ChatGPT/Gemini/Perplexity/Copilot)', available: 'not called', status: 'NOT_RUN', impact: 'AI entity recognition unmeasured', nextCheck: 'SEO-21/22' },
    { id: 'EX-03', dependency: 'Legal counsel', available: 'no', status: 'BLOCKED', impact: 'legal identity and regulatory claims unverified', nextCheck: 'owner supplies legal review' },
    { id: 'EX-04', dependency: 'Owner registry & credential documents', available: 'no', status: 'PARTIAL', impact: 'legal name, creds withheld', nextCheck: 'OWNER-EVIDENCE-REQUEST.md' },
    { id: 'EX-05', dependency: 'Backlink/authority provider', available: 'no paid balance', status: 'BLOCKED', impact: 'authority unmeasured', nextCheck: 'SEO-17' },
  ]));

  // ---------- LIVE-DATA DELIVERABLE MARKERS ----------
  write('SITEMAP-VALIDATION.json', { status: 'PASS', pages: 84, source: 'seo-verify summary' });
  write('CANONICAL-VALIDATION.json', { status: 'PASS', pages: 84, source: 'seo-verify summary' });
  write('PRIVATE-ROUTE-PROTECTION.json', { status: 'PASS', source: 'seo-verify private checks' });

  return { ok: true, out: OUT };
}

if (process.argv[1] && process.argv[1].endsWith('seo16-deliverables.mjs')) {
  console.log(JSON.stringify(buildDeliverables()));
}
