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
const accessBadge = document.getElementById('trial-access-status');
const roleBadge = root.querySelector<HTMLElement>('[data-trial-role]')!;
const assetSelect = root.querySelector<HTMLSelectElement>('[data-asset-select]')!;
const assetList = root.querySelector<HTMLElement>('[data-asset-list]')!;
const approvalsList = root.querySelector<HTMLElement>('[data-approvals]')!;
const ledgerList = root.querySelector<HTMLElement>('[data-ledger-list]')!;
const chatAssessment = root.querySelector<HTMLSelectElement>('[data-chat-assessment]')!;
const riskCells = root.querySelectorAll<HTMLElement>('[data-risk-cell]');
const assessmentHistory = root.querySelector<HTMLUListElement>('[data-assessment-history]')!;
const assessResult = root.querySelector<HTMLElement>('[data-assess-result]')!;
const checkResult = root.querySelector<HTMLElement>('[data-check-result]')!;
const chainResult = root.querySelector<HTMLElement>('[data-chain-result]')!;
const assetResult = root.querySelector<HTMLElement>('[data-asset-result]')!;
const sessionResult = root.querySelector<HTMLElement>('[data-session-result]')!;
const auth = configured ? createWorkspaceAuth() : null;
let latest: Summary | null = null;
const productLinks = Array.from(root.querySelectorAll<HTMLAnchorElement>('[data-lab-product]'));
const productPanels = root.querySelectorAll<HTMLElement>('[data-lab-panel]');

function activateProduct(focus = false) {
  const slug = location.hash.slice(1);
  const link = productLinks.find(item => item.dataset.labProduct === slug)
    ?? productLinks.find(item => item.dataset.labProduct === root.dataset.product)
    ?? productLinks[0];
  if (!link) return;
  for (const item of productLinks) {
    if (item === link) item.setAttribute('aria-current', 'location');
    else item.removeAttribute('aria-current');
  }
  for (const panel of productPanels) {
    panel.hidden = panel.id !== link.dataset.labProduct;
    if (!panel.hidden && focus && !content.hidden) panel.focus({ preventScroll: true });
  }
}

activateProduct();
window.addEventListener('hashchange', () => activateProduct(true));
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
  roleBadge.hidden = false;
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
    if (accessBadge) accessBadge.hidden = true;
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
  const selected = assetSelect.value;
  assetSelect.replaceChildren(...assets.map(asset => new Option(asset.name, asset.id)));
  if (assets.some(asset => asset.id === selected)) assetSelect.value = selected;
  assetList.replaceChildren(...assets.map(asset => item(asset.name, `${asset.purpose} · ${asset.data_class} · النسخة ${asset.version}`)));
  const previousChatAssessment = chatAssessment.value;
  const names = new Map(assets.map(asset => [asset.id, asset.name]));
  chatAssessment.replaceChildren(
    new Option('اختر تقييمًا محفوظًا', ''),
    ...assessments.map(assessment => new Option(
      `${names.get(assessment.asset_id) ?? 'أصل التجربة'} · ${assessment.risk_level} · ${assessment.score}/9`,
      assessment.id,
    )),
  );
  if (assessments.some(assessment => assessment.id === previousChatAssessment)) chatAssessment.value = previousChatAssessment;
  function showAssessmentHistory() {
    const [current, previous] = assessments.filter(assessment => assessment.asset_id === assetSelect.value);
    assessmentHistory.replaceChildren();
    for (const cell of riskCells) {
      if (current && cell.dataset.riskCell === `${current.likelihood}-${current.impact}`) cell.setAttribute('aria-current', 'true');
      else cell.removeAttribute('aria-current');
    }
    if (!current) {
      setResult(assessResult, 'ستظهر النتيجة بعد تنفيذ تقييم لهذا الأصل.');
      return;
    }
    setResult(assessResult, `آخر تقييم: ${current.risk_level} · ${current.score}/9 · ${current.method_version}`);
    if (previous) assessmentHistory.append(item(
      `التقييم السابق: ${previous.risk_level} · ${previous.score}/9`,
      `الاحتمال: ${previous.likelihood} ← ${current.likelihood} · الأثر: ${previous.impact} ← ${current.impact} · ${previous.method_version}`,
    ));
  }
  assetSelect.onchange = showAssessmentHistory;
  showAssessmentHistory();
}

function renderApprovals(approvals: any[]) {
  approvalsList.replaceChildren();
  if (!approvals.length) { approvalsList.append(item('لا توجد طلبات', 'أنشئ طلبًا للمراجعة.')); return; }
  for (const approval of approvals) {
    const li = item(`${approval.title} · ${labels[approval.status] ?? approval.status}`, `طلب ${approval.seeded ? 'اصطناعي مبدئي' : 'من عضو'} · ${new Date(approval.created_at).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh', calendar: 'gregory' })}`);
    if (approval.reason && approval.decided_at) {
      const decision = document.createElement('p');
      const date = new Date(approval.decided_at).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh', calendar: 'gregory' });
      decision.textContent = `${approval.reason} · ${date}`;
      li.append(decision);
    }
    if (latest?.lifecycle?.can_write && approval.status === 'PENDING' && ['ADMIN', 'APPROVER'].includes(latest?.role ?? '')) {
      const reason = document.createElement('input');
      reason.setAttribute('aria-label', 'سبب القرار');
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

type LedgerEntry = {
  id: string; sequence_no: number; event_type: string; hash: string;
  hash_profile: string; previous_hash: string | null; created_at: string;
  payload?: Record<string, unknown>;
};
const ledgerSearch = root.querySelector<HTMLInputElement>('[data-ledger-search]');
const ledgerType = root.querySelector<HTMLSelectElement>('[data-ledger-type]');
const ledgerPage = root.querySelector<HTMLElement>('[data-ledger-page]');
const ledgerPrev = root.querySelector<HTMLButtonElement>('[data-ledger-prev]');
const ledgerNext = root.querySelector<HTMLButtonElement>('[data-ledger-next]');
let ledgerEntries: LedgerEntry[] = [];
let ledgerPageIndex = 0;

function renderLedger(entries: LedgerEntry[]) {
  ledgerEntries = entries.slice().reverse();
  if (!ledgerType) return;
  const type = ledgerType.value;
  const types = Array.from(new Set(entries.map(entry => entry.event_type))).sort();
  ledgerType.replaceChildren(new Option('كل الأحداث', ''), ...types.map(value => new Option(value, value)));
  if (types.includes(type)) ledgerType.value = type;
  refreshLedgerPage();
}

function refreshLedgerPage() {
  if (!ledgerSearch || !ledgerType || !ledgerPrev || !ledgerNext || !ledgerPage) return;
  const query = ledgerSearch.value.trim().toLowerCase();
  const entries = ledgerEntries.filter(entry =>
    (!ledgerType.value || entry.event_type === ledgerType.value) &&
    [entry.id, entry.event_type, entry.hash, entry.sequence_no, entry.payload?.correlation_id]
      .some(value => String(value ?? '').toLowerCase().includes(query)));
  const pageSize = 10;
  const pages = Math.max(1, Math.ceil(entries.length / pageSize));
  ledgerPageIndex = Math.min(Math.max(0, ledgerPageIndex), pages - 1);
  ledgerPrev.disabled = ledgerPageIndex === 0;
  ledgerNext.disabled = ledgerPageIndex >= pages - 1;
  ledgerPage.textContent = entries.length ? `${ledgerPageIndex + 1} / ${pages} · ${entries.length} حدث` : 'لا توجد أحداث مطابقة.';
  ledgerList.replaceChildren(...entries.slice(ledgerPageIndex * pageSize, (ledgerPageIndex + 1) * pageSize).map(entry => {
    const row = item(`#${entry.sequence_no} · ${entry.event_type}`,
      new Date(entry.created_at).toLocaleString('ar-SA', { timeZone: 'Asia/Riyadh', calendar: 'gregory' }));
    const details = document.createElement('details');
    const title = document.createElement('summary');
    title.textContent = 'تفاصيل الدليل';
    details.append(title);
    const fields = document.createElement('dl');
    for (const [key, value] of Object.entries({
      'معرّف الحدث': entry.id,
      'بصمة الحدث': entry.hash,
      'البصمة السابقة': entry.previous_hash,
      'خوارزمية السلسلة': entry.hash_profile,
      'معرّف الربط': entry.payload?.correlation_id,
      'المزوّد': entry.payload?.provider,
      'النموذج': entry.payload?.model,
      'الكمون بالمللي ثانية': entry.payload?.latency_ms,
      'نتيجة التحقق من المخطط': entry.payload?.schema,
      'القرار': entry.payload?.decision,
      'السياسة': entry.payload?.policy,
    })) {
      if (typeof value !== 'string' && typeof value !== 'number') continue;
      const label = document.createElement('dt');
      const field = document.createElement('dd');
      label.textContent = key;
      field.textContent = String(value);
      field.dir = 'auto';
      fields.append(label, field);
    }
    details.append(fields);
    row.append(details);
    return row;
  }));
}
function resetLedgerPage() { ledgerPageIndex = 0; refreshLedgerPage(); }
ledgerSearch?.addEventListener('input', resetLedgerPage);
ledgerType?.addEventListener('change', resetLedgerPage);
ledgerPrev?.addEventListener('click', () => { ledgerPageIndex--; refreshLedgerPage(); });
ledgerNext?.addEventListener('click', () => { ledgerPageIndex++; refreshLedgerPage(); });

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

const checkScenario = root.querySelector<HTMLSelectElement>('[data-check-scenario]');
checkScenario?.addEventListener('change', () => {
  const input = root.querySelector<HTMLTextAreaElement>('#check-text');
  if (input && checkScenario.value) input.value = checkScenario.value;
});

root.querySelector<HTMLFormElement>('[data-check-form]')?.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget as HTMLFormElement;
  const data = new FormData(form);
  const comparison = root.querySelector<HTMLElement>('[data-firewall-redaction]')!;
  const redacted = root.querySelector<HTMLElement>('[data-firewall-redacted-text]')!;
  comparison.hidden = true;
  redacted.textContent = '';
  setResult(checkResult, 'جارٍ فحص النص…');
  void (async () => {
    try {
      const result = await post<{ check: any; redacted_text: string | null; evidence_hash: string }>('firewall-checks', { text: data.get('text') });
      setResult(checkResult, `${result.check.action} · ${result.check.reason} · القاعدة: ${result.check.rule_id} (نسخة ${result.check.rule_version}) · الدليل: ${result.evidence_hash}`);
      comparison.hidden = result.redacted_text === null;
      redacted.textContent = result.redacted_text;
      await load();
    } catch (error) { setResult(checkResult, (error as Error).message); }
  })();
});

root.querySelector<HTMLFormElement>('[data-approval-form]')?.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget as HTMLFormElement;
  const data = new FormData(form);
  const feedback = root.querySelector<HTMLElement>('[data-approval-result]')!;
  void (async () => {
    try {
      await post('approvals', { title: data.get('title'), asset_id: assetSelect.value || null });
      form.reset();
      setResult(feedback, 'أُرسل الطلب للمراجعة.');
      await load();
    } catch (error) { setResult(feedback, (error as Error).message); }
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

const chatForm = root.querySelector<HTMLFormElement>('[data-secure-chat-form]');
chatForm?.addEventListener('submit', event => {
  event.preventDefault();
  const data = new FormData(chatForm);
  const feedback = root.querySelector<HTMLElement>('[data-secure-chat-result]')!;
  const submit = chatForm.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  submit.disabled = true;
  setResult(feedback, 'جارٍ فحص الرسالة وتنفيذ الطلب…');
  void post<{ decision: string; mode: string; reply: string; evidence_hash: string }>('secure-chat', {
    text: data.get('text'), mode: 'live', assessment_id: data.get('assessment_id'),
  })
    .then(result => {
      const source = result.mode === 'OLLAMA' ? 'Ollama' : 'قرار الحوكمة';
      setResult(feedback, `${source} · ${result.decision} · ${result.reply} · الدليل: ${result.evidence_hash}`);
      void load();
    })
    .catch(error => { setResult(feedback, error.message); })
    .finally(() => { submit.disabled = latest?.lifecycle?.can_write !== true; });
});

document.addEventListener('workspace-session-ended', () => {
  if (!configured) return;
  if (accessBadge) accessBadge.hidden = false;
  roleBadge.hidden = true;
  content.hidden = true;
  consentCard.hidden = true;
  setStatus('انتهت جلسة الدخول.');
});
if (auth) void load();
