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

const PRODUCT_PARAMS = {
  kernel: ['workflow'],
  firewall: ['check'],
  'risk-engine': ['assessment'],
  'human-gate': ['approval', 'review-assessment'],
  ledger: ['event', 'assessment'],
  'secure-chat': ['assessment'],
} as const satisfies Record<ProductSlug, readonly string[]>;

type ProductParam<P extends ProductSlug> = (typeof PRODUCT_PARAMS)[P][number];
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const HASH = /^[a-f0-9]{64}$/i;

function validProduct(product: ProductSlug): boolean {
  return Object.prototype.hasOwnProperty.call(PRODUCT_PARAMS, product);
}

function contextId(key: string, value: unknown): string | null {
  const id = safeResourceId(value);
  if (!id || !(UUID.test(id) || (key === 'event' && HASH.test(id)))) return null;
  return id.toLowerCase();
}

// UUIDs, ledger event ids, hashes and operation ids share this safe shape.
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

export function safeResourceId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return SAFE_ID.test(trimmed) ? trimmed : null;
}

export function contextualLink<P extends ProductSlug>(product: P, key: ProductParam<P>, value: unknown): string | null {
  if (!validProduct(product) || !(PRODUCT_PARAMS[product] as readonly string[]).includes(key)) return null;
  const id = contextId(key, value);
  if (!id) return null;
  const params = new URLSearchParams({ [key]: id });
  const workspace = typeof document === 'undefined' ? null : document.documentElement.dataset.labAuthorizedWorkspace;
  if (workspace && UUID.test(workspace)) params.set('workspace', workspace);
  return `${PRODUCT_ROUTES[product]}?${params}`;
}

export const kernelWorkflowLink = (id: unknown) => contextualLink('kernel', 'workflow', id);
export const ledgerEventLink = (id: unknown) => contextualLink('ledger', 'event', id);
export const firewallCheckLink = (id: unknown) => contextualLink('firewall', 'check', id);
export const assessmentLink = (id: unknown) => contextualLink('risk-engine', 'assessment', id);
export const humanGateApprovalLink = (id: unknown) => contextualLink('human-gate', 'approval', id);
export const productWorkspaceLink = (product: ProductSlug) => PRODUCT_ROUTES[product];

export function readContextParam<P extends ProductSlug>(product: P, key: ProductParam<P>): string | null {
  if (typeof location === 'undefined' || !validProduct(product)
    || !(PRODUCT_PARAMS[product] as readonly string[]).includes(key)) return null;
  const values = new URLSearchParams(location.search).getAll(key);
  return values.length === 1 ? contextId(key, values[0]) : null;
}

export function hasContextParam(key: string): boolean {
  return typeof location !== 'undefined' && new URLSearchParams(location.search).has(key);
}

const APPROVAL_EVENTS = new Set([
  'approval.requested', 'approval.decided', 'approval.advisory.completed',
  'human_gate.information_requested', 'human_gate.information_responded',
]);
const ASSESSMENT_EVENTS = new Set(['assessment.created', 'assessment.advisory.completed', 'approval.requested', 'secure_chat.preflight']);
const WORKFLOW_EVENTS = new Set([
  'firewall.checked', 'firewall.advisory.completed', 'assessment.created', 'assessment.advisory.completed',
  'approval.requested', 'approval.advisory.completed', 'kernel.workflow_summary.completed',
  'kernel.workflow.started', 'kernel.workflow.step', 'kernel.workflow.completed', 'kernel.workflow.failed',
  'secure_chat.preflight',
]);

export function recordedAssessmentId(eventType: string, payload?: Record<string, unknown>): string | null {
  return ASSESSMENT_EVENTS.has(eventType) ? contextId('assessment', payload?.assessment_id) : null;
}

export function recordedApprovalId(eventType: string, payload?: Record<string, unknown>): string | null {
  return APPROVAL_EVENTS.has(eventType) ? contextId('approval', payload?.approval_id) : null;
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
  add(assessmentLink(recordedAssessmentId(eventType, payload)), 'عرض التقييم المرتبط', 'assessment');
  add(humanGateApprovalLink(recordedApprovalId(eventType, payload)), 'فتح طلب المراجعة المرتبط', 'approval');
  if (WORKFLOW_EVENTS.has(eventType)) {
    add(kernelWorkflowLink(payload.workflow_id), 'عرض مسار العمل المرتبط', 'workflow');
  }
  if (eventType === 'firewall.checked') {
    add(firewallCheckLink(payload.check_id ?? payload.operation_id), 'فتح فحص جدار الحماية المرتبط', 'check');
  } else if (eventType === 'assessment.created') {
    add(firewallCheckLink(payload.firewall_check_id), 'فتح فحص جدار الحماية المرتبط', 'check');
  }
  return links;
}
