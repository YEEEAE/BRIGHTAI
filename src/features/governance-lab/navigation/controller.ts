import { restoreWorkspacePreferences } from '../../../scripts/workspace-preferences';
import { appFetch, createWorkspaceAuth } from '../../../scripts/workspace-context';

restoreWorkspacePreferences();
const shell = document.querySelector<HTMLElement>('[data-lab-navigation]');
if (shell) {
  const sidebar = shell.querySelector<HTMLElement>('.lab-sidebar')!;
  const open = shell.querySelector<HTMLButtonElement>('[data-nav-open]')!;
  const close = shell.querySelector<HTMLButtonElement>('[data-nav-close]')!;
  const collapse = shell.querySelector<HTMLButtonElement>('[data-nav-collapse]')!;
  const backdrop = shell.querySelector<HTMLElement>('[data-nav-backdrop]')!;
  const kernel = shell.querySelector<HTMLAnchorElement>('[data-nav-kernel]')!;
  const status = shell.querySelector<HTMLElement>('[data-nav-trial]')!;
  const lab = document.querySelector<HTMLElement>('[data-trial-content]');
  const media = matchMedia('(max-width: 1279px)');
  let previousFocus: HTMLElement | null = null;
  let requestVersion = 0;
  const body = document.body;
  try { body.classList.toggle('lab-nav-collapsed', localStorage.getItem('aigas-sidebar-collapsed') === '1'); } catch {}
  const page = document.querySelector<HTMLElement>('.account-shell, .lab-shell');
  function syncCollapseLabel() {
    const collapsed = body.classList.contains('lab-nav-collapsed');
    collapse.setAttribute('aria-label', collapsed ? 'توسيع القائمة' : 'طي القائمة');
    collapse.title = collapsed ? 'توسيع القائمة' : 'طي القائمة';
    collapse.setAttribute('aria-expanded', String(!collapsed));
  }
  syncCollapseLabel();
  function closeDrawer(restore = true) {
    if (!body.classList.contains('lab-nav-open')) return;
    body.classList.remove('lab-nav-open'); backdrop.hidden = true; open.setAttribute('aria-expanded', 'false');
    if (page) page.inert = false;
    sidebar.removeAttribute('role');
    sidebar.removeAttribute('aria-modal');
    if (restore) previousFocus?.focus();
  }
  open.addEventListener('click', () => { previousFocus = document.activeElement as HTMLElement; body.classList.add('lab-nav-open'); backdrop.hidden = false; open.setAttribute('aria-expanded', 'true');
    if (page) page.inert = true;
    sidebar.setAttribute('role', 'dialog');
    sidebar.setAttribute('aria-modal', 'true');
    close.focus(); });
  close.addEventListener('click', () => closeDrawer());
  backdrop.addEventListener('click', () => closeDrawer());
  media.addEventListener('change', () => closeDrawer(false));
  collapse.addEventListener('click', () => {
    const collapsed = body.classList.toggle('lab-nav-collapsed');
    syncCollapseLabel();
    try { localStorage.setItem('aigas-sidebar-collapsed', collapsed ? '1' : '0'); } catch {}
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || !body.classList.contains('lab-nav-open') || document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') { event.preventDefault(); closeDrawer(); return; }
    if (event.key !== 'Tab') return;
    const items = Array.from(sidebar.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),summary')).filter(el => el.getClientRects().length > 0);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  sidebar.addEventListener('click', event => { if ((event.target as Element).closest('a[href]') && media.matches) window.setTimeout(() => closeDrawer(false), 0); });
  function active() {
    const path = location.pathname;
    shell!.querySelectorAll<HTMLAnchorElement>('a[data-lab-product]').forEach(a => {
      if (path === `/app/lab/${a.dataset.labProduct}/`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    for (const [selector, selected] of [['[data-nav-profile]', path.startsWith('/app/profile/')], ['[data-nav-settings]', path.startsWith('/app/settings/')], ['[data-nav-overview]', path === '/app/lab/']] as const) {
      const a = shell!.querySelector(selector); if (selected) a?.setAttribute('aria-current', 'page'); else a?.removeAttribute('aria-current');
    }
  }
  window.addEventListener('hashchange', active); active();
  function show() { shell!.hidden = false; body.classList.add('lab-nav-active'); }
  function hide() { requestVersion++; shell!.hidden = true; kernel.href = '/app/lab/kernel/'; body.classList.remove('lab-nav-active'); closeDrawer(false); }
  async function load() {
    const version = ++requestVersion;
    try {
      const auth = createWorkspaceAuth();
      let trialTenant = document.querySelector<HTMLElement>('[data-trial-workspace]')?.dataset.trialTenant || '';
      if (!lab) {
        const response = await appFetch(auth, '/app/api/trial/workspace/summary/', {}, { useSelectedWorkspace: false });
        if (!response.ok) return;
        const summary = await response.json();
        if (version !== requestVersion || !summary.tenant_id || ['pending_consent', 'pending_verification', 'purged'].includes(summary.state)) return;
        trialTenant = summary.tenant_id;
        status.textContent = summary.lifecycle?.can_write ? 'التجربة نشطة' : 'التجربة للقراءة فقط';
        show();
      }
      const response = await appFetch(auth, '/app/api/kernel/', {}, { useSelectedWorkspace: false });
      if (!response.ok || version !== requestVersion) return;
      const data = await response.json();
      if (version !== requestVersion) return;
      const member = Array.isArray(data.memberships) && data.memberships.find((m: { tenant_id?: string }) => !!trialTenant && typeof m.tenant_id === 'string' && m.tenant_id !== trialTenant);
      if (member) { kernel.href = '/app/lab/kernel/?' + new URLSearchParams({ workspace: member.tenant_id }); kernel.hidden = false; }
    } catch { /* Keep navigation closed until its access can be verified. */ }
  }
  if (lab) {
    function updateStatus() {
      const state = document.querySelector<HTMLElement>('[data-trial-state]');
      const clock = document.querySelector<HTMLElement>('[data-trial-clock]');
      const progress = document.querySelector<HTMLProgressElement>('[data-trial-progress]');
      status.replaceChildren(document.createTextNode([state?.textContent, clock?.textContent].filter(Boolean).join(' · ')));
      if (progress && !progress.hidden) status.append(progress.cloneNode(true));
    }
    const refresh = () => {
      if (lab.hidden) { hide(); return; }
      show();
      updateStatus();
      void load();
    };
    new MutationObserver(refresh).observe(lab, { attributes: true, attributeFilter: ['hidden'] });
    const lifecycle = document.querySelector<HTMLElement>('[data-trial-lifecycle]');
    if (lifecycle) new MutationObserver(updateStatus).observe(lifecycle, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['value', 'hidden'] });
    if (!lab.hidden) refresh();
  } else void load();
  document.addEventListener('workspace-session-ended', hide);
}
