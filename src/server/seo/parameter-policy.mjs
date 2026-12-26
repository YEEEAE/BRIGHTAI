// URL parameter policy registry (SEO-04).
//
// One place that declares what every public query parameter is for, where it
// is allowed, how canonical/redirect/analytics treat it, and which security
// rule applies. `redirects.mjs` reads the campaign/selector rules from here so
// the redirect table and the policy cannot drift apart.
// No parameter is removed by default: functional parameters (from, scenario,
// workspace selectors, docs search) must keep working; tracking parameters
// stay for attribution; canonical URLs remain clean for every variant.
import { productForReturnTo } from '../../shared/product-navigation.mjs';

export const PARAMETER_CLASSES = Object.freeze([
  'FUNCTIONAL', 'CONTEXTUAL', 'TRACKING', 'AUTHENTICATION',
  'SECURITY-SENSITIVE', 'PRESENTATIONAL', 'LEGACY', 'UNKNOWN',
]);

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// Keep these destinations aligned with the lab contextual navigation helpers.
const workspaceResourceRoutes = new Map([
  ['workflow', ['/app/lab/kernel/']],
  ['check', ['/app/lab/firewall/']],
  ['assessment', ['/app/lab/risk-engine/', '/app/lab/ledger/', '/app/lab/secure-chat/']],
  ['request', ['/app/lab/human-gate/']],
  ['approval', ['/app/lab/human-gate/']],
  ['review-assessment', ['/app/lab/human-gate/']],
]);

export const parameterPolicy = Object.freeze([
  {
    name: 'from', class: 'CONTEXTUAL',
    purpose: 'Knowledge-center return context: the /docs/ URL the reader came from.',
    allowedRoutes: ['/knowledge/*', '/products/*', '/solutions/*', '/resources/*', '/contact/', '/demo/*'],
    allowedValues: 'Same-origin URL whose pathname is /docs/ (validated client-side in knowledge-context.ts / knowledge-reader.ts).',
    generator: 'src/scripts/knowledge-context.ts, src/scripts/knowledge-reader.ts',
    consumer: 'src/scripts/knowledge-reader.ts (back-to-center link), src/scripts/knowledge-context.ts',
    canonicalPolicy: 'stripped — canonical is always the clean public path',
    redirectPolicy: 'preserved on same-page alias/case redirects; never forwarded to external links',
    analyticsPolicy: 'stripped from analytics paths (safeAnalyticsPath)',
    securityPolicy: 'same-origin + pathname /docs/ only; invalid values leave static navigation',
    testCoverage: 'seo:verify knowledge-return + parameter-canonical; tests/seo-redirects.test.mjs',
  },
  {
    name: 'scenario', class: 'FUNCTIONAL',
    purpose: 'Selects a synthetic preview scenario inside a product page.',
    allowedRoutes: ['/products/*'],
    allowedValues: 'Scenario ids from the product synthetic-scenario catalog; unknown ids fall back to the default preview.',
    generator: 'Product page interactive preview data (src/pages/products/*.astro)',
    consumer: 'Client-side preview selector only; no server write and no authorization change',
    canonicalPolicy: 'stripped — canonical is always the clean public path',
    redirectPolicy: 'preserved on same-page redirects',
    analyticsPolicy: 'stripped from analytics paths',
    securityPolicy: 'purely presentational; never grants access and never triggers processing',
    testCoverage: 'seo:verify parameter-canonical (valid + unknown scenario); parameter policy tests',
  },
  {
    name: 'utm_source', class: 'TRACKING', purpose: 'Campaign attribution.', allowedRoutes: ['public pages'],
    allowedValues: 'Free text, length <= 256.', generator: 'External campaigns', consumer: 'GA4 / analytics',
    canonicalPolicy: 'stripped', redirectPolicy: 'preserved on public redirects (<= 256 chars)',
    analyticsPolicy: 'kept for attribution; never in sitemap or canonical', securityPolicy: 'no authority; length-bounded',
    testCoverage: 'seo:verify parameter-canonical; seo-redirects tests',
  },
  {
    name: 'utm_medium', class: 'TRACKING', purpose: 'Campaign attribution.', allowedRoutes: ['public pages'],
    allowedValues: 'Free text, length <= 256.', generator: 'External campaigns', consumer: 'GA4 / analytics',
    canonicalPolicy: 'stripped', redirectPolicy: 'preserved on public redirects (<= 256 chars)',
    analyticsPolicy: 'kept for attribution; never in sitemap or canonical', securityPolicy: 'no authority; length-bounded',
    testCoverage: 'seo:verify parameter-canonical',
  },
  {
    name: 'utm_campaign', class: 'TRACKING', purpose: 'Campaign attribution.', allowedRoutes: ['public pages'],
    allowedValues: 'Free text, length <= 256.', generator: 'External campaigns', consumer: 'GA4 / analytics',
    canonicalPolicy: 'stripped', redirectPolicy: 'preserved on public redirects (<= 256 chars)',
    analyticsPolicy: 'kept for attribution; never in sitemap or canonical', securityPolicy: 'no authority; length-bounded',
    testCoverage: 'seo:verify parameter-canonical',
  },
  {
    name: 'utm_content', class: 'TRACKING', purpose: 'Campaign attribution.', allowedRoutes: ['public pages'],
    allowedValues: 'Free text, length <= 256.', generator: 'External campaigns', consumer: 'GA4 / analytics',
    canonicalPolicy: 'stripped', redirectPolicy: 'preserved on public redirects (<= 256 chars)',
    analyticsPolicy: 'kept for attribution; never in sitemap or canonical', securityPolicy: 'no authority; length-bounded',
    testCoverage: 'seo:verify parameter-canonical',
  },
  {
    name: 'utm_term', class: 'TRACKING', purpose: 'Campaign attribution.', allowedRoutes: ['public pages'],
    allowedValues: 'Free text, length <= 256.', generator: 'External campaigns', consumer: 'GA4 / analytics',
    canonicalPolicy: 'stripped', redirectPolicy: 'preserved on public redirects (<= 256 chars)',
    analyticsPolicy: 'kept for attribution; never in sitemap or canonical', securityPolicy: 'no authority; length-bounded',
    testCoverage: 'seo:verify parameter-canonical',
  },
  {
    name: 'gclid', class: 'TRACKING', purpose: 'Google Ads click id.', allowedRoutes: ['public pages'],
    allowedValues: 'Token, length <= 256.', generator: 'Google Ads', consumer: 'GA4 / analytics',
    canonicalPolicy: 'stripped', redirectPolicy: 'preserved on public redirects (<= 256 chars)',
    analyticsPolicy: 'kept for attribution; never in sitemap or canonical', securityPolicy: 'no authority; length-bounded',
    testCoverage: 'seo:verify parameter-canonical',
  },
  {
    name: 'fbclid', class: 'TRACKING', purpose: 'Meta click id.', allowedRoutes: ['public pages'],
    allowedValues: 'Token, length <= 256.', generator: 'Meta ads', consumer: 'GA4 / analytics',
    canonicalPolicy: 'stripped', redirectPolicy: 'preserved on public redirects (<= 256 chars)',
    analyticsPolicy: 'kept for attribution; never in sitemap or canonical', securityPolicy: 'no authority; length-bounded',
    testCoverage: 'seo:verify parameter-canonical',
  },
  {
    name: 'msclkid', class: 'TRACKING', purpose: 'Microsoft Ads click id.', allowedRoutes: ['public pages'],
    allowedValues: 'Token, length <= 256.', generator: 'Microsoft Ads', consumer: 'GA4 / analytics',
    canonicalPolicy: 'stripped', redirectPolicy: 'preserved on public redirects (<= 256 chars)',
    analyticsPolicy: 'kept for attribution; never in sitemap or canonical', securityPolicy: 'no authority; length-bounded',
    testCoverage: 'seo:verify parameter-canonical',
  },
  {
    name: 'returnTo', class: 'AUTHENTICATION',
    purpose: 'Post-sign-in destination inside the workspace.',
    allowedRoutes: ['/auth/*', '/app/lab/kernel/ selector'],
    allowedValues: 'Only the registered product workspace path (productForReturnTo) or a same-origin /app/ path allowlisted by the auth route.',
    generator: 'src/shared/access-journey.mjs, Header.astro, workspace-account.ts',
    consumer: 'Auth flow and kernel workspace entry',
    canonicalPolicy: 'private route — never indexable, never canonicalised',
    redirectPolicy: 'preserved only on /app/lab/kernel/ alias redirects and only when productForReturnTo matches',
    analyticsPolicy: 'never recorded (safeAnalyticsPath collapses /app/ to /app/)',
    securityPolicy: 'allowlist, same-origin; external or unknown values rejected by the auth flow',
    testCoverage: 'seo-redirects tests (workspace selectors); auth tests; seo:verify private-boundary',
  },
  {
    name: 'workspace', class: 'SECURITY-SENSITIVE',
    purpose: 'Selects the tenant workspace in the lab.',
    allowedRoutes: ['/app/lab/*'],
    allowedValues: 'UUID only; authorization is always re-checked server-side.',
    generator: 'src/scripts/workspace-account.ts, governance-lab controllers',
    consumer: 'Lab API calls',
    canonicalPolicy: 'private route — never indexable', redirectPolicy: 'preserved on lab alias redirects only (UUID)',
    analyticsPolicy: 'never recorded', securityPolicy: 'selector only, never grants access; UUID-bounded',
    testCoverage: 'seo-redirects tests; trial-workspace e2e',
  },
  ...Array.from(workspaceResourceRoutes, ([name, allowedRoutes]) => ({
    name, class: 'SECURITY-SENSITIVE',
    purpose: 'Selects a recorded resource or review context inside the lab.',
    allowedRoutes, allowedValues: 'UUID only.',
    generator: 'governance-lab/shared/contextual-navigation.ts',
    consumer: 'Lab product controllers',
    canonicalPolicy: 'private route — never indexable',
    redirectPolicy: 'preserved only for the matching destination product',
    analyticsPolicy: 'never recorded',
    securityPolicy: 'selector only; destination authorization still applies',
    testCoverage: 'seo-redirects tests; trial-workspace e2e',
  })),
  {
    name: 'event', class: 'SECURITY-SENSITIVE',
    purpose: 'Selects a ledger event inside the lab.',
    allowedRoutes: ['/app/lab/ledger/'],
    allowedValues: '^[a-zA-Z0-9:_-]{1,128}$', generator: 'Ledger workspace', consumer: 'Ledger workspace',
    canonicalPolicy: 'private route — never indexable', redirectPolicy: 'preserved on /app/lab/ledger/ alias redirects only',
    analyticsPolicy: 'never recorded', securityPolicy: 'selector only; no authority',
    testCoverage: 'seo-redirects tests; ledger tests',
  },
  {
    name: 'track', class: 'FUNCTIONAL', purpose: 'Access request track (trial/beta/production).',
    allowedRoutes: ['/request-access/'], allowedValues: 'trial | beta | production (accessTrack fallback trial).',
    generator: 'src/shared/access-journey.mjs accessPath', consumer: '/request-access/ page',
    canonicalPolicy: 'stripped (page is noindex, follow)', redirectPolicy: 'not redirected',
    analyticsPolicy: 'private page not indexed', securityPolicy: 'enum-bounded; no authority',
    testCoverage: 'access-journey tests',
  },
  {
    name: 'product', class: 'FUNCTIONAL', purpose: 'Product slug on access request.',
    allowedRoutes: ['/request-access/'], allowedValues: 'Registered product slugs.',
    generator: 'src/shared/access-journey.mjs', consumer: '/request-access/ page',
    canonicalPolicy: 'stripped (noindex page)', redirectPolicy: 'not redirected',
    analyticsPolicy: 'private page not indexed', securityPolicy: 'enum-bounded',
    testCoverage: 'access-journey tests',
  },
  {
    name: 'q', class: 'FUNCTIONAL', purpose: 'Knowledge-center search query.',
    allowedRoutes: ['/docs/'], allowedValues: 'Text.', generator: 'Knowledge center search form',
    consumer: 'src/scripts/knowledge-center.ts', canonicalPolicy: 'stripped — canonical is /docs/',
    redirectPolicy: 'preserved on alias redirects', analyticsPolicy: 'stripped from analytics paths',
    securityPolicy: 'rendered as text; no authority', testCoverage: 'seo:verify knowledge-return; parameter-canonical',
  },
  {
    name: 'token', class: 'SECURITY-SENSITIVE', purpose: 'Authentication/CSRF token carried on private routes.',
    allowedRoutes: ['/auth/*', '/app/*'], allowedValues: 'Opaque, server-validated.',
    generator: 'Auth flow', consumer: 'Auth flow',
    canonicalPolicy: 'private — never indexable', redirectPolicy: 'DROPPED on public alias redirects (never forwarded)',
    analyticsPolicy: 'never recorded', securityPolicy: 'never stored, logged or forwarded to public destinations',
    testCoverage: 'seo-redirects tests (lab alias redirect drops token)',
  },
  {
    name: '*', class: 'UNKNOWN', purpose: 'Any parameter not listed above.',
    allowedRoutes: ['public pages'], allowedValues: 'Not defined.',
    generator: 'unknown', consumer: 'unknown',
    canonicalPolicy: 'stripped — canonical is always the clean path',
    redirectPolicy: 'preserved verbatim on same-path redirects; dropped on lab selector redirects',
    analyticsPolicy: 'stripped', securityPolicy: 'never interpreted as authority; no route reads it without explicit validation',
    testCoverage: 'seo:verify parameter-canonical (unknown parameter canonical)',
  },
]);

const byName = new Map(parameterPolicy.filter(entry => entry.name !== '*').map(entry => [entry.name, entry]));

export const parameterPolicyFor = name => byName.get(name) ?? parameterPolicy.at(-1);

/** Campaign parameters preserved by the redirect layer (bounded length). */
export const isCampaignParameter = (key, value) => Boolean(value) && value.length <= 256
  && /^(utm_(source|medium|campaign|content|term|id)|gclid|fbclid|msclkid)$/.test(key);

/** Workspace selectors preserved on lab alias redirects; they never grant access. */
export function isWorkspaceSelector(destination, key, value) {
  if (!destination?.startsWith('/app/lab/')) return false;
  if (key === 'workspace' && uuid.test(value)) return true;
  if (destination === '/app/lab/kernel/' && key === 'returnTo' && productForReturnTo(value)) return true;
  if (workspaceResourceRoutes.get(key)?.includes(destination) && uuid.test(value)) return true;
  if (destination === '/app/lab/ledger/' && key === 'event' && /^[a-zA-Z0-9:_-]{1,128}$/.test(value)) return true;
  return false;
}
