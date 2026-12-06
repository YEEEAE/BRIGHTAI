import { appFetch, createWorkspaceAuth } from './workspace-context';

export const auth = createWorkspaceAuth();
// Only same-origin auth operations are accepted; never expose the response error body.
export async function accountRequest(path: string, body?: object): Promise<{ ok: boolean; status: number; data: any }> {
  if (!/^\/auth\/api\/(update-user|change-password|list-sessions|list-accounts|revoke-session|revoke-other-sessions|email-otp\/send-verification-otp|email-otp\/verify-email)\/$/.test(path)) return { ok: false, status: 0, data: null };
  try {
    const response = await fetch(path, { method: body ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error', headers: body ? { 'Content-Type': 'application/json' } : {}, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = response.ok ? await response.json().catch(() => null) : null;
    return { ok: response.ok, status: response.status, data };
  } catch { return { ok: false, status: 0, data: null }; }
}
export async function apiRequest(path: string, body?: object) {
  const response = await appFetch(auth, path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}, { useSelectedWorkspace: !path.startsWith('/app/api/account/') });
  if (!response.ok) throw new Error('تعذر إكمال الطلب. حاول مرة أخرى.');
  return response.json();
}
