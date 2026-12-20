// R12.8.2-G-D11 — contextual navigation contract.
//
// Cross-product links are built only from allowlisted product routes and
// validated resource identifiers. No caller may pass a free-form path, a model
// output URL or a query key outside the allowlist. The destination product
// still authorizes the resource with its own server response; a link never
// grants access and never carries prompt text, evidence content, credentials
// or session data.

export type ProductSlug =
  | 'kernel' | 'firewall' | 'risk-engine' | 'human-gate' | 'ledger' | 'secure-chat';

const PRODUCT_ROUTES: Record<ProductSlug, string> = {
  kernel: '/app/lab/kernel/',
  firewall: '/app/lab/firewall/',
  'risk-engine': '/app/lab/risk-engine/',
  'human-gate': '/app/lab/human-gate/',
  ledger: '/app/lab/ledger/',
  'secure-chat': '/app/lab/secure-chat/',
};

const PARAM_ALLOWLIST = new Set(['workflow', 'event', 'check', 'assessment', 'approval']);

// UUIDs, ledger event ids, hashes and operation ids share this safe shape.
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

export function safeResourceId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return SAFE_ID.test(trimmed) ? trimmed : null;
}

export function contextualLink(product: ProductSlug, key: string, value: unknown): string | null {
  if (!PARAM_ALLOWLIST.has(key)) return null;
  const id = safeResourceId(value);
  if (!id) return null;
  return `${PRODUCT_ROUTES[product]}?${key}=${encodeURIComponent(id)}`;
}

export const kernelWorkflowLink = (id: unknown) => contextualLink('kernel', 'workflow', id);
export const ledgerEventLink = (id: unknown) => contextualLink('ledger', 'event', id);
export const firewallCheckLink = (id: unknown) => contextualLink('firewall', 'check', id);
export const assessmentLink = (id: unknown) => contextualLink('risk-engine', 'assessment', id);
export const humanGateApprovalLink = (id: unknown) => contextualLink('human-gate', 'approval', id);
export const productWorkspaceLink = (product: ProductSlug) => PRODUCT_ROUTES[product];

export type ContextParam = 'workflow' | 'event' | 'check' | 'assessment' | 'approval';

/** Reads one allowlisted contextual identifier from the current URL. */
export function readContextParam(name: ContextParam): string | null {
  if (typeof location === 'undefined') return null;
  return safeResourceId(new URLSearchParams(location.search).get(name));
}

/** True for an identifier the ledger/search contract records on a payload. */
export function payloadResourceId(payload: Record<string, unknown> | undefined, keys: string[]): string | null {
  if (!payload) return null;
  for (const key of keys) {
    const id = safeResourceId(payload[key]);
    if (id) return id;
  }
  return null;
}

export type RelatedLinkKind = 'assessment' | 'approval' | 'workflow' | 'check';

export type RelatedLink = { href: string; label: string; kind: RelatedLinkKind };

/**
 * Derives cross-product links only from identifiers the server recorded on a
 * ledger event payload. A missing identifier yields no link; nothing is
 * inferred from event text or from a matching number.
 */
export function payloadResourceLinks(payload: Record<string, unknown> | undefined, eventType = ''): RelatedLink[] {
  const links: RelatedLink[] = [];
  const seen = new Set<string>();
  const add = (href: string | null, label: string, kind: RelatedLinkKind) => {
    if (!href || seen.has(href)) return;
    seen.add(href);
    links.push({ href, label, kind });
  };
  if (!payload) return links;
  const read = (key: string) => safeResourceId(payload[key]);
  add(assessmentLink(read('assessment_id')), 'عرض التقييم المرتبط', 'assessment');
  add(humanGateApprovalLink(read('approval_id')), 'فتح طلب المراجعة المرتبط', 'approval');
  add(kernelWorkflowLink(read('workflow_id')), 'عرض مسار العمل المرتبط', 'workflow');
  // `operation_id` is a firewall check id only on firewall events; other
  // products reuse the field as an operation reference.
  const check = read('check_id') ?? (eventType.startsWith('firewall.') ? read('operation_id') : null);
  add(firewallCheckLink(check), 'فتح فحص جدار الحماية المرتبط', 'check');
  return links;
}
