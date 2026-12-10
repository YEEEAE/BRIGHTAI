export {};
// Developer Workbench enhancement layer. This file never performs a network
// request and never reads a credential: copy-curl/Node/Python from the DOM,
// and "simulate" only reveals the synthetic response already rendered by Astro.
const root = document.querySelector<HTMLElement>('.dw-page');

function copyText(value: string) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value);
  const area = document.createElement('textarea');
  area.value = value;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  return ok ? Promise.resolve() : Promise.reject(new Error('copy unavailable'));
}

function panelText(id: string) {
  const panel = document.getElementById(id);
  if (!panel) return '';
  return panel.querySelector('code')?.textContent ?? panel.textContent ?? '';
}

if (root) {
  for (const group of root.querySelectorAll('.dw-examples')) {
    const tabs = [...group.querySelectorAll<HTMLElement>('[role="tab"]')];
    const panels = [...group.querySelectorAll<HTMLElement>('[data-panel]')];
    const copy = group.querySelector<HTMLElement>('[data-copy]');
    const status = group.querySelector<HTMLElement>('.dw-copy-status');

    const select = (tab: HTMLElement) => {
      for (const item of tabs) {
        const active = item === tab;
        item.setAttribute('aria-selected', String(active));
        // Roving tabindex: one stop per tablist, arrows move within it.
        item.tabIndex = active ? 0 : -1;
      }
      for (const panel of panels) panel.hidden = panel.dataset.panel !== tab.dataset.tab;
      if (copy && tab.dataset.target) copy.dataset.copy = tab.dataset.target;
    };

    const rtl = tabs.length ? getComputedStyle(tabs[0]).direction === 'rtl' : true;
    for (const tab of tabs) {
      tab.addEventListener('click', () => select(tab));
      tab.addEventListener('keydown', event => {
        if (!['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const index = tabs.indexOf(tab);
        const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
        const backward = rtl ? 'ArrowRight' : 'ArrowLeft';
        const next = event.key === 'Home' ? tabs[0]
          : event.key === 'End' ? tabs.at(-1)
            : event.key === forward || event.key === 'ArrowDown' ? tabs[(index + 1) % tabs.length]
              : event.key === backward || event.key === 'ArrowUp' ? tabs[(index - 1 + tabs.length) % tabs.length]
                : tab;
        if (!next) return;
        next.focus();
        select(next);
      });
    }

    copy?.addEventListener('click', event => {
      event.preventDefault();
      const target = copy.dataset.copy ?? tabs[0]?.dataset.target;
      if (!target) return;
      copyText(panelText(target)).then(() => {
        if (status) status.textContent = 'تم النسخ';
      }).catch(() => {
        if (status) status.textContent = 'تعذر النسخ؛ حدّد النص يدويًا.';
      });
    });

    group.querySelector<HTMLElement>('[data-simulate]')?.addEventListener('click', event => {
      const button = event.currentTarget as HTMLElement | null;
      if (!button) return;
      const target = document.getElementById(button.getAttribute('aria-controls') ?? '');
      if (!target) return;
      const open = target.hidden;
      target.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      if (open) target.scrollIntoView({ block: 'nearest' });
    });
  }

  const search = document.getElementById('dw-search') as HTMLInputElement | null;
  const family = document.getElementById('dw-family') as HTMLSelectElement | null;
  const method = document.getElementById('dw-method') as HTMLSelectElement | null;
  const reset = document.getElementById('dw-reset') as HTMLButtonElement | null;
  const controls = document.getElementById('dw-controls') as HTMLFormElement | null;
  const status = document.getElementById('dw-filter-status');
  const empty = document.getElementById('dw-empty');
  const operations = [...root.querySelectorAll<HTMLElement>('.dw-op')];
  const sections = [...root.querySelectorAll<HTMLElement>('.dw-family')];

  const apply = () => {
    const query = (search?.value ?? '').trim().toLowerCase();
    const familyValue = family?.value ?? '';
    const methodValue = method?.value ?? '';
    let visible = 0;
    for (const operation of operations) {
      const matches = (!query || (operation.dataset.search ?? '').includes(query))
        && (!familyValue || operation.dataset.family === familyValue)
        && (!methodValue || operation.dataset.method === methodValue);
      operation.hidden = !matches;
      if (matches) visible += 1;
    }
    for (const section of sections) {
      const hasVisible = [...section.querySelectorAll<HTMLElement>('.dw-op')].some(operation => !operation.hidden);
      section.hidden = !hasVisible;
    }
    if (empty) empty.hidden = visible !== 0;
    if (status) status.textContent = `${visible} عملية معروضة من ${operations.length}`;
  };

  search?.addEventListener('input', apply);
  family?.addEventListener('change', apply);
  method?.addEventListener('change', apply);
  controls?.addEventListener('submit', event => event.preventDefault());
  reset?.addEventListener('click', () => {
    if (search) search.value = '';
    if (family) family.value = '';
    if (method) method.value = '';
    apply();
    search?.focus();
  });

  const reveal = () => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (!id) return;
    const target = document.getElementById(id);
    if (!target) return;
    if (target.classList.contains('dw-op') && target.hidden) {
      if (search) search.value = '';
      if (family) family.value = '';
      if (method) method.value = '';
      apply();
    }
    target.scrollIntoView({ block: 'start' });
    target.classList.add('dw-target');
    setTimeout(() => target.classList.remove('dw-target'), 1600);
  };
  reveal();
  window.addEventListener('hashchange', reveal);
}
