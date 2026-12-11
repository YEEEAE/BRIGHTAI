import { trialPath } from './access-journey.mjs';
import { productEntryPath, productForReturnTo, productForSlug, productNavigation } from './product-navigation.mjs';
import { isLabPublicPath } from './lab-routes.mjs';

// Only the interactive complaint journey stays behind the lab-session gate.
// The retired /demo/* simulation is served by the permanent redirect table, so
// it must not be intercepted here before the redirect can run.
const labPaths = new Set(productNavigation.map(({ slug }) => `/products/${slug}/complaint/`));
export const labReturnPath = value => labPaths.has(value) ? value : null;

const invitationPath = '/auth/accept-invitation/';
const invitationQuery = `${invitationPath}?invitationId=`;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export const invitationId = value => typeof value === 'string' && uuid.test(value) ? value : '';
export const invitationReturn = id => invitationId(id) ? `${invitationPath}?invitationId=${id}` : invitationPath;

export function authDestination(params) {
  const returnTo = params.get('returnTo');
  const id = returnTo?.startsWith(invitationQuery) ? invitationId(returnTo.slice(invitationQuery.length)) : '';
  if (returnTo === invitationPath || id) return { path: invitationReturn(id), auto: true, product: null };
  if (params.get('trial') === 'onboarding') {
    const product = productForSlug(params.get('product'));
    const suffix = product ? '?' + new URLSearchParams({ product: product.slug }) : '';
    return { path: '/auth/trial/' + suffix, auto: true, product };
  }
  if (returnTo === '/app/trial/workspace/' || params.get('trial') === 'workspace') {
    const product = productForSlug(params.get('product'));
    const suffix = product ? '?' + new URLSearchParams({ product: product.slug }) : '';
    return { path: '/app/trial/workspace/' + suffix, auto: true, product };
  }
  if (params.get('trial') === '48h' || returnTo === '/app/trial/') {
    const product = productForSlug(params.get('product'));
    return { path: trialPath(product?.slug), auto: true, product };
  }
  if (labReturnPath(returnTo)) return { path: returnTo, auto: true, product: null };
  if (isLabPublicPath(returnTo)) return { path: returnTo, auto: true, product: null };
  if (returnTo === '/app/lab/kernel/' || returnTo === '/app/lab/kernel/' || returnTo === '/app/profile/' || returnTo === '/app/settings/') return { path: returnTo, auto: true, product: null };
  const product = productForReturnTo(returnTo);
  return product
    ? { path: productEntryPath(product.slug), auto: true, product }
    : { path: '/app/lab/kernel/', auto: false, product: null };
}

export function authPageQuery(params) {
  const destination = authDestination(params);
  const query = new URLSearchParams({ mode: 'sign-in' });
  if (params.get('trial') === 'onboarding') {
    query.set('trial', 'onboarding');
    if (destination.product) query.set('product', destination.product.slug);
  } else if (destination.path.startsWith('/app/trial/')) {
    query.set('trial', destination.path.startsWith('/app/trial/workspace/') ? 'workspace' : '48h');
    if (destination.product) query.set('product', destination.product.slug);
  } else if (destination.auto) {
    query.set('returnTo', destination.product?.workspacePath ?? destination.path);
  }
  if (params.get('access') === 'production') query.set('access', 'production');
  return query;
}
