import { exportEvidence, verifyEvidence } from '../demo/governance-evidence.mjs';
import { assetPurposes, assetTemplates, createGovernanceSession, SESSION_DURATION } from '../demo/governance.mjs';
import { decide } from '../demo/engine.mjs';

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const lab = get('governance-lab');
const status = get('governance-status');
const start = get<HTMLButtonElement>('governance-start');
const assetSelect = get<HTMLSelectElement>('governance-asset');
const reviewSelect = get<HTMLSelectElement>('review-source');
const consent = get<HTMLInputElement>('governance-consent');
const download = get<HTMLButtonElement>('governance-export');
const summaryDownload = get<HTMLButtonElement>('governance-summary-export');
const heroExport = get<HTMLButtonElement>('governance-hero-export');
const topReset = get<HTMLButtonElement>('governance-top-reset');
const breadcrumb = get('governance-breadcrumb');
const tamper = get<HTMLInputElement>('governance-tamper');
const overviewEvents = get('overview-events');
const overviewEventsEmpty = get('overview-events-empty');
const overviewOutput = get('overview-output');
const overviewOutputTitle = get('overview-output-title-copy');
const overviewOutputCopy = get('overview-output-copy');
const panels = [...lab.querySelectorAll<HTMLElement>('section.ag-view')];
const drawer = get<HTMLDetailsElement>('governance-drawer');
const mobile = matchMedia('(max-width: 48rem)');
const links = [...lab.querySelectorAll<HTMLAnchorElement>('nav a')];
const labels: Record<string, string> = {
  'asset.added': 'إضافة أصل', 'policy.changed': 'تغيير الحزمة', 'firewall.checked': 'فحص الطلب',
  'risk.assessed': 'تقييم المخاطر', 'evaluation.replayed': 'إعادة عرض التقييم', 'review.decided': 'قرار المراجعة', 'ledger.sample': 'دليل اصطناعي',
  ALLOW: 'مسموح في المحاكاة', BLOCK: 'محجوب في المحاكاة', REVIEW_REQUIRED: 'يتطلب مراجعة',
  WARN: 'تحذير محلي', REDACT: 'تنقيح محلي', ESCALATE: 'تصعيد للمراجعة',
  LOW: 'منخفض', MEDIUM: 'متوسط', HIGH: 'مرتفع', APPROVED: 'معتمد افتراضيًا',
  REJECTED: 'مرفوض افتراضيًا', RECORDED: 'مسجّل',
  privacy: 'حماية البيانات', supervision: 'الإشراف البشري',
};
const RISK_MAX = 9;
let session: ReturnType<typeof createGovernanceSession>;
let timer: number;
let selected = 1;
let correlation = '';
const cryptoAvailable = () => Boolean(globalThis.crypto?.subtle);
const CRYPTO_BLOCKED = 'BLOCKED · تعذّر إتمام العملية: WebCrypto غير متاح في هذا المتصفح؛ لا تُنشأ بصمة بديلة ولا تُقبل سلسلة غير محققة.';

function navigate(focus = false) {
  if (lab.hidden) return;
  const current = panels.find(panel => panel.id === location.hash.slice(1)) ?? panels[0];
  for (const panel of panels) panel.hidden = panel !== current;
  for (const link of links) {
    if (link.hash === '#' + current.id) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
  const view = labels[current.id] ?? current.querySelector('h2')?.textContent.replace(/^\d+\s*\/\s*/, '').trim();
  if (breadcrumb && view) breadcrumb.textContent = view;
  if (focus && mobile.matches) drawer.open = false;
  if (focus) current.querySelector('h2')?.focus();
}

function close(message: string, focus = false) {
  session.close();
  clearTimeout(timer);
  correlation = '';
  selected = 1;
  for (const id of ['governance-summary', 'governance-detail', 'governance-inventory', 'governance-evidence',
    'firewall-result', 'risk-result', 'replay-summary', 'replay-history', 'replay-findings', 'review-result', 'governance-asset', 'review-source', 'governance-kernel-result']) {
    get(id).replaceChildren();
  }
  // Metrics are text nodes, not children: clearing the list above never resets
  // them. Zero every derived counter before the next session can render.
  get('metric-assets').textContent = '0';
  get('metric-events').textContent = '0';
  get('metric-risks').textContent = `0/${RISK_MAX}`;
  get('metric-pending').textContent = '0';
  for (const id of ['step-risk', 'step-firewall', 'step-gate', 'step-chat', 'step-ledger']) {
    const step = get(id);
    step.classList.remove('done', 'blocked');
    get(`${id}-status`).textContent = '—';
  }
  overviewEvents.replaceChildren();
  overviewEventsEmpty.hidden = false;
  overviewOutputTitle.textContent = 'بانتظار نتائج المسار';
  overviewOutputCopy.textContent = 'ستظهر النتيجة هنا بعد تشغيل أول إجراء.';
  // Hide the ledger copy (and its empty state) before a new session; render()
  // reveals the empty state only when the new session really has no events.
  const empty = get('governance-evidence-empty');
  empty.hidden = true;
  empty.setAttribute('aria-hidden', 'true');
  for (const form of lab.querySelectorAll('form')) form.reset();
  tamper.checked = false;
  drawer.open = false;
  consent.checked = false;
  download.disabled = true;
  summaryDownload.disabled = true;
  heroExport.disabled = true;
  lab.hidden = true;
  lab.dispatchEvent(new Event('governance-session-ended'));
  start.hidden = false;
  status.textContent = message;
  if (focus) start.focus();
}

function read() {
  try {
    return session.read();
  } catch {
    if (!lab.hidden) close('انتهت مدة الجلسة ومُسحت البيانات.');
    return null;
  }
}

function list(id: string, entries: string[]) {
  get(id).replaceChildren(...entries.map(entry => {
    const item = document.createElement('li');
    item.textContent = entry;
    return item;
  }));
}

function setStep(id: string, value: string | null, state: 'done' | 'blocked' | '' = '') {
  const step = get(`step-${id}`);
  step.classList.toggle('done', state === 'done');
  step.classList.toggle('blocked', state === 'blocked');
  get(`step-${id}-status`).textContent = value ?? '—';
}

function renderOverview(state: ReturnType<ReturnType<typeof createGovernanceSession>['read']>, pendingCount: number) {
  const events = state.events;
  const last = (type: string) => events.findLast(item => item.type === type);
  const risk = last('risk.assessed');
  const check = last('firewall.checked');
  const review = last('review.decided');
  const ledgerCount = events.filter(item => item.type === 'ledger.sample').length;
  // The pipeline is derived from the same session events as every other panel;
  // it never keeps a badge after reset or after a new asset version.
  setStep('risk', risk ? `${risk.score}/${RISK_MAX} · ${labels[risk.result!]}` : null, risk ? 'done' : '');
  setStep('firewall', check ? `${check.result} · ${labels[check.result!]}` : null, check ? 'done' : '');
  setStep('gate', pendingCount ? `${pendingCount} معلّقة` : review ? `${review.result} · ${labels[review.result!]}` : null, review ? 'done' : '');
  setStep('chat', 'غير مُرسل', 'blocked');
  setStep('ledger', ledgerCount ? `${ledgerCount} أدلة` : null, ledgerCount ? 'done' : '');

  const recent = events.slice(-4).toReversed();
  overviewEvents.replaceChildren(...recent.map(item => {
    const row = document.createElement('li');
    const dot = document.createElement('span');
    dot.className = 'ag-eventdot';
    dot.setAttribute('aria-hidden', 'true');
    const copy = document.createElement('div');
    const title = document.createElement('b');
    title.textContent = labels[item.type] ?? item.type;
    const meta = document.createElement('small');
    meta.textContent = `#${item.id} · الأصل ${item.assetId} · النسخة ${item.version}`;
    copy.append(title, meta);
    const chip = document.createElement('span');
    chip.className = 'ag-chip';
    chip.textContent = item.result ? labels[item.result] ?? item.result : 'مسجّل';
    row.append(dot, copy, chip);
    return row;
  }));
  overviewEventsEmpty.hidden = recent.length > 0;

  if (!events.length) {
    overviewOutputTitle.textContent = 'بانتظار نتائج المسار';
    overviewOutputCopy.textContent = 'ستظهر النتيجة هنا بعد تشغيل أول إجراء.';
  } else {
    const parts = [
      check ? `الفحص ${check.result} (${labels[check.result!]})` : null,
      risk ? `المخاطر ${risk.score}/${RISK_MAX} (${labels[risk.result!]})` : null,
      review ? `القرار ${review.result} (${labels[review.result!]})` : null,
      ledgerCount ? `${ledgerCount} أدلة محلية` : null,
    ].filter(Boolean);
    overviewOutputTitle.textContent = 'ملخص أحدث تشغيل';
    overviewOutputCopy.textContent = parts.length ? parts.join(' · ') : 'الأحداث محفوظة؛ لا نتيجة قابلة للتلخيص بعد.';
  }
}

function render() {
  const state = read();
  if (!state) return;
  const asset = state.assets.find(item => item.id === selected)!;
  const events = state.events.filter(item => item.assetId === selected);
  const current = events.filter(item => item.version === asset.version);
  const pending = current.filter(item =>
    ['REVIEW_REQUIRED', 'HIGH'].includes(item.result ?? '') &&
    !state.reviews.some(review => review.sourceId === item.id));
  const last = (type: string) => current.findLast(item => item.type === type);
  const name = (template: string) => assetTemplates[template as keyof typeof assetTemplates];
  const previousSource = reviewSelect.value;
  assetSelect.replaceChildren(...state.assets.map(item => new Option(`#${item.id} · ${name(item.template)}`, String(item.id))));
  assetSelect.value = String(selected);
  reviewSelect.replaceChildren(new Option('مراجعة مستقلة', ''),
    ...pending.map(item => new Option(`#${item.id} · ${labels[item.type]}`, String(item.id))));
  if ([...reviewSelect.options].some(option => option.value === previousSource)) reviewSelect.value = previousSource;
  get<HTMLSelectElement>('policy-pack').value = asset.pack;
  get('governance-summary').textContent = `الأصول ${state.assets.length} · أحداث الجلسة ${state.events.length} · الإحالات المفتوحة للأصل المحدد ${pending.length}`;
  get('metric-assets').textContent = String(state.assets.length);
  get('metric-events').textContent = String(state.events.length);
  get('metric-risks').textContent = `${last('risk.assessed')?.score ?? 0}/${RISK_MAX}`;
  get('metric-pending').textContent = String(pending.length);
  get('governance-detail').textContent = `${name(asset.template)} · النسخة ${asset.version} · ${labels[asset.pack]}. ${assetPurposes[asset.template as keyof typeof assetPurposes]}`;
  list('governance-inventory', state.assets.map(item => `#${item.id} · ${name(item.template)} · النسخة ${item.version}`));
  const check = last('firewall.checked');
  const risk = last('risk.assessed');
  const review = last('review.decided');
  const replays = events.filter(item => item.type === 'evaluation.replayed');
  const replay = last('evaluation.replayed');
  const date = new Intl.DateTimeFormat('ar-SA', {
    calendar: 'gregory', dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh',
  });
  get('replay-summary').textContent = replay
    ? `أحدث تشغيل لهذه النسخة #${replay.id} · ${replay.evidence.version} · التقرير الكامل ضمن تنزيل الجلسة.`
    : 'لا توجد تشغيلات محفوظة لهذه النسخة.';
  list('replay-history', replays.toReversed().map(item =>
    `#${item.id} · ${date.format(item.at)} · نسخة الأصل ${item.version} · ${labels[item.policyPack]}${item.version !== asset.version ? ' · نسخة سابقة' : ''}${item.previousRunId ? ' · التشغيل السابق #' + item.previousRunId : ''}`));
  list('replay-findings', (replay?.evidence.findings ?? []).map((finding: any) =>
    `${finding.action} · المالك ${finding.owner} · المهلة ${date.format(new Date(finding.dueAt))} · الدليل ${finding.evidence.join('، ')}`));
  const checkReview = state.reviews.find(item => item.sourceId === check?.id);
  const checkDecision = current.find(item => item.id === checkReview?.eventId)?.result;
  get('firewall-result').textContent = check ? `آخر فحص #${check.id} · ${check.result} · ${labels[check.result!]}${checkDecision ? ' · القرار ' + checkDecision + ' · ' + labels[checkDecision] : ''}` : 'لا يوجد فحص لهذه النسخة.';
  get('risk-result').textContent = risk
    ? `آخر تقييم #${risk.id} · ${risk.likelihood} × ${risk.impact} = ${risk.score}/${RISK_MAX} · ${risk.result} · ${labels[risk.result!]} · ${risk.method ?? 'draft-likelihood-impact-v1'} (3×3 مسودة غير معتمدة)`
    : 'لا يوجد تقييم لهذه النسخة.';
  get('review-result').textContent = review ? `آخر قرار #${review.id} · ${review.result} · ${labels[review.result!]}` : 'لا يوجد قرار لهذه النسخة.';
  const empty = get('governance-evidence-empty');
  empty.hidden = events.length > 0;
  empty.setAttribute('aria-hidden', String(events.length > 0));
  list('governance-evidence', events.map(item => {
    const result = item.result ? ` · ${labels[item.result]}` : '';
    const reference = item.sourceId ? ` · مرجع #${item.sourceId}` : '';
    return `#${item.id} · ${labels[item.type]} · النسخة ${item.version}${result}${reference}`;
  }));
  renderOverview(state, pending.length);
}

function begin() {
  selected = 1;
  correlation = cryptoAvailable() ? globalThis.crypto.randomUUID?.() ?? '' : '';
  session = createGovernanceSession();
  lab.hidden = false;
  drawer.open = !mobile.matches;
  start.hidden = true;
  timer = window.setTimeout(() => close('انتهت مدة الجلسة ومُسحت البيانات.'), SESSION_DURATION);
  render();
  navigate();
  if (!cryptoAvailable()) status.textContent = 'البصمات والتحقق معطّلان: WebCrypto غير متاح؛ التنزيل والتحقق سيفشلان بصورة صريحة.';
}

// Only session-scoped demo forms carry data-action. The live run console and the
// kernel example own their handlers; a shared submit listener must not treat
// them as session actions (that produced a misleading "outside the lab" error).
for (const form of lab.querySelectorAll<HTMLFormElement>('form[data-action]')) {
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!read()) return;
    const values = new FormData(form);
    const type = form.dataset.action;
    try {
      ({ assetId: selected } = session.act({
        type, assetId: selected, template: values.get('template'), pack: values.get('pack'),
        sample: values.get('sample'), likelihood: Number(values.get('likelihood')), impact: Number(values.get('impact')),
        sourceId: values.get('source') ? Number(values.get('source')) : null, decision: values.get('decision'),
      }));
      render();
      const lastEvent = session.read().events.at(-1)!;
      status.textContent = `سُجّل ${labels[lastEvent.type]} #${lastEvent.id}${lastEvent.result ? ' · ' + labels[lastEvent.result] : ''}.`;
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'تعذرت العملية.';
    }
  });
}

get<HTMLFormElement>('governance-kernel-form').addEventListener('submit', event => {
  event.preventDefault();
  try {
    const result = decide('kernel', get<HTMLSelectElement>('governance-kernel-role').value);
    get('governance-kernel-result').textContent = `${result.decision} · ${result.explanation}`;
  } catch {
    get('governance-kernel-result').textContent = 'تعذر تقييم المثال المحلي.';
  }
});

for (const link of links) {
  link.addEventListener('click', () => { if (link.hash === location.hash) navigate(true); });
}
drawer.addEventListener('keydown', event => {
  if (event.key === 'Escape' && mobile.matches && drawer.open) {
    drawer.open = false;
    drawer.querySelector('summary')?.focus();
  }
});
mobile.addEventListener('change', () => { drawer.open = !mobile.matches; });
assetSelect.addEventListener('change', () => { selected = Number(assetSelect.value); render(); });
window.addEventListener('hashchange', () => { if (read()) navigate(true); });
window.addEventListener('pagehide', () => close('مُسحت الجلسة عند مغادرة الصفحة.'));
document.addEventListener('visibilitychange', () => { if (!document.hidden) read(); });
start.addEventListener('click', () => {
  begin();
  status.textContent = cryptoAvailable()
    ? 'بدأت جلسة جديدة.'
    : 'بدأت جلسة جديدة. البصمات والتحقق معطّلان: WebCrypto غير متاح.';
  navigate(true);
});
get('governance-clear').addEventListener('click', () => close('مُسحت الجلسة من هذه الصفحة.', true));
topReset.addEventListener('click', () => {
  begin();
  status.textContent = 'أُعيد ضبط الجلسة وبدأت جلسة جديدة.';
  navigate();
});
consent.addEventListener('change', () => {
  download.disabled = !consent.checked;
  summaryDownload.disabled = !consent.checked;
  heroExport.disabled = !consent.checked;
});
heroExport.addEventListener('click', () => {
  if (!read()) return;
  if (!consent.checked) {
    status.textContent = 'وافق على حفظ نسخة على جهازك أولًا لتفعيل التصدير.';
    consent.focus();
    return;
  }
  download.click();
});
summaryDownload.addEventListener('click', () => {
  if (!read() || !consent.checked) return;
  const lines = ['ملخص محاكاة حوكمة ببيانات اصطناعية', ...['firewall-result', 'risk-result', 'review-result'].map(id => get(id).textContent)];
  saveLocally(lines.join('\n'), 'text/plain;charset=utf-8', 'brightai-governance-summary.txt');
});
download.addEventListener('click', async () => {
  const state = read();
  if (!state || !consent.checked) return;
  if (!cryptoAvailable()) { status.textContent = CRYPTO_BLOCKED; return; }
  try {
    const bundle = await exportEvidence(state, correlation);
    if (!read()) return;
    saveLocally(JSON.stringify(bundle, null, 2), 'application/json', 'brightai-governance-demo.json');
    status.textContent = 'نُزّلت سلسلة محلية غير موقّعة؛ لا تثبت هوية المصدر.';
  } catch { status.textContent = CRYPTO_BLOCKED; }
});
get('governance-verify').addEventListener('click', async () => {
  const state = read();
  if (!state) return;
  if (!cryptoAvailable()) { status.textContent = CRYPTO_BLOCKED; return; }
  try {
    const bundle = await exportEvidence(state, correlation);
    if (!read()) return;
    if (tamper.checked) {
      // Local tamper simulation: mutate the copy under verification, never the
      // saved session. Verification must fail closed and report the mismatch.
      const altered = structuredClone(bundle);
      if (altered.state.events.length) altered.state.events[0].result = 'TAMPERED';
      else altered.manifest.eventCount += 1;
      const intact = await verifyEvidence(bundle);
      const detected = await verifyEvidence(altered);
      status.textContent = intact && !detected
        ? 'FAILED · كُشف العبث في النسخة المعدّلة؛ السلسلة الأصلية متسقة، ولم يُعتمد أي بديل.'
        : 'FAILED · تعذّر كشف العبث؛ لا تُقبل السلسلة ولا تُعرض كصحيحة.';
      tamper.checked = false;
      return;
    }
    const valid = await verifyEvidence(bundle);
    if (read()) status.textContent = valid ? 'النسخة المُنشأة الآن متسقة وغير موقّعة؛ لا تثبت السجل السابق أو هوية المصدر.' : 'FAILED · النسخة المُنشأة الآن غير متسقة؛ لم يُعتمد أي بديل.';
  } catch { status.textContent = CRYPTO_BLOCKED; }
});

function saveLocally(content: string, type: string, filename: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

begin();
