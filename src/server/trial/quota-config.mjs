// Shared trial inference quota policy (R12.8.2-C).
// A trial workspace receives a conservative per-product, per-workspace quota.
// Production must configure an explicit owner-approved value; absence is never
// unlimited. Used by the trial service and Kernel dashboard disclosure.
export const DEFAULT_TRIAL_INFERENCE_LIMIT = 20;
export const MAX_TRIAL_INFERENCE_LIMIT = 100;

export function trialInferenceLimit(env = process.env) {
  const raw = env.AIGAS_TRIAL_INFERENCE_LIMIT;
  if (raw == null || String(raw).trim() === '') {
    if (env.NODE_ENV === 'production') {
      const error = new Error('حصة الاستدلال للتجربة غير مفعّلة في هذه البيئة.');
      error.code = 'INFERENCE_QUOTA_NOT_APPROVED';
      error.status = 503;
      throw error;
    }
    return DEFAULT_TRIAL_INFERENCE_LIMIT;
  }
  const text = String(raw).trim();
  const value = Number(text);
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(value) ||
      value < 1 || value > MAX_TRIAL_INFERENCE_LIMIT) {
    const error = new Error('حد حصة الاستدلال خارج النطاق المسموح.');
    error.code = 'INFERENCE_QUOTA_NOT_APPROVED';
    error.status = 503;
    throw error;
  }
  return value;
}

export function trialInferenceLimitStatus(env = process.env) {
  try {
    return Object.freeze({
      approved: true,
      perProductLimit: trialInferenceLimit(env),
      unit: 'PER_WORKSPACE_PER_PRODUCT',
      exceededCode: 'INFERENCE_QUOTA_EXCEEDED',
    });
  } catch (error) {
    return Object.freeze({
      approved: false,
      perProductLimit: null,
      code: error?.code ?? 'INFERENCE_QUOTA_NOT_APPROVED',
      unit: 'PER_WORKSPACE_PER_PRODUCT',
    });
  }
}
