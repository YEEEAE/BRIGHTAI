import { firewallCheckLink } from '../features/governance-lab/shared/contextual-navigation';
import type { FirewallAction, Scenario } from '../features/governance-lab/firewall/types';

type InspectionUpdate = {
  scenario: Scenario;
  requestId: string;
  phase: 'pending' | 'result' | 'error';
  action?: FirewallAction;
  checkId?: string;
};

for (const root of document.querySelectorAll<HTMLElement>('[data-governance-stories]')) {
  const workspace = root.closest<HTMLElement>('[data-lab-workspace]');
  const firewall = workspace?.querySelector<HTMLElement>('#firewall');

  for (const story of root.querySelectorAll<HTMLDetailsElement>('[data-governance-scenario]')) {
    const get = <T extends HTMLElement>(selector: string) => story.querySelector<T>(selector)!;
    const steps = [...story.querySelectorAll<HTMLElement>('[data-story-step]')];
    const start = get<HTMLButtonElement>('[data-story-start]');
    const back = get<HTMLButtonElement>('[data-story-back]');
    const next = get<HTMLButtonElement>('[data-story-next]');
    const skip = story.querySelector<HTMLButtonElement>('[data-story-skip]');
    const progress = get('[data-story-progress]');
    const status = get('[data-story-status]');
    const transfer = story.querySelector<HTMLButtonElement>('[data-story-transfer]');
    const result = story.querySelector<HTMLAnchorElement>('[data-story-firewall-result]');
    let step = 0;
    let requestId: string | undefined;
    let staged = false;
    let verified = false;
    let message = '';
    const example = () => story.querySelector<HTMLInputElement>('input[type=radio]:checked')?.value;

    function render(focus = false) {
      steps.forEach((panel, index) => { panel.hidden = index !== step; });
      back.disabled = step === 0;
      next.hidden = step === steps.length - 1;
      next.disabled = Boolean(transfer && step === 1 && !verified);
      if (result) result.hidden = !verified;
      if (skip) skip.hidden = step !== 1;
      status.textContent = `المرحلة ${step + 1} من ${steps.length}${message ? ` · ${message}` : ''}`;
      if (focus) steps[step].focus();
    }

    function reset() {
      step = 0;
      staged = false;
      verified = false;
      result?.removeAttribute('href');
      requestId = undefined;
      message = '';
      render();
    }

    start.hidden = false;
    start.addEventListener('click', () => {
      progress.hidden = false;
      start.hidden = true;
      render(true);
    });
    back.addEventListener('click', () => { step -= 1; render(true); });
    next.addEventListener('click', () => {
      if (workspace && !transfer && step === 1) {
        const observation = observeWorkspace();
        message = observation.message;
        if (!observation.available) { render(); return; }
      }
      step += 1;
      render(true);
    });
    skip?.addEventListener('click', () => {
      step = steps.length - 1;
      message = 'تخطيت الإجراء في هذه الجولة.';
      render(true);
    });
    get('[data-story-reset]').addEventListener('click', () => { reset(); render(true); });
    get('[data-story-exit]').addEventListener('click', () => {
      reset();
      story.open = false;
      progress.hidden = true;
      start.hidden = false;
      get('summary').focus();
    });

    story.addEventListener('change', () => {
      for (const branch of story.querySelectorAll<HTMLElement>('[data-story-branch]')) {
        branch.hidden = branch.dataset.storyBranch !== example();
      }
      staged = false;
      verified = false;
      result?.removeAttribute('href');
      requestId = undefined;
      message = '';
      render();
    });

    function observeWorkspace() {
      const visible = (selector: string) => {
        const element = workspace?.querySelector<HTMLElement>(selector);
        return element?.getClientRects().length ? element : undefined;
      };
      if (workspace?.hidden) return { available: false, message: 'مساحة العمل غير متاحة.' };

      switch (story.dataset.governanceScenario) {
        case 'risk-assessment': {
          const comparison = visible('[data-sim-results]:not([hidden]) [data-sim-comparison] table');
          const state = visible('[data-sim-status]')?.dataset.presentationState;
          return comparison && state === 'ready'
            ? { available: true, message: 'نتيجة المحاكاة الحتمية متاحة في جدول المقارنة.' }
            : { available: false, message: 'اختر تقييمًا وشغّل محاكاة للمعاملات الحالية أولًا.' };
        }
        case 'human-review':
          return visible('[data-hg-level-view="4"]:not([hidden])') && visible('[data-hg-case-id]')
            ? { available: true, message: 'التدقيق التقني مفتوح للطلب المعروض.' }
            : { available: false, message: 'افتح التدقيق التقني لطلب مراجعة متاح.' };
        case 'event-investigation':
        case 'decision-trace': {
          const event = visible('[data-ledger-context-body][data-event-id] .ledger-context__identity strong');
          const type = event?.closest<HTMLElement>('[data-ledger-context-body]')?.dataset.eventType;
          if (event && (story.dataset.governanceScenario !== 'decision-trace' || type === 'approval.decided')) {
            return { available: true, message: `نوع الحدث المسجل: ${event.textContent}` };
          }
          return { available: false, message: 'اختر حدثًا مناسبًا من السجل لعرض سياقه المصرح به.' };
        }
        case 'governed-chat':
          return visible('.sc-msg--assistant .sc-structured')
            ? { available: true, message: 'المحادثة الحالية تعرض ردًا استشاريًا منظمًا.' }
            : { available: false, message: 'أكمل رحلة التأكيد وافتح الرد المنظم داخل المحادثة الحالية.' };
        case 'enterprise-use':
          return visible('[data-kernel-map] [aria-pressed="true"]')
            ? { available: true, message: 'المخطط يعرض علاقة المنتج المحدد. راجع بطاقة المنتج لمعرفة إتاحته لمساحتك.' }
            : { available: false, message: 'افتح مخطط العلاقات واختر منتجًا.' };
        default:
          return { available: false, message: 'لم تظهر نتيجة متاحة.' };
      }
    }

    function showControl(control: HTMLElement | null | undefined, unavailable: string) {
      if (control?.getClientRects().length && !control.matches(':disabled')) {
        control.focus();
        control.click();
      } else {
        message = unavailable;
        render();
      }
    }

    story.querySelector('[data-story-risk]')?.addEventListener('click', () => {
      const control = workspace?.querySelector<HTMLButtonElement>('[data-sim-toggle]');
      if (control?.getAttribute('aria-expanded') === 'true') {
        workspace?.querySelector<HTMLSelectElement>('[data-sim-form] select')?.focus();
      } else {
        showControl(control, 'اختر تقييمًا متاحًا أولًا.');
      }
    });
    for (const control of story.querySelectorAll<HTMLButtonElement>('[data-story-review]')) {
      control.addEventListener('click', () => {
        const level = workspace?.querySelector<HTMLButtonElement>(
          `[data-hg-level-btn="${control.dataset.storyReview}"]`,
        );
        showControl(level, 'اختر طلب مراجعة متاحًا أولًا.');
      });
    }
    story.querySelector('[data-story-decisions]')?.addEventListener('click', () => {
      const filter = workspace?.querySelector<HTMLSelectElement>('[data-ledger-type]');
      if (filter && [...filter.options].some(option => option.value === 'approval.decided')) {
        filter.value = 'approval.decided';
        filter.dispatchEvent(new Event('change', { bubbles: true }));
        filter.focus();
      } else {
        message = 'لا توجد قرارات مراجعة متاحة في الأحداث المحمّلة.';
        render();
      }
    });

    transfer?.addEventListener('click', () => {
      const preset = [...(firewall?.querySelectorAll<HTMLButtonElement>('button[data-scenario]') ?? [])]
        .find(button => button.dataset.scenario === example());
      const editor = firewall?.querySelector<HTMLTextAreaElement>('#check-text');
      if (!preset || preset.disabled || !editor || editor.readOnly || workspace?.hidden) {
        message = 'المحرر غير متاح الآن. تحقق من حالة المساحة أو انتظر اكتمال الفحص.';
        render();
        return;
      }

      preset.click();
      staged = true;
      verified = false;
      result?.removeAttribute('href');
      requestId = undefined;
      message = 'نُقل المثال إلى المحرر. نفّذ الفحص من أداة المنتج.';
      render();
      editor.focus();
    });

    firewall?.addEventListener('governance:inspection', event => {
      const update = (event as CustomEvent<InspectionUpdate>).detail;
      if (!staged || workspace?.hidden || update.scenario !== example()) return;
      if (update.phase === 'pending') {
        requestId = update.requestId;
        verified = false;
        message = 'جارٍ فحص المثال.';
      } else if (requestId === update.requestId) {
        const href = update.phase === 'result' ? firewallCheckLink(update.checkId) : null;
        verified = Boolean(href);
        if (href && result) result.href = href;
        message = verified
          ? `القرار المسجل: ${update.action}`
          : 'تعذر تأكيد النتيجة. راجع حالة الفحص في أداة المنتج.';
      }
      render();
    });

    if (transfer && firewall) {
      const invalidate = () => {
        if (!staged) return;
        staged = false;
        verified = false;
        requestId = undefined;
        result?.removeAttribute('href');
        message = 'تغيّر المثال في أداة المنتج. انقل مثال الرحلة مجددًا لمتابعة الفحص.';
        if (step > 1) step = 1;
        render();
      };
      firewall.querySelector('#check-text')?.addEventListener('input', invalidate);
      firewall.addEventListener('click', event => {
        if (event.target instanceof Element && event.target.closest('button[data-scenario], #resetBtn')) invalidate();
      });
    }
    if (workspace) {
      new MutationObserver(() => {
        if (!workspace.hidden) return;
        reset();
        progress.hidden = true;
        start.hidden = false;
        story.open = false;
      }).observe(workspace, { attributes: true, attributeFilter: ['hidden'] });
    }
  }
}
