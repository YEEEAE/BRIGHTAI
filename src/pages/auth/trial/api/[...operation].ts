import type { APIRoute } from 'astro';
import { hasTrustedApiOrigin } from '../../../../server/api/origin.mjs';
import { KernelError } from '../../../../server/kernel/core.mjs';
import { requestCode, verifyCode } from '../../../../server/trial/auth.mjs';

export const prerender = false;

function failure(error: unknown) {
  const known = error instanceof KernelError;
  const status = known ? error.status : 503;
  const code = known ? error.code : 'TRIAL_AUTH_UNAVAILABLE';
  const message = known ? error.message : 'تعذر إكمال طلب الدخول. حاول مرة ثانية.';
  return new Response(JSON.stringify({ code, message }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store, max-age=0' },
  });
}

async function body(request: Request) {
  const raw = await request.text();
  if (raw.length > 4096) throw new KernelError(413, 'BODY_TOO_LARGE', 'الطلب أكبر من الحد المسموح.');
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    return parsed;
  } catch {
    throw new KernelError(400, 'INVALID_BODY', 'بيانات الطلب غير صالحة.');
  }
}

export const POST: APIRoute = async ({ request, params }) => {
  try {
    if (!hasTrustedApiOrigin(request)) throw new KernelError(403, 'ORIGIN_REJECTED', 'مصدر الطلب غير مسموح.');
    const operation = params.operation;
    const payload = await body(request);
    if (operation === 'request') return await requestCode(request, payload);
    if (operation === 'verify') return await verifyCode(request, payload);
    throw new KernelError(404, 'NOT_FOUND', 'المسار غير موجود.');
  } catch (error) {
    return failure(error);
  }
};
