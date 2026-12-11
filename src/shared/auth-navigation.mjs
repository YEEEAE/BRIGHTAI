import { trialPath } from './access-journey.mjs';
import { labOverviewPath, labRouteForSlug, safeLabReturnTo } from './lab-routes.mjs';
import { productForReturnTo, productForSlug } from './product-navigation.mjs';

const invitationPath = '/auth/accept-invitation/';
const invitationQuery = `${invitationPath}?invitationId=`;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export const invitationId = value => typeof value === 'string' && uuid.test(value) ? value : '';
export const invitationReturn = id => invitationId(id) ? `${invitationPath}?invitationId=${id}` : invitationPath;

const labProductPath = product => product ? labRouteForSlug(product.slug) : labOverviewPath;

export function authDestination(params) {
  const returnTo = params.get('returnTo');
  const id = returnTo?.startsWith(invitationQuery) ? invitationId(returnTo.slice(invitationQuery.length)) : '';
  if (returnTo === invitationPath || id) return { path: invitationReturn(id), auto: true, product: null };
  if (params.get('trial') === 'onboarding') {
    const product = productForSlug(params.get('product'));
    const suffix = product ? '?' + new URLSearchParams({ product: product.slug }) : '';
    return { path: '/auth/trial/' + suffix, auto: true, product };
  }
  // Legacy trial entry points resolve to the one authenticated application. A
  // trial is a lifecycle state inside the lab, never a second product surface.
  if (returnTo === '/app/trial/workspace/' || params.get('trial') === 'workspace') {
    const product = productForSlug(params.get('product'));
    return { path: labProductPath(product), auto: true, product };
  }
  if (params.get('trial') === '48h' || returnTo === '/app/trial/') {
    const product = productForSlug(params.get('product'));
    return { path: trialPath(product?.slug), auto: true, product };
  }
  if (typeof returnTo === 'string' && (returnTo === '/app/lab' || returnTo.startsWith('/app/lab/'))) {
    const safe = safeLabReturnTo(returnTo);
    if (safe === returnTo) return { path: safe, auto: true, product: null };
  }
  if (returnTo === '/app/profile/' || returnTo === '/app/settings/') return { path: returnTo, auto: true, product: null };
  const product = productForReturnTo(returnTo);
  return product
    ? { path: labProductPath(product), auto: true, product }
    : { path: labOverviewPath, auto: false, product: null };
}

export function authPageQuery(params) {
  const destination = authDestination(params);
  const query = new URLSearchParams({ mode: 'sign-in' });
  if (params.get('trial') === 'onboarding') {
    query.set('trial', 'onboarding');
    if (destination.product) query.set('product', destination.product.slug);
  } else if (destination.auto) {
    query.set('returnTo', destination.path);
  }
  if (params.get('access') === 'production') query.set('access', 'production');
  return query;
}
