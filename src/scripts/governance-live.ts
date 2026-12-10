export {};
// Live Governance read path. This module only performs same-origin GET reads of
// an authorized agent run through appFetch (session + workspace re-authorization
// happen server-side). It never creates, mutates or retries a run, never sends a
// credential anywhere else, and never fabricates a value: a field the server did
// not return is rendered as SKIPPED/غير متاح, never as COMPLETED.
const form = document.querySelector<HTMLFormElement>('#governance-live-form');
const input = document.querySelector<HTMLInputElement>('#governance-live-id');
const status = document.querySelector<HTMLElement>('#governance-live-status');
const result = document.querySelector<HTMLElement>('#governance-live-result');
const button = form?.querySelector<HTMLButtonElement>('button[type=submit]');

const RUN_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const TERMINAL = new Set(['COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED']);
const APPROVAL_KINDS = new Set(['HUMAN_GATE', 'POLICY', 'RESULT']);
const RUN_TONE: Record<string, string> = {
  COMPLETED: 'done', RUNNING: 'active', QUEUED: 'active', PAUSED: 'pending',
  FAILED: 'bad', EXPIRED: 'bad', CANCELLED: 'muted',
};
const RUN_LABEL: Record<string, string> = {
  COMPLETED: 'مكتمل', RUNNING: 'قيد التشغيل', QUEUED: 'في الانتظار', PAUSED: 'موقوف بانتظار قرار',
  FAILED: 'فاشل', EXPIRED: 'منتهي الصلاحية', CANCELLED: 'ملغى',
};
const STEP_LABEL: Record<string, string> = {
  PLAN: 'خطة', TOOL: 'أداة', POLICY: 'سياسة', HUMAN_GATE: 'بوابة بشرية', RESULT: 'نتيجة',
};
const OUTBOX_LABEL: Record<string, string> = {
  PENDING: 'بالانتظار', DISPATCHED: 'مُسلَّم', FAILED: 'فشل التسليم', DEAD: 'ميت', SKIPPED: 'SKIPPED',
};

type Row = readonly [string, string, string?];
const text = (value: unknown): string | null => typeof value === 'string' && value.trim() ? value : null;
const int = (value: unknown): number | null => Number.isSafeInteger(value) && (value as number) >= 0 ? value as number : null;
const num = (value: number | null) => value === null ? 'SKIPPED' : new Intl.NumberFormat('en-US').format(value);
const ms = (value: number | null) => value === null ? 'SKIPPED' : `${new Intl.NumberFormat('en-US').format(value)} ms`;
const stamp = (value: string | null) => {
  if (!value) return 'SKIPPED';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString().replace('.000Z', 'Z') : 'غير صالح';
};
const skipped = (reason: string) => `SKIPPED · ${reason}`;

if (form && input && status && result && button) {
  let generation = 0;
  let controller: AbortController | null = null;

  const clear = () => {
    result.replaceChildren();
    result.hidden = true;
  };
  const reset = () => {
    generation++;
    controller?.abort();
    controller = null;
    clear();
    status.textContent = '';
    status.removeAttribute('data-tone');
    input.removeAttribute('aria-invalid');
    form.reset();
    button.disabled = false;
    button.removeAttribute('aria-busy');
  };
  const fail = (message: string, invalid = false) => {
    clear();
    status.textContent = message;
    status.setAttribute('data-tone', 'bad');
    if (invalid) {
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    }
  };

  document.querySelector('#governance-lab')?.addEventListener('governance-session-ended', reset);
  document.addEventListener('workspace-session-ended', () => {
    reset();
    if (location.hash === '#live-governance') status.textContent = 'سجّل الدخول في مساحة العمل أولًا.';
  });
  window.addEventListener('pagehide', reset);
  window.addEventListener('hashchange', () => {
    if (location.hash !== '#live-governance') reset();
  });
  input.addEventListener('input', () => {
    generation++;
    controller?.abort();
    controller = null;
    clear();
    status.textContent = '';
    status.removeAttribute('data-tone');
    input.removeAttribute('aria-invalid');
    button.disabled = false;
    button.removeAttribute('aria-busy');
  });

  const block = (title: string, rows: Row[], note?: string) => {
    const section = document.createElement('section');
    section.className = 'ag-live-block';
    const heading = document.createElement('h3');
    heading.textContent = title;
    section.append(heading);
    if (rows.length) {
      const list = document.createElement('dl');
      for (const [label, value, tone] of rows) {
        const term = document.createElement('dt');
        const detail = document.createElement('dd');
        term.textContent = label;
        detail.dir = 'ltr';
        detail.textContent = value;
        if (tone) detail.dataset.tone = tone;
        list.append(term, detail);
      }
      section.append(list);
    } else {
      const empty = document.createElement('p');
      empty.className = 'ag-live-empty';
      empty.textContent = skipped('لا بيانات من الخادم');
      section.append(empty);
    }
    if (note) {
      const caption = document.createElement('p');
      caption.className = 'ag-caption';
      caption.textContent = note;
      section.append(caption);
    }
    return section;
  };

  const render = (run: Record<string, unknown>) => {
    const runId = text(run.run_id)!;
    const runStatus = text(run.status) ?? 'UNKNOWN';
    const usage = run.usage && typeof run.usage === 'object' ? run.usage as Record<string, unknown> : null;
    const attempts = Array.isArray(run.provider_attempts) ? run.provider_attempts.filter(
      (item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object') : [];
    const stepsDetail = Array.isArray(run.steps_detail) ? run.steps_detail.filter(
      (item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object') : [];
    const outbox = Array.isArray(run.outbox) ? run.outbox.filter(
      (item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object') : [];
    const terminals = attempts.filter(attempt => text(attempt.status) && ['COMPLETED', 'FAILED', 'UNCERTAIN'].includes(text(attempt.status)!));
    const models = [...new Set(attempts.map(attempt => text(attempt.model)).filter(Boolean))] as string[];
    const providers = [...new Set(attempts.map(attempt => text(attempt.provider)).filter(Boolean))] as string[];
    const approvalRows = stepsDetail.filter(step => APPROVAL_KINDS.has(text(step.kind) ?? ''));
    const humanGates = stepsDetail.filter(step => text(step.kind) === 'HUMAN_GATE');
    const decided = humanGates.filter(step => {
      const kindStatus = text(step.status);
      return kindStatus === 'DONE' || kindStatus === 'FAILED';
    });
    const totalTokens = int(usage?.total);
    const providerCalls = int(usage?.provider_calls);
    const elapsed = int(run.elapsed_ms);

    clear();
    result.hidden = false;

    const identityRows: Row[] = [
      ['الحالة', `${runStatus}${RUN_LABEL[runStatus] ? ` · ${RUN_LABEL[runStatus]}` : ''}`, RUN_TONE[runStatus] ?? 'muted'],
      ['معرّف التشغيل', runId],
      ['الوكيل', text(run.agent_key) ?? 'SKIPPED'],
      ['إصدار الوكيل', text(run.agent_version) ?? 'SKIPPED'],
      ['إصدار السياسة', text(run.policy_version) ?? 'SKIPPED'],
      ['مرجع الارتباط', text(run.correlation_id) ?? 'SKIPPED'],
      ['أُنشئ (UTC)', stamp(text(run.created_at))],
      ['ينتهي (UTC)', stamp(text(run.expires_at))],
    ];
    if (run.handoff && typeof run.handoff === 'object') identityRows.push(['تسليم بين وكلاء', 'موجود', 'pending']);

    const executionRows: Row[] = [
      ['المزوّد', providers.length ? providers.join(', ') : skipped('لا محاولة مزوّد مسجلة')],
      ['النموذج', models.length ? models.join(', ') : skipped('لا نموذج مسجّل لهذا التشغيل')],
      ['زمن التشغيل المنقضي', ms(elapsed)],
      [
        'زمن استجابة المزوّد',
        terminals.length
          ? terminals.map(attempt => ms(int(attempt.latency_ms))).join(' · ')
          : skipped('لا محاولة مكتملة أو فاشلة'),
      ],
      ['الرموز (إدخال / إخراج / إجمالي)', usage
        ? `${num(int(usage.input))} / ${num(int(usage.output))} / ${num(totalTokens)}`
        : skipped('لا حقول استخدام')],
      ['نداءات المزوّد', num(providerCalls)],
      ['محاولات المزوّد', attempts.length ? `${attempts.length} · ${terminals.length} منتهية` : skipped('لا محاولات')],
      ['الخطوات / الأدوات', `${num(int(run.steps))} / ${num(int(run.tools))}`],
    ];
    if (runStatus === 'PAUSED' && decided.length === 0) {
      executionRows.push(['حالة التنفيذ', 'موقوف قبل أثر خارجي؛ لا يُعدّ مكتملًا', 'pending']);
    }
    if (TERMINAL.has(runStatus) && attempts.length === 0) {
      executionRows.push(['تنفيذ المزوّد', skipped('لم يُستدعَ مزوّد في هذا التشغيل')]);
    }

    const decisionRows: Row[] = approvalRows.length
      ? approvalRows.map(step => {
        const kindStatus = text(step.status) ?? 'UNKNOWN';
        const kind = text(step.kind) ?? 'UNKNOWN';
        const label = `#${int(step.step_no) ?? '-'} · ${STEP_LABEL[kind] ?? kind}`;
        const tone = kindStatus === 'DONE' ? 'done' : kindStatus === 'FAILED' ? 'bad' : 'pending';
        return [label, `${kindStatus} · ${text(step.summary) ?? '—'}`, tone] as Row;
      })
      : [];
    const approvalRowsOut: Row[] = humanGates.length
      ? humanGates.map(step => {
        const kindStatus = text(step.status) ?? 'UNKNOWN';
        return [`موافقة #${int(step.step_no) ?? '-'}`, kindStatus === 'DONE'
          ? 'APPROVED · قرار بشري مسجّل'
          : kindStatus === 'FAILED' ? 'REJECTED · رفض مسجّل'
            : 'PENDING · بانتظار قرار', kindStatus === 'DONE' ? 'done' : kindStatus === 'FAILED' ? 'bad' : 'pending'] as Row;
      })
      : [['الموافقة البشرية', skipped('لم تُطلب بوابة بشرية لهذا التشغيل'), 'muted']];

    const evidenceRows: Row[] = outbox.length
      ? outbox.map(event => {
        const eventStatus = text(event.status) ?? 'UNKNOWN';
        return [
          text(event.event_type) ?? 'حدث',
          `${eventStatus}${OUTBOX_LABEL[eventStatus] ? ` · ${OUTBOX_LABEL[eventStatus]}` : ''} · محاولات ${num(int(event.attempts))}`,
          eventStatus === 'DISPATCHED' ? 'done' : eventStatus === 'FAILED' || eventStatus === 'DEAD' ? 'bad' : 'pending',
        ] as Row;
      })
      : [['أحداث الأدلة', skipped('لا حدث outbox لهذا التشغيل'), 'muted']];

    const summary = document.createElement('p');
    summary.className = 'ag-live-summary';
    summary.dir = 'rtl';
    summary.textContent = `${RUN_LABEL[runStatus] ?? runStatus} · ${text(run.agent_key) ?? 'وكيل غير معروف'} · ${models.length ? models.join(', ') : 'النموذج SKIPPED'} · ${totalTokens === null ? 'الرموز SKIPPED' : `${num(totalTokens)} رمز`}`;

    const host = document.createElement('div');
    host.append(
      summary,
      block('هوية التشغيل', identityRows),
      block('الاستدعاء والاستهلاك', executionRows, 'زمن التشغيل من الخادم؛ زمن المزوّد يُحسب من بداية المحاولة إلى تسويتها. القيم الغائبة تظهر SKIPPED ولا تُقدّر.'),
      block('القرار والاعتماد', decisionRows, 'الحالات مأخوذة من خطوات التشغيل المسجّلة؛ لا تحويل لـSKIPPED إلى COMPLETED.'),
      block('الموافقة البشرية', approvalRowsOut),
      block('أدلة التسليم (outbox)', evidenceRows, 'معرّفات أحداث التسليم لا تُثبت محتوى أو هوية خارجية؛ سلسلة Ledger تُقرأ من مساحة عملها.'),
    );
    result.append(host);
    status.removeAttribute('data-tone');
    status.textContent = `${RUN_LABEL[runStatus] ?? 'حالة تشغيل'} · حُدِّث من الخادم.`;
  };

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    const runId = input.value.trim();
    clear();
    status.removeAttribute('data-tone');
    if (!RUN_ID.test(runId)) {
      fail('أدخل معرّف تشغيل صالحًا (UUID).', true);
      return;
    }
    const selected = ++generation;
    controller?.abort();
    controller = new AbortController();
    input.removeAttribute('aria-invalid');
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    status.textContent = 'جارٍ جلب الحالة من الخادم…';
    try {
      const { appFetch, createWorkspaceAuth } = await import('./workspace-context');
      const response = await appFetch(createWorkspaceAuth(), `/app/api/agents/runs/${runId}/`, { signal: controller.signal });
      if (selected !== generation) return;
      if (!response.ok) {
        if (response.status === 403 || response.status === 404) {
          fail('التشغيل غير متاح في مساحة العمل الحالية.');
          return;
        }
        if (response.status === 400) {
          fail('المعرّف غير مقبول من الخادم.', true);
          return;
        }
        if (response.status === 401) {
          fail('سجّل الدخول في مساحة العمل أولًا.');
          return;
        }
        if (response.status === 429) {
          fail('تجاوزت حد الطلبات. انتظر قليلًا ثم أعد المحاولة.');
          return;
        }
        fail('الخادم غير جاهز الآن. أعد المحاولة عندما تعود التبعية.');
        return;
      }
      const run = await response.json() as Record<string, unknown>;
      if (selected !== generation) return;
      if (!run || typeof run !== 'object' || text(run.run_id)?.toLowerCase() !== runId.toLowerCase()
        || !text(run.status) || !text(run.agent_key) || !text(run.policy_version)
        || int(run.steps) === null
        // Older servers may omit the delivery/telemetry arrays; that is rendered
        // as SKIPPED, but a non-array value means the contract is broken.
        || (run.outbox !== undefined && !Array.isArray(run.outbox))) {
        fail('استجابة الخادم لا تطابق عقد التشغيل؛ لم يُعرض أي حقل.');
        return;
      }
      render(run);
    } catch (error) {
      if (selected !== generation) return;
      if ((error as { name?: string })?.name === 'AbortError') return;
      fail((error as { unauthorized?: boolean })?.unauthorized
        ? 'سجّل الدخول في مساحة العمل أولًا.'
        : 'تعذر جلب الحالة من الخادم. تحقق من الشبكة وحاول مرة ثانية.');
    } finally {
      if (selected === generation) {
        button.disabled = false;
        button.removeAttribute('aria-busy');
        controller = null;
      }
    }
  });
}
