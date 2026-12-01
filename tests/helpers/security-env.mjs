// T19 test helper: set environment values for the duration of one test and
// restore them afterwards. Only synthetic values belong here; no real secret,
// tenant, token or customer data is ever written by a T19 test.
export function useEnv(t, values) {
  for (const [key, value] of Object.entries(values)) {
    const previous = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
}

export function request(url, { method = 'GET', headers = {}, body } = {}) {
  return new Request(url, { method, headers, ...(body === undefined ? {} : { body }) });
}

export const TENANT_A = '11111111-1111-4111-8111-111111111111';
export const TENANT_B = '22222222-2222-4222-8222-222222222222';
export const USER_A = '33333333-3333-4333-8333-333333333333';
