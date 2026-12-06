import type { APIRoute } from 'astro';
import { readJsonObject } from '../../../../server/api/json.mjs';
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

export const POST: APIRoute = async ({ request, params }) => {
  try {
    if (!hasTrustedApiOrigin(request)) throw new KernelError(403, 'ORIGIN_REJECTED', 'مصدر الطلب غير مسموح.');
    const operation = params.operation;
    const payload = await readJsonObject(request, 4096);
    const keys = operation === 'request' ? ['email', 'trap'] : ['otp'];
    if (Object.keys(payload).some(key => !keys.includes(key))) {
      throw new KernelError(400, 'INVALID_BODY', 'يتضمن الطلب حقولًا غير مسموحة.');
    }
    if (operation === 'request') return await requestCode(request, payload);
    if (operation === 'verify') return await verifyCode(request, payload);
    throw new KernelError(404, 'NOT_FOUND', 'المسار غير موجود.');
  } catch (error) {
    return failure(error);
  }
};
