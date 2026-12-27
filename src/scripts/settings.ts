import { applyWorkspacePreferences, restoreWorkspacePreferences, saveWorkspacePreferences, defaults } from './workspace-preferences';
import { accountRequest as request, apiRequest as api, auth } from './account-client';
import { getWorkspaceSession, setWorkspace } from './workspace-context';

const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;
const status = $<HTMLElement>('[data-status]');
const content = $<HTMLElement>('[data-settings]');
const login = $<HTMLElement>('[data-login]');
const tokens = new Map<HTMLButtonElement, string>();
let email = '';
let generation = 0;
let currentSessionId = '';
const sessionError = 'إدارة الجلسات غير متاحة في هذا التشغيل.';
async function accountRequest(path: string, body?: object) { const version = generation; const result = await request(path, body); if (version !== generation || !result.ok) throw new Error(); return result.data; }
async function apiRequest(path: string, body?: object) { const version = generation; const result = await api(path, body); if (version !== generation) throw new Error(); return result; }
function clear() { deletionDialog.close(); openDeletion.hidden = true; generation++; tokens.clear(); currentSessionId = ''; email = ''; content.hidden = true; $<HTMLElement>('[data-sessions]').replaceChildren(); $<HTMLInputElement>('[data-email]').value = ''; $<HTMLElement>('[data-verification]').textContent = ''; $<HTMLInputElement>('[data-name-form] input').value = ''; $<HTMLFormElement>('[data-password-form]').reset(); $<HTMLElement>('[data-providers]').textContent = ''; $<HTMLElement>('[data-password-local]').hidden = true; $<HTMLElement>('[data-password-managed]').hidden = true; $<HTMLSelectElement>('[data-workspace]').replaceChildren(); $<HTMLElement>('[data-workspace-detail]').textContent = ''; $<HTMLElement>('[data-manage-members]').hidden = true; }
function message(text: string) {
  status.textContent = text;
  if (deletionDialog.open) $<HTMLElement>('[data-deletion-feedback]').textContent = text;
}
async function busy(button: HTMLButtonElement, task: () => Promise<void>) {
  const version = generation; button.disabled = true;
  try { await task(); } catch { if (version === generation) { if (button.matches('[data-revoke-others]') || tokens.has(button)) $<HTMLElement>('[data-sessions-status]').textContent = sessionError; else message('تعذر إكمال الطلب. حاول مرة أخرى.'); } } finally { if (version === generation) { button.disabled = false; if (button.closest('[data-delete-form]')) updateDeleteButton(); } }
}
function handleForm(selector: string, task: (form: HTMLFormElement) => Promise<void>) {
  const form = $<HTMLFormElement>(selector);
  form.addEventListener('submit', event => { event.preventDefault(); const button = form.querySelector<HTMLButtonElement>('button')!; void busy(button, () => task(form)); });
}
function onClick(selector: string, task: () => Promise<void>) {
  const button = $<HTMLButtonElement>(selector);
  button.addEventListener('click', () => void busy(button, task));
}
async function sessions() {
  const version = generation;
  const list = $<HTMLElement>('[data-sessions]');
  const state = $<HTMLElement>('[data-sessions-status]');
  state.textContent = 'جارٍ تحميل الجلسات…';
  try {
    const rows = await accountRequest('/auth/api/list-sessions/');
    if (version !== generation) return;
    if (!Array.isArray(rows) || !currentSessionId || !rows.some(row => row?.id === currentSessionId)) throw new Error();
    tokens.clear(); list.replaceChildren();
    for (const row of rows) {
      if (!row || typeof row.token !== 'string') continue;
      const item = document.createElement('li');
      const label = document.createElement('span');
      const date = row.createdAt ? new Date(row.createdAt) : null;
      const expiry = row.expiresAt ? new Date(row.expiresAt) : null;
      const ua = typeof row.userAgent === 'string' ? row.userAgent : '';
      const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /(?:Chrome|CriOS)\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'متصفح غير معروف';
      const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows' : /Macintosh/i.test(ua) ? 'macOS' : /Linux/i.test(ua) ? 'Linux' : 'نظام غير معروف';
      const current = row.id === currentSessionId;
      label.textContent = `${current ? 'الجلسة الحالية' : 'جلسة'} · ${browser} · ${os}${date && !Number.isNaN(date.valueOf()) ? ` · ${date.toLocaleDateString('ar-SA')}` : ''}${expiry && !Number.isNaN(expiry.valueOf()) ? ` · تنتهي ${expiry.toLocaleDateString('ar-SA')}` : ''} `;
      item.append(label);
      if (!current) {
        const button = document.createElement('button'); button.type = 'button'; button.textContent = 'إنهاء الجلسة';
        tokens.set(button, row.token);
        button.addEventListener('click', () => void busy(button, async () => {
          const token = tokens.get(button); if (!token || !confirm('هل تريد إنهاء هذه الجلسة؟')) return;
          await accountRequest('/auth/api/revoke-session/', { token }); tokens.delete(button); await sessions(); if (version === generation) message('تم إنهاء الجلسة.');
        }));
        item.append(button);
      }
      list.append(item);
    }
    state.textContent = list.children.length ? '' : 'لا توجد جلسات للعرض.';
  } catch { if (version === generation) { tokens.clear(); list.replaceChildren(); state.textContent = sessionError; } }
}
async function linkedAccounts() {
  const version = generation;
  const node = $<HTMLElement>('[data-providers]');
  try {
    const accounts = await accountRequest('/auth/api/list-accounts/');
    if (version !== generation) return;
    if (!Array.isArray(accounts) || !accounts.length) throw new Error();
    const ids = [...new Set(accounts.map((row: any) => row?.providerId).filter((value: unknown): value is string => typeof value === 'string'))];
    if (!ids.length) throw new Error();
    const hasPassword = ids.includes('credential');
    $<HTMLElement>('[data-password-local]').hidden = !hasPassword;
    $<HTMLElement>('[data-password-managed]').hidden = hasPassword;
    const labels: Record<string, string> = { credential: 'كلمة المرور', google: 'Google' };
    node.textContent = `طرق الدخول: ${ids.map(id => labels[id] || 'مزوّد خارجي').join(' · ')}`;
  } catch {
    if (version !== generation) return;
    $<HTMLElement>('[data-password-local]').hidden = true;
    $<HTMLElement>('[data-password-managed]').hidden = true;
    node.textContent = 'تعذر التحقق من طرق الدخول. أعد تحميل الصفحة للمحاولة مرة أخرى.';
  }
}
async function workspace() {
  const version = generation; const state = $<HTMLElement>('[data-workspace-status]');
  try {
    const data = await apiRequest('/app/api/kernel/');
    if (version !== generation) return;
    const select = $<HTMLSelectElement>('[data-workspace]'); select.replaceChildren();
    if (!Array.isArray(data.memberships)) throw new Error();
    for (const membership of data.memberships) { const option = document.createElement('option'); option.value = membership.tenant_id; option.textContent = membership.name; option.selected = membership.tenant_id === data.tenant?.tenant_id; select.append(option); }
    if (!select.options.length) { const option = document.createElement('option'); option.value = ''; option.textContent = 'لا توجد مساحة عمل'; select.append(option); state.textContent = 'لا توجد عضويات للعرض.'; return; }
    if (data.tenant?.tenant_id) setWorkspace(data.tenant.tenant_id);
    const roles: Record<string, string> = { OWNER: 'مالك', ADMIN: 'مدير', MEMBER: 'عضو', VIEWER: 'مشاهد' };
    $<HTMLElement>('[data-workspace-detail]').textContent = data.tenant ? `المؤسسة الحالية: ${data.tenant.name || select.selectedOptions[0]?.textContent || 'غير معروف'} · الدور: ${roles[data.tenant.role] || 'غير معروف'}` : 'لا توجد مؤسسة محددة.';
    const members = await apiRequest('/app/api/kernel/members/?page=1');
    if (version !== generation) return;
    if (!Array.isArray(members.members)) throw new Error();
    $<HTMLElement>('[data-manage-members]').hidden = members.canManage !== true && data.canManageMembers !== true;
    state.textContent = `عدد الأعضاء في الصفحة الأولى: ${members.members.length}`;
  } catch { if (version === generation) state.textContent = 'تعذر تحميل مساحة العمل أو الأعضاء.'; }
}
async function deletion() {
  const version = generation; const state = $<HTMLElement>('[data-deletion-status]');
  try {
    const data = await apiRequest('/app/api/account/deletion/'); if (version !== generation) return;
    const request = data.request;
    const labels: Record<string, string> = { PENDING: 'قيد الانتظار', PROCESSING: 'قيد المعالجة', COMPLETED: 'مكتمل', CANCELLED: 'ملغى', REJECTED: 'مرفوض' };
    if (request && !labels[request.status]) throw new Error();
    state.textContent = request ? `حالة الطلب: ${labels[request.status]} · المعرّف: ${request.id}` : 'لا يوجد طلب حذف.';
    const pending = request?.status === 'PENDING';
    $<HTMLElement>('[data-cancel-deletion]').hidden = !pending;
    deleteForm.hidden = openDeletion.hidden = pending || request?.status === 'PROCESSING' || request?.status === 'COMPLETED';
  } catch { if (version === generation) { state.textContent = 'تعذر التحقق من حالة طلب الحذف.'; deleteForm.hidden = openDeletion.hidden = true; deletionDialog.close(); } }
}
handleForm('[data-name-form]', async form => { const name = String(new FormData(form).get('name') || '').trim(); if (!name) return; await accountRequest('/auth/api/update-user/', { name }); const version = generation; const result = await getWorkspaceSession(auth, true); if (version !== generation || result.error) throw new Error(); document.dispatchEvent(new Event('workspace-account-refresh')); message('تم حفظ الاسم.'); });
onClick('[data-send-otp]', async () => { await accountRequest('/auth/api/email-otp/send-verification-otp/', { email, type: 'email-verification' }); message('أُرسل رمز التحقق إن كانت الخدمة متاحة.'); });
handleForm('[data-otp-form]', async form => { const otp = String(new FormData(form).get('otp') || '').trim(); await accountRequest('/auth/api/email-otp/verify-email/', { email, otp }); form.reset(); await load(); if (!content.hidden) message('تم التحقق من البريد.'); });
handleForm('[data-password-form]', async form => { const data = new FormData(form); const confirmInput = form.elements.namedItem('confirmPassword') as HTMLInputElement; const error = $<HTMLElement>('#password-error'); if (data.get('newPassword') !== data.get('confirmPassword')) { error.textContent = 'كلمتا المرور غير متطابقتين.'; confirmInput.setAttribute('aria-invalid', 'true'); confirmInput.focus(); return; } error.textContent = ''; confirmInput.removeAttribute('aria-invalid'); await accountRequest('/auth/api/change-password/', { currentPassword: data.get('currentPassword'), newPassword: data.get('newPassword'), revokeOtherSessions: data.has('revokeOtherSessions') }); form.reset(); message('تم تغيير كلمة المرور.'); await sessions(); });
onClick('[data-revoke-others]', async () => { if (!confirm('إنهاء كل الجلسات الأخرى؟')) return; await accountRequest('/auth/api/revoke-other-sessions/', {}); await sessions(); message('تم إنهاء الجلسات الأخرى.'); });
onClick('[data-export]', async () => { const data = await apiRequest('/app/api/account/export/'); const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; const userId = typeof data.identity?.userId === 'string' ? data.identity.userId : ''; const prefix = /^[a-f0-9]{8}-/i.test(userId) ? userId.slice(0, 8) : 'account'; a.download = `brightai-${prefix}-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); $<HTMLElement>('[data-export-status]').textContent = `الملف: ${a.download} · الحجم: ${blob.size} بايت · وقت التنزيل: ${new Date().toLocaleString('ar-SA')}`; message('تم تنزيل البيانات.'); });
handleForm('[data-delete-form]', async form => { const data = new FormData(form); if (String(data.get('confirmation')).trim() !== 'حذف' || !data.has('acknowledge')) { message('اكتب حذف وأكّد رغبتك قبل إرسال الطلب.'); return; } const reason = String(data.get('reason') || '').trim(); const reasonInput = form.elements.namedItem('reason') as HTMLTextAreaElement; if (reason && reason.length < 3) { $<HTMLElement>('#reason-error').textContent = 'السبب يجب أن يتكون من ثلاثة أحرف على الأقل.'; reasonInput.setAttribute('aria-invalid', 'true'); reasonInput.focus(); return; } $<HTMLElement>('#reason-error').textContent = ''; reasonInput.removeAttribute('aria-invalid'); await apiRequest('/app/api/account/deletion/', { operation: 'request', confirmation: 'DELETE', ...(reason ? { reason } : {}) }); form.reset(); deletionDialog.close(); await deletion(); updateDeleteButton(); message('أُرسل طلب الحذف.'); });
onClick('[data-cancel-deletion]', async () => { if (!confirm('إلغاء طلب الحذف؟')) return; await apiRequest('/app/api/account/deletion/', { operation: 'cancel' }); await deletion(); message('أُلغي طلب الحذف.'); });
const deletionDialog = $<HTMLDialogElement>('[data-deletion-dialog]');
const openDeletion = $<HTMLButtonElement>('[data-open-deletion]');
openDeletion.onclick = () => deletionDialog.showModal();
$<HTMLButtonElement>('[data-close-deletion]').onclick = () => deletionDialog.close();
const deleteForm = $<HTMLFormElement>('[data-delete-form]');
deletionDialog.onclose = () => {
  deleteForm.reset();
  $<HTMLElement>('[data-deletion-feedback]').textContent = '';
  $<HTMLElement>('#reason-error').textContent = '';
  deleteForm.querySelector('textarea')?.removeAttribute('aria-invalid');
  updateDeleteButton();
};
function updateDeleteButton() { const data = new FormData(deleteForm); deleteForm.querySelector<HTMLButtonElement>('button')!.disabled = data.get('confirmation') !== 'حذف' || !data.has('acknowledge'); }
deleteForm.addEventListener('input', updateDeleteButton); deleteForm.addEventListener('change', updateDeleteButton);
const prefs = $<HTMLFormElement>('[data-prefs]');

function applyPrefs(values: typeof defaults, save = true) {
  const next = applyWorkspacePreferences(values);
  for (const [key, value] of Object.entries(next)) { const control = prefs.elements.namedItem(key); if (control instanceof RadioNodeList || control instanceof HTMLSelectElement) control.value = value; }
  if (save) { try { saveWorkspacePreferences(next); $<HTMLElement>('[data-prefs-status]').textContent = 'حُفظت التفضيلات في هذا المتصفح.'; } catch { $<HTMLElement>('[data-prefs-status]').textContent = 'تعذر حفظ التفضيلات في المتصفح.'; } }
}
applyPrefs(restoreWorkspacePreferences(), false);
prefs.addEventListener('change', () => { const data = new FormData(prefs); applyPrefs({ density: String(data.get('density')), motion: String(data.get('motion')), scale: String(data.get('scale')), theme: data.get('theme') === 'dark' ? 'dark' : 'light' }); });
$<HTMLButtonElement>('[data-reset-prefs]').addEventListener('click', () => { applyPrefs(defaults, false); try { saveWorkspacePreferences(null); $<HTMLElement>('[data-prefs-status]').textContent = 'استُعيدت التفضيلات الافتراضية في هذا المتصفح.'; } catch { $<HTMLElement>('[data-prefs-status]').textContent = 'تعذر حذف التفضيلات المحفوظة.'; } });
const navLinks = [...document.querySelectorAll<HTMLAnchorElement>('.settings-nav a')];
function focusSection(hash: string) {
  const link = navLinks.find(item => item.hash === hash);
  const heading = link && document.getElementById(`${link.hash.slice(1)}-heading`);
  if (!heading || content.hidden) return;
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ behavior: 'auto', block: 'start' });
}
navLinks.forEach(link => link.addEventListener('click', () => focusSection(link.hash)));
window.addEventListener('hashchange', () => focusSection(location.hash));
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
    if (!visible || content.hidden) return;
    navLinks.forEach(link => { if (link.hash === `#${visible.target.id}`) link.setAttribute('aria-current', 'location'); else link.removeAttribute('aria-current'); });
  }, { rootMargin: '-10% 0px -65% 0px', threshold: 0 });
  document.querySelectorAll<HTMLElement>('.settings-sections > section').forEach(section => observer.observe(section));
}
async function load() {
  clear(); const version = generation; $<HTMLElement>('[data-retry]').hidden = true; message('جارٍ التحقق من الحساب…');
  try {
    const result = await getWorkspaceSession(auth, true); if (version !== generation) return;
    if (result.error) throw new Error();
    const user = result.data?.session && result.data.user;
    if (!user) { login.hidden = false; message('سجّل الدخول لعرض الإعدادات.'); return; }
    currentSessionId = result.data.session.id || ''; email = user.email; $<HTMLInputElement>('[data-email]').value = email; $<HTMLElement>('[data-verification]').textContent = user.emailVerified ? 'بريد موثّق' : 'البريد غير موثّق'; $<HTMLElement>('[data-verify]').hidden = user.emailVerified; $<HTMLInputElement>('[data-name-form] input').value = user.name || '';
    login.hidden = true; content.hidden = false; message(''); if (location.hash) focusSection(location.hash); void sessions(); void linkedAccounts(); void workspace(); void deletion();
  } catch { if (version === generation) { login.hidden = true; $<HTMLElement>('[data-retry]').hidden = false; message('تعذر التحقق من الحساب. حاول مرة أخرى.'); } }
}
$<HTMLButtonElement>('[data-retry]').addEventListener('click', () => void load());
document.addEventListener('workspace-session-ended', () => { clear(); email = ''; login.hidden = false; message('انتهت الجلسة.'); });
window.addEventListener('pagehide', clear); window.addEventListener('pageshow', event => { if (event.persisted) void load(); });
void load();
