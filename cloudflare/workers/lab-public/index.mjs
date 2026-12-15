// Temporary anonymous SSR access while the apex serves dist/client.
// Remove these narrow routes when the production Node origin owns the portal.
import { labEntryPaths } from '../../../src/shared/lab-routes.mjs';
import { publicRedirectForRequest } from '../../../src/server/seo/redirects.mjs';
import { hardenEdgeResponse } from '../ga4-injector/index.mjs';

const source = 'https://brightai-r51-audit.onrender.com';
const unavailable = () => new Response('المختبر غير متاح مؤقتًا.', {
  status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store',
    'Retry-After': '120', 'X-Robots-Tag': 'noindex, nofollow' },
});

export async function publicEntry(request, read = fetch) {
  const { hostname, pathname, search } = new URL(request.url);
  if (!['brightai.live','www.brightai.live'].includes(hostname)
    || !/^\/(?:app\/lab|demo|lab)(?:\/|\.html$|$)/i.test(pathname)) return read(request);
  if (!['GET', 'HEAD'].includes(request.method)) return unavailable();
  const redirect = publicRedirectForRequest(request.method, pathname, search);
  if (redirect) return hardenEdgeResponse(new Response(null, {
    status: redirect.status, headers: { Location: redirect.location },
  }), pathname);
  if (!labEntryPaths.includes(pathname)) return new Response(null, {status: 404, headers: {'Cache-Control':'no-store'}});
  try {
    // Never forward request headers, cookies, query parameters or a request body.
    const response = await read(new Request(source + pathname, {
      redirect: 'manual', headers: { Accept: 'text/html' }, cache: 'no-store',
    }));
    const h = response.headers;
    if (response.status !== 200 || h.has('set-cookie') || h.get('x-brightai-lab-session') !== 'public'
      || h.get('x-robots-tag') !== 'index, follow' || !h.get('content-type')?.startsWith('text/html')) return unavailable();
    const html = await response.text();
    if (!html.includes('data-lab-public') || html.includes('data-lab-app')
      || !html.includes('rel="canonical" href="https://brightai.live' + pathname + '"')) return unavailable();
    // No production authentication goes to the isolated audit database.
    const notice = 'تسجيل الدخول للتجربة غير متاح مؤقتًا. يمكنك استعراض الدليل أو طلب الوصول.';
    const body = html.replace(/<p class="lab-public-state" role="note">[^<]*<\/p>/,
      '<p class="lab-public-state" role="note">' + notice + '</p>')
      .replace(/<a [^>]*href="\/auth\/sign-up\/[^"]*"[^>]*>[^<]*<\/a>/g,
        tag => tag.includes('lab-public-primary') ? '<a class="button lab-public-primary" href="/contact/">طلب الوصول إلى المختبر</a>' : '');
    if (!body.includes(notice) || body.includes('href="/auth/')) return unavailable();
    return hardenEdgeResponse(new Response(request.method === 'HEAD' ? null : body, {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-BrightAI-Lab-Session': 'public',
        'X-Robots-Tag': 'index, follow' },
    }), pathname);
  } catch { return unavailable(); }
}
export default { fetch: request => publicEntry(request) };
