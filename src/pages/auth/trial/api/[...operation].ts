import type { APIRoute } from 'astro';

export const prerender = false;

export const POST: APIRoute = () => Response.json(
  { code: 'AUTH_ROUTE_UNAVAILABLE', message: 'سجّل الدخول باستخدام Google لبدء التجربة.' },
  { status: 404, headers: { 'Cache-Control': 'private, no-store, max-age=0' } },
);
