import { appFetch, createWorkspaceAuth, notifyWorkspaceSignOut } from './workspace-context';

type Summary = {
  configured: boolean;
  state: string;
  role: string | null;
  tenant_id: string | null;
  consent: { version: string; accepted_at: string | null; text: { version: string; title: string; body: string[] } };
  lifecycle?: { state: string; can_write: boolean; can_read: boolean; can_export: boolean; remaining_ms: number; expires_at: string; read_only_until: string };
  counts?: Record<string, number>;
  limits: { activeHours: number; expiringHours: number; readOnlyDays: number };
};

const root = document.querySelector<HTMLElement>('[data-trial-workspace]')!;
const configured = root.dataset.authConfigured === 'true';
const status = root.querySelector<HTMLElement>('[data-trial-status]')!;
const consentCard = root.querySelector<HTMLElement>('[data-consent-card]')!;
const consentCheck = root.querySelector<HTMLInputElement>('[data-consent-check]')!;
const consentAccept = root.querySelector<HTMLButtonElement>('[data-consent-accept]')!;
const content = root.querySelector<HTMLElement>('[data-trial-content]')!;
const clock = root.querySelector<HTMLElement>('[data-trial-clock]')!;
const stateText = root.querySelector<HTMLElement>('[data-trial-state]')!;
const roleBadge = root.querySelector<HTMLElement>('[data-trial-role]')!;
const assetSelect = root.querySelector<HTMLSelectElement>('[data-asset-select]')!;
const assetList = root.querySelector<HTMLElement>('[data-asset-list]')!;
const approvalsList = root.querySelector<HTMLElement>('[data-approvals]')!;
const ledgerList = root.querySelector<HTMLElement>('[data-ledger-list]')!;
const assessResult = root.querySelector<HTMLElement>('[data-assess-result]')!;
const checkResult = root.querySelector<HTMLElement>('[data-check-result]')!;
const chainResult = root.querySelector<HTMLElement>('[data-chain-result]')!;
const assetResult = root.querySelector<HTMLElement>('[data-asset-result]')!;
const sessionResult = root.querySelector<HTMLElement>('[data-session-result]')!;
const auth = configured ? createWorkspaceAuth() : null;
let latest: Summary | null = null;
let openedProduct = false;
let tick: ReturnType<typeof setInterval> | undefined;

const labels: Record<string, string> = {
  active: 'نشطة', expiring: 'تنتهي قريبًا', read_only_export: 'للقراءة والتصدير فقط',
  purged: 'محذوفة', pending_consent: 'بانتظار الموافقة', pending_verification: 'بانتظار التحقق',
  ADMIN: 'مدير المساحة', APPROVER: 'مراجع الالتزام', ANALYST: 'محلل', VIEWER: 'مشاهد',
  PENDING: 'بانتظار القرار', APPROVED: 'موافَق عليه', REJECTED: 'مرفوض', EXPIRED: 'منتهٍ', CANCELLED: 'ملغى', EXECUTED: 'منفّذ',
};

function setStatus(text: string) { status.textContent = text; }
function setResult(node: HTMLElement, text: string) { node.textContent = text; }

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!auth) throw new Error('خدمة الدخول غير مهيأة.');
  const normalized = path.replace(/\/+$/, '');
  const response = await appFetch(auth, `/app/api/trial/workspace/${normalized}/`, { cache: 'no-store', ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.message ?? 'تعذر إكمال الطلب.') as Error & { code?: string; status?: number };
    error.code = data.code;
    error.status = response.status;
    throw error;
  }
  return data as T;
}

function post<T>(path: string, body: object): Promise<T> {
  return call<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

function item(primary: string, meta: string) {
  const li = document.createElement('li');
  const strong = document.createElement('b');
  strong.textContent = primary;
  const small = document.createElement('span');
  small.className = 'meta';
  small.textContent = meta;
  li.append(strong, small);
  return li;
}

function remaining(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 3600)} ساعة و${Math.floor((seconds % 3600) / 60)} دقيقة و${seconds % 60} ثانية`;
}

function renderClock(summary: Summary) {
  if (!summary.lifecycle) return;
  const ends = new Date(summary.lifecycle.expires_at);
  const readOnly = new Date(summary.lifecycle.read_only_until);
  clock.textContent = `الكتابة متاحة حتى ${ends.toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh', calendar: 'gregory', dateStyle: 'medium', timeStyle: 'short' })} (الرياض). المتبقي: ${remaining(summary.lifecycle.remaining_ms)}.`;
  stateText.textContent = `الحالة: ${labels[summary.lifecycle.state] ?? summary.lifecycle.state}. التصدير متاح حتى ${readOnly.toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh', calendar: 'gregory', dateStyle: 'medium', timeStyle: 'short' })}.`;
  roleBadge.textContent = labels[summary.role ?? ''] ?? 'دور غير محدد';
  clearInterval(tick);
  if (summary.lifecycle.can_read && summary.lifecycle.remaining_ms > 0) {
    let left = summary.lifecycle.remaining_ms;
    tick = setInterval(() => {
      left -= 1000;
      if (left <= 0) { clearInterval(tick); void load(); return; }
      clock.textContent = clock.textContent?.replace(/المتبقي:.*?\.$/, `المتبقي: ${remaining(left)}.`) ?? '';
    }, 1000);
  }
}

async function load() {
  if (!auth) return;
  clearInterval(tick);
  try {
    const summary = await call<Summary>('summary');
    latest = summary;
    if (summary.state === 'pending_consent' || !summary.tenant_id) {
      content.hidden = true;
      consentCard.hidden = false;
      setStatus('اقرأ الموافقة ثم أنشئ مساحة التجربة.');
      return;
    }
    consentCard.hidden = true;
    content.hidden = false;
    renderClock(summary);
    if (summary.state === 'purged') {
      content.hidden = true;
      setStatus('انتهت فترة الاحتفاظ وحُذفت محتويات المساحة.');
      return;
    }
    for (const control of root.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      '[data-trial-content] form button, [data-trial-content] form input, [data-trial-content] form textarea, [data-trial-content] form select',
    )) control.disabled = summary.lifecycle?.can_write !== true;
    setStatus('جارٍ تحميل نتائج المنتجات…');
    const [assets, assessments, approvals, ledger] = await Promise.all([
      call<{ assets: any[] }>('assets'),
      call<{ assessments: any[] }>('assessments'),
      call<{ approvals: any[] }>('approvals'),
      call<{ entries: any[] }>('ledger'),
    ]);
    renderAssets(assets.assets, assessments.assessments);
    renderApprovals(approvals.approvals);
    renderLedger(ledger.entries);
    if (!openedProduct && root.dataset.product) {
      openedProduct = true;
      const product = document.getElementById(root.dataset.product);
      product?.scrollIntoView({ block: 'start' });
      product?.focus({ preventScroll: true });
    }
    setStatus(summary.lifecycle?.can_write ? 'مساحة التجربة جاهزة.' : 'نافذة الكتابة انتهت. يمكنك القراءة والتصدير فقط.');
  } catch (error) {
    const known = error as Error & { status?: number };
    setStatus(known.message);
    if (known.status === 401) {
      status.textContent = 'انتهت الجلسة. جارٍ فتح صفحة الدخول…';
      setTimeout(() => location.assign(root.dataset.signIn ?? '/auth/trial/'), 1200);
    }
  }
}

function renderAssets(assets: any[], assessments: any[]) {
  assetSelect.replaceChildren(...assets.map(asset => new Option(asset.name, asset.id)));
  assetList.replaceChildren(...assets.map(asset => item(asset.name, `${asset.purpose} · ${asset.data_class} · النسخة ${asset.version}`)));
  const latestAssessment = assessments[0];
  if (latestAssessment) setResult(assessResult, `آخر تقييم: ${latestAssessment.risk_level} · ${latestAssessment.score}/9 · ${latestAssessment.method_version}`);
}

function renderApprovals(approvals: any[]) {
  approvalsList.replaceChildren();
  if (!approvals.length) { approvalsList.append(item('لا توجد طلبات', 'أنشئ طلبًا للمراجعة.')); return; }
  for (const approval of approvals) {
    const li = item(`${approval.title} · ${labels[approval.status] ?? approval.status}`, `طلب ${approval.seeded ? 'اصطناعي مبدئي' : 'من عضو'} · ${new Date(approval.created_at).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh', calendar: 'gregory' })}`);
    if (latest?.lifecycle?.can_write && approval.status === 'PENDING' && ['ADMIN', 'APPROVER'].includes(latest?.role ?? '')) {
      const reason = document.createElement('input');
      reason.placeholder = 'سبب القرار (حرفان على الأقل)';
      reason.maxLength = 500;
      const approve = document.createElement('button');
      approve.type = 'button'; approve.textContent = 'اعتماد'; approve.className = 'ds-button';
      approve.addEventListener('click', () => void decide(approval.id, 'APPROVE', reason.value));
      const reject = document.createElement('button');
      reject.type = 'button'; reject.textContent = 'رفض'; reject.className = 'ds-button'; reject.dataset.variant = 'quiet';
      reject.addEventListener('click', () => void decide(approval.id, 'REJECT', reason.value));
      const row = document.createElement('div');
      row.className = 'trial-actions'; row.append(reason, approve, reject);
      li.append(row);
    }
    approvalsList.append(li);
  }
}

async function decide(id: string, decision: string, reason: string) {
  try {
    const result = await post<{ approval: { scenario?: { decision: string; reply: string } } }>(
      `approvals/${id}/decision`, { decision, reason },
    );
    const scenario = result.approval.scenario;
    const feedback = root.querySelector<HTMLElement>('[data-approval-result]')!;
    setResult(feedback, scenario ? `Secure Chat · محاكاة محلية · ${scenario.decision}. ${scenario.reply}` : 'حُفظ القرار.');
    await load();
  } catch (error) { setResult(root.querySelector<HTMLElement>('[data-approval-result]')!, (error as Error).message); }
}

function renderLedger(entries: any[]) {
  ledgerList.replaceChildren(...entries.slice().reverse().map(entry => item(
    `#${entry.sequence_no} · ${entry.event_type}`,
    `${entry.hash.slice(0, 16)}… · ${entry.payload?.correlation_id ? `سيناريو ${entry.payload.correlation_id.slice(0, 8)} · ` : ''} ${new Date(entry.created_at).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh', calendar: 'gregory' })}`,
  )));
}

consentCheck?.addEventListener('change', () => { consentAccept.disabled = !consentCheck.checked; });
consentAccept?.addEventListener('click', async () => {
  consentAccept.disabled = true;
  setStatus('جارٍ إنشاء مساحة التجربة…');
  try {
    await post('consent', { version: latest?.consent.version ?? 'trial-consent-v1' });
    await load();
  } catch (error) {
    setStatus((error as Error).message);
    consentAccept.disabled = false;
  }
});

root.querySelector<HTMLFormElement>('[data-asset-form]')?.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget as HTMLFormElement;
  const data = new FormData(form);
  void (async () => {
    try {
      const result = await post<{ blocked: boolean; check: any }>('assets', { name: data.get('name'), purpose: data.get('purpose') });
      setResult(assetResult, result.blocked ? `حجب Firewall: ${result.check.reason}` : 'أُضيف الأصل وسُجّل في Ledger.');
      form.reset();
      await load();
    } catch (error) { setResult(assetResult, (error as Error).message); }
  })();
});

root.querySelector<HTMLFormElement>('[data-assess-form]')?.addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(event.currentTarget as HTMLFormElement);
  void (async () => {
    try {
      const result = await post<{ assessment: any }>('assessments', {
        asset_id: data.get('asset_id'), likelihood: Number(data.get('likelihood')), impact: Number(data.get('impact')),
      });
      setResult(assessResult, `${result.assessment.risk_level} · ${result.assessment.score}/9 · ${result.assessment.method_version}`);
      await load();
    } catch (error) { setResult(assessResult, (error as Error).message); }
  })();
});

root.querySelector<HTMLFormElement>('[data-check-form]')?.addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(event.currentTarget as HTMLFormElement);
  void (async () => {
    try {
      const result = await post<{ check: any }>('firewall-checks', { text: data.get('text') });
      setResult(checkResult, `${result.check.action} · ${result.check.reason}`);
      await load();
    } catch (error) { setResult(checkResult, (error as Error).message); }
  })();
});

root.querySelector<HTMLFormElement>('[data-approval-form]')?.addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(event.currentTarget as HTMLFormElement);
  void (async () => {
    try {
      await post('approvals', { title: data.get('title'), asset_id: assetSelect.value || null });
      (event.currentTarget as HTMLFormElement).reset();
      await load();
    } catch (error) { setResult(sessionResult, (error as Error).message); }
  })();
});

root.querySelector<HTMLButtonElement>('[data-verify-chain]')?.addEventListener('click', () => {
  void (async () => {
    try {
      const result = await call<any>('ledger/verify');
      setResult(chainResult, `${result.state} · ${result.reason}${result.head ? ` · ${result.head.slice(0, 16)}…` : ''}`);
    } catch (error) { setResult(chainResult, (error as Error).message); }
  })();
});

root.querySelector<HTMLButtonElement>('[data-export-report]')?.addEventListener('click', () => {
  void (async () => {
    try {
      const result = await call<{ report: any; digest: string }>('report');
      const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = 'brightai-trial-report.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setResult(chainResult, `نُزّل التقرير · ${result.digest.slice(0, 16)}…`);
    } catch (error) { setResult(chainResult, (error as Error).message); }
  })();
});

root.querySelector<HTMLButtonElement>('[data-revoke-sessions]')?.addEventListener('click', () => {
  void (async () => {
    try {
      const result = await post<{ revoked: number }>('sessions/revoke-all', {});
      setResult(sessionResult, `أُلغيت ${result.revoked} جلسة. جارٍ الخروج…`);
      notifyWorkspaceSignOut();
      location.assign(root.dataset.signIn ?? '/auth/trial/');
    } catch (error) { setResult(sessionResult, (error as Error).message); }
  })();
});

const chatForm = root.querySelector<HTMLFormElement>('[data-secure-chat-form]')!;
chatForm.addEventListener('submit', event => {
  event.preventDefault();
  const text = new FormData(chatForm).get('text');
  const feedback = root.querySelector<HTMLElement>('[data-secure-chat-result]')!;
  const submit = chatForm.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  submit.disabled = true;
  void post<{ decision: string; reply: string }>('secure-chat', { text })
    .then(result => { feedback.textContent = `${result.decision} · ${result.reply}`; })
    .catch(error => { feedback.textContent = error.message; })
    .finally(() => { submit.disabled = latest?.lifecycle?.can_write !== true; });
});

document.addEventListener('workspace-session-ended', () => {
  content.hidden = true;
  consentCard.hidden = true;
  setStatus('انتهت جلسة الدخول.');
});
if (auth) void load();
