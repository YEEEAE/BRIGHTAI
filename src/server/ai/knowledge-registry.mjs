// R12.8.2-D — Governed Knowledge Registry.
//
// One versioned, validated registry of authoritative references with explicit
// jurisdiction, category, applicability, licensing and verification metadata.
// Knowledge visibility classes are kept separate: public authoritative,
// internal product knowledge, tenant-private and user-provided documents must
// never mix. The registry contains no tenant data; authorization filters ensure
// a tenant-scoped request can only resolve sources owned by that scope.

import { createHash } from 'node:crypto';
import { z } from 'zod';
import { KernelError } from '../kernel/core.mjs';
import { KNOWLEDGE_SOURCES } from './knowledge-sources.mjs';

export const KNOWLEDGE_REGISTRY_VERSION = 'aigas-knowledge-registry-v1';
export const KNOWLEDGE_VISIBILITY = Object.freeze([
  'PUBLIC_AUTHORITATIVE', 'INTERNAL_PRODUCT', 'TENANT_PRIVATE', 'USER_DOCUMENT', 'SYNTHETIC_DEMONSTRATION',
]);
export const KNOWLEDGE_CATEGORIES = Object.freeze([
  'BINDING_LEGISLATION', 'REGULATORY_REQUIREMENT', 'MANDATORY_ORGANIZATIONAL_POLICY',
  'VOLUNTARY_STANDARD', 'FRAMEWORK', 'TECHNICAL_GUIDANCE', 'RECOMMENDED_PRACTICE',
  'INTERNAL_PRODUCT_KNOWLEDGE',
]);
export const BINDING_STATUSES = Object.freeze([
  'BINDING_LEGISLATION', 'REGULATORY_REQUIREMENT', 'MANDATORY_ORGANIZATIONAL_POLICY',
  'VOLUNTARY_STANDARD', 'VOLUNTARY_FRAMEWORK', 'TECHNICAL_GUIDANCE', 'RECOMMENDED_PRACTICE',
  'INTERNAL_PRODUCT_DOCUMENTATION',
]);
export const VERIFICATION_STATUSES = Object.freeze([
  'VERIFIED_REFERENCE', 'OFFICIAL_PORTAL_REACHED', 'LISTED_BY_OFFICIAL_PAGE',
  'EXISTING_PROJECT_REFERENCE', 'INTERNAL_VERIFIED', 'PENDING_VERIFICATION',
]);
export const LICENSING_STATUSES = Object.freeze([
  'PUBLIC_OFFICIAL', 'OPEN_LICENSE', 'COPYRIGHT_RESTRICTED', 'INTERNAL',
]);
const PRODUCTS = ['firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat', 'kernel'];

const chunkSchema = z.strictObject({
  id: z.string().trim().min(3).max(160),
  textAr: z.string().trim().min(20).max(2000),
  textEn: z.string().trim().min(20).max(2000).optional(),
  clauseRef: z.string().trim().min(1).max(120).nullable(),
});

const sourceSchema = z.strictObject({
  id: z.string().regex(/^[A-Z0-9][A-Z0-9.-]{2,80}$/),
  officialTitle: z.string().trim().min(3).max(300),
  titleAr: z.string().trim().min(3).max(200),
  issuingOrganization: z.string().trim().min(2).max(200),
  officialUrl: z.string().url().refine(url => url.startsWith('https://'), 'https required'),
  jurisdiction: z.string().trim().min(2).max(40),
  publicationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  version: z.string().trim().min(1).max(160),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  language: z.enum(['ar', 'en', 'ar-en']),
  category: z.enum(KNOWLEDGE_CATEGORIES),
  bindingStatus: z.enum(BINDING_STATUSES),
  products: z.array(z.enum(PRODUCTS)).min(1),
  applicability: z.strictObject({
    condition: z.string().trim().min(5).max(400),
    limitations: z.string().trim().min(5).max(500),
  }),
  licensing: z.strictObject({
    status: z.enum(LICENSING_STATUSES),
    fullTextIncluded: z.literal(false),
    note: z.string().trim().min(3).max(300),
  }),
  verification: z.strictObject({
    status: z.enum(VERIFICATION_STATUSES),
    lastVerifiedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    method: z.string().trim().min(1).max(120),
    note: z.string().trim().min(5).max(400),
    verified: z.boolean(),
  }),
  authorityRank: z.number().int().min(1).max(9),
  visibility: z.enum(KNOWLEDGE_VISIBILITY),
  superseded: z.boolean(),
  supersededBy: z.string().nullable(),
  summaryAr: z.string().trim().min(20).max(1500),
  keyPoints: z.array(z.string().trim().min(4).max(300)).min(1).max(12),
  retrievalTerms: z.array(z.string().trim().min(2).max(80)).min(1).max(24),
  chunks: z.array(chunkSchema).min(1).max(8),
  // Private/document visibility classes require an owning scope. Public
  // sources must not carry them.
  tenantId: z.string().trim().min(1).max(80).optional(),
  ownerUserId: z.string().trim().min(1).max(80).optional(),
});

function buildRegistry() {
  const seen = new Set();
  const byId = new Map();
  for (const raw of KNOWLEDGE_SOURCES) {
    const parsed = sourceSchema.parse(raw);
    if (seen.has(parsed.id)) {
      throw new KernelError(500, 'KNOWLEDGE_DUPLICATE_ID', `معرّف مصدر معرفة مكرر: ${parsed.id}`);
    }
    seen.add(parsed.id);
    const chunkIds = new Set();
    for (const chunk of parsed.chunks) {
      if (chunkIds.has(chunk.id)) throw new KernelError(500, 'KNOWLEDGE_DUPLICATE_CHUNK', `معرّف مقطع مكرر: ${chunk.id}`);
      chunkIds.add(chunk.id);
    }
    if (parsed.visibility === 'TENANT_PRIVATE' && !parsed.tenantId) {
      throw new KernelError(500, 'KNOWLEDGE_SCOPE_MISSING', `مصدر خاص بمستأجر بلا نطاق: ${parsed.id}`);
    }
    if (parsed.visibility === 'USER_DOCUMENT' && !parsed.ownerUserId) {
      throw new KernelError(500, 'KNOWLEDGE_SCOPE_MISSING', `مستند مستخدم بلا مالك: ${parsed.id}`);
    }
    byId.set(parsed.id, Object.freeze(parsed));
  }
  for (const source of byId.values()) {
    if (source.supersededBy && !byId.has(source.supersededBy)) {
      throw new KernelError(500, 'KNOWLEDGE_SUPERSEDED_INVALID', `مصدر بديل غير موجود: ${source.id}`);
    }
  }
  const digest = createHash('sha256')
    .update([...byId.values()].map(source => `${source.id}:${source.version}:${JSON.stringify(source.verification)}`).join('\n'))
    .digest('hex');
  return Object.freeze({ byId, digest });
}

let built;
try {
  built = buildRegistry();
} catch (error) {
  // Fail closed: an invalid knowledge registry stops loading rather than
  // serving unverified or malformed regulatory metadata.
  throw error;
}

export const knowledgeRegistry = Object.freeze({
  version: KNOWLEDGE_REGISTRY_VERSION,
  digest: built.digest,
  sources: Object.freeze([...built.byId.values()]),
  byId: built.byId,
});

export function getKnowledgeSource(id) {
  return knowledgeRegistry.byId.get(String(id ?? '')) ?? null;
}

export function verificationTier(source) {
  const status = source?.verification?.status;
  if (status === 'VERIFIED_REFERENCE' || status === 'INTERNAL_VERIFIED') return 'VERIFIED';
  if (status === 'OFFICIAL_PORTAL_REACHED' || status === 'LISTED_BY_OFFICIAL_PAGE' || status === 'EXISTING_PROJECT_REFERENCE') return 'PARTIAL';
  return 'PENDING';
}

export function sourceIsVerified(source) {
  return source?.verification?.verified === true && verificationTier(source) === 'VERIFIED';
}

// Separates the kinds of evidence a client is allowed to rely on. This is a
// property of the registry record, never of a model-generated citation.
export const KNOWLEDGE_TRUST_CLASSES = Object.freeze([
  'VERIFIED_AUTHORITATIVE', 'VERIFIED_GUIDANCE', 'VERIFIED_INTERNAL',
  'PARTIAL_REFERENCE', 'PENDING_METADATA', 'SUPERSEDED',
]);

export function knowledgeTrustClass(source) {
  if (!source) return 'PENDING_METADATA';
  if (source.superseded) return 'SUPERSEDED';
  const tier = verificationTier(source);
  if (tier === 'PENDING') return 'PENDING_METADATA';
  if (tier === 'PARTIAL') return 'PARTIAL_REFERENCE';
  if (source.visibility === 'INTERNAL_PRODUCT') return 'VERIFIED_INTERNAL';
  if (['BINDING_LEGISLATION', 'REGULATORY_REQUIREMENT', 'MANDATORY_ORGANIZATIONAL_POLICY'].includes(source.bindingStatus)) {
    return 'VERIFIED_AUTHORITATIVE';
  }
  return 'VERIFIED_GUIDANCE';
}

export function isAuthoritativeRegulatoryEvidence(source) {
  return knowledgeTrustClass(source) === 'VERIFIED_AUTHORITATIVE';
}

// Authorization-aware source access. A retrieval scope never grants access to
// another tenant's documents, another user's documents, or synthetic demo
// knowledge unless the scope explicitly runs synthetic processing.
export function isAuthorizedSource(source, scope = {}) {
  if (!source) return false;
  const product = scope.product;
  if (product && !source.products.includes(product)) return false;
  switch (source.visibility) {
    case 'PUBLIC_AUTHORITATIVE':
      return true;
    case 'INTERNAL_PRODUCT':
      return scope.includeInternal !== false;
    case 'TENANT_PRIVATE':
      return Boolean(scope.tenantId) && source.tenantId === scope.tenantId && scope.includeTenant === true;
    case 'USER_DOCUMENT':
      return Boolean(scope.userId) && source.ownerUserId === scope.userId && scope.includeUserDocuments === true;
    case 'SYNTHETIC_DEMONSTRATION':
      return scope.synthetic === true && scope.includeSynthetic === true;
    default:
      return false;
  }
}

export function listKnowledgeSources({ scope = {}, filters = {} } = {}) {
  const { jurisdiction, category, bindingStatus, minAuthority, requireVerified, includePending, includeSuperseded, product } = filters;
  const effectiveScope = product ? { ...scope, product } : scope;
  return knowledgeRegistry.sources.filter(source => {
    if (!isAuthorizedSource(source, effectiveScope)) return false;
    if (jurisdiction && source.jurisdiction !== jurisdiction) return false;
    if (category && source.category !== category) return false;
    if (bindingStatus && source.bindingStatus !== bindingStatus) return false;
    if (minAuthority && source.authorityRank > minAuthority) return false;
    if (requireVerified && !sourceIsVerified(source)) return false;
    if (!includePending && verificationTier(source) === 'PENDING') return false;
    if (!includeSuperseded && source.superseded) return false;
    return true;
  });
}

export function resolveKnowledgeCitation(id, scope = {}, { allowedSourceIds, requireVerified = true } = {}) {
  if (typeof id !== 'string' || !id.trim()) {
    throw new KernelError(422, 'KNOWLEDGE_REFERENCE_UNVERIFIED', 'مرجع معرفة غير صالح.');
  }
  const source = getKnowledgeSource(id.trim());
  if (!source || !isAuthorizedSource(source, scope)) {
    throw new KernelError(422, 'KNOWLEDGE_REFERENCE_UNVERIFIED', 'مرجع معرفة غير موجود أو غير مصرح به في نطاق الطلب.');
  }
  if (source.superseded) {
    throw new KernelError(422, 'KNOWLEDGE_REFERENCE_UNVERIFIED', 'مرجع المعرفة مستبدل بإصدار أحدث.');
  }
  if (allowedSourceIds && !allowedSourceIds.has(source.id)) {
    throw new KernelError(422, 'KNOWLEDGE_REFERENCE_UNVERIFIED', 'مرجع المعرفة لم يُسترجع لهذا الطلب المصرح.');
  }
  if (requireVerified && !sourceIsVerified(source)) {
    throw new KernelError(422, 'KNOWLEDGE_REFERENCE_UNVERIFIED', 'مرجع المعرفة لم تُتحقق صلاحيته ومصدره بعد.');
  }
  return Object.freeze({
    sourceId: source.id,
    titleAr: source.titleAr,
    officialTitle: source.officialTitle,
    issuingOrganization: source.issuingOrganization,
    officialUrl: source.officialUrl,
    jurisdiction: source.jurisdiction,
    category: source.category,
    bindingStatus: source.bindingStatus,
    version: source.version,
    verificationStatus: source.verification.status,
    verificationTier: verificationTier(source),
    verified: sourceIsVerified(source),
    verifiedAt: source.verification.lastVerifiedAt,
    trustClass: knowledgeTrustClass(source),
    authoritativeAsRegulatoryEvidence: isAuthoritativeRegulatoryEvidence(source),
    licensingStatus: source.licensing.status,
    limitations: [source.applicability.limitations, source.verification.note],
  });
}

// Display projection for the Secure Chat Contextual Source Inspector. Every
// field comes from the registered source and the same authorization check as
// citation resolution; null registry fields stay null and are never invented.
export function knowledgeSourceDisplay(id, scope = {}) {
  const citation = resolveKnowledgeCitation(id, scope);
  const source = getKnowledgeSource(citation.sourceId);
  return Object.freeze({
    source_id: citation.sourceId,
    title: citation.titleAr,
    official_title: citation.officialTitle,
    organization: citation.issuingOrganization,
    reference: citation.version,
    jurisdiction: citation.jurisdiction,
    category: citation.category,
    binding_status: citation.bindingStatus,
    publication_date: source?.publicationDate ?? null,
    effective_date: source?.effectiveDate ?? null,
    verification_status: citation.verificationStatus,
    verification_tier: citation.verificationTier,
    verified: citation.verified,
    verified_at: citation.verifiedAt,
    trust_class: citation.trustClass,
    licensing_status: citation.licensingStatus,
    limitations: citation.limitations,
    official_url: citation.officialUrl,
    chunks: (source?.chunks ?? []).map(chunk => ({
      id: chunk.id, clause_ref: chunk.clauseRef ?? null, text: chunk.textAr,
    })),
  });
}

export function knowledgeManifest() {
  const sources = knowledgeRegistry.sources;
  const countBy = key => Object.freeze(Object.fromEntries(
    [...new Set(sources.map(source => source[key]))].sort().map(value => [value, sources.filter(source => source[key] === value).length]),
  ));
  return Object.freeze({
    contract: KNOWLEDGE_REGISTRY_VERSION,
    digest: knowledgeRegistry.digest,
    sourceCount: sources.length,
    chunkCount: sources.reduce((sum, source) => sum + source.chunks.length, 0),
    byCategory: countBy('category'),
    byBindingStatus: countBy('bindingStatus'),
    byJurisdiction: countBy('jurisdiction'),
    byVisibility: countBy('visibility'),
    byVerification: countBy('verification'),
    byTrustClass: Object.freeze(Object.fromEntries(
      [...new Set(sources.map(knowledgeTrustClass))].sort().map(value => [value, sources.filter(source => knowledgeTrustClass(source) === value).length]),
    )),
    verifiedSources: sources.filter(sourceIsVerified).length,
    verifiedAuthoritativeSources: sources.filter(isAuthoritativeRegulatoryEvidence).length,
    partialSources: sources.filter(source => verificationTier(source) === 'PARTIAL').length,
    pendingSources: sources.filter(source => verificationTier(source) === 'PENDING').length,
    restrictedLicensing: sources.filter(source => source.licensing.status === 'COPYRIGHT_RESTRICTED').length,
    fullTextIncluded: false,
  });
}
