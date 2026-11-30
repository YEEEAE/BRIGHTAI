const form = document.querySelector<HTMLFormElement>('#governance-live-form');
const input = document.querySelector<HTMLInputElement>('#governance-live-id');
const status = document.querySelector<HTMLElement>('#governance-live-status');
const result = document.querySelector<HTMLElement>('#governance-live-result');
const button = form?.querySelector<HTMLButtonElement>('button[type=submit]');

if (form && input && status && result && button) {
  let generation = 0;
  const clear = () => {
    result.replaceChildren();
    result.hidden = true;
  };
  const reset = () => {
    generation++;
    clear();
    status.textContent = '';
    form.reset();
    button.disabled = false;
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
    clear();
    status.textContent = '';
    button.disabled = false;
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    const runId = input.value.trim();
    clear();
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(runId)) {
      status.textContent = 'أدخل معرّف تشغيل صالحًا.';
      input.focus();
      return;
    }
    const selected = ++generation;
    button.disabled = true;
    status.textContent = 'جارٍ جلب الحالة من الخادم…';
    try {
      const { appFetch, createWorkspaceAuth } = await import('./workspace-context');
      const response = await appFetch(createWorkspaceAuth(), `/app/api/agents/runs/${runId}/`);
      if (!response.ok) {
        if (response.status === 403 || response.status === 404) {
          if (selected === generation) status.textContent = 'التشغيل غير متاح في مساحة العمل الحالية.';
          return;
        }
        throw Object.assign(new Error(), { unauthorized: response.status === 401 });
      }
      const run = await response.json();
      if (selected !== generation) return;
      if (run?.run_id?.toLowerCase() !== runId.toLowerCase() || typeof run.status !== 'string' ||
          typeof run.agent_key !== 'string' || typeof run.policy_version !== 'string' ||
          !Number.isSafeInteger(run.steps) || run.steps < 0) throw new Error();
      const fields = [
        ['الحالة', run.status], ['الوكيل', run.agent_key], ['إصدار السياسة', run.policy_version],
        ['وقت الإنشاء (UTC)', run.created_at], ['عدد الخطوات المسجلة', String(run.steps)],
        ['مرجع الارتباط', run.correlation_id],
      ];
      for (const [label, value] of fields) {
        if (typeof value !== 'string' || !value) continue;
        const term = document.createElement('dt');
        const detail = document.createElement('dd');
        term.textContent = label;
        detail.dir = 'ltr';
        detail.textContent = value;
        result.append(term, detail);
      }
      result.hidden = false;
      status.textContent = 'تم جلب حالة التشغيل.';
    } catch (error) {
      if (selected !== generation) return;
      status.textContent = (error as { unauthorized?: boolean })?.unauthorized
        ? 'سجّل الدخول في مساحة العمل أولًا.'
        : 'تعذر جلب الحالة من الخادم. حاول مرة ثانية.';
    } finally {
      if (selected === generation) button.disabled = false;
    }
  });
}
