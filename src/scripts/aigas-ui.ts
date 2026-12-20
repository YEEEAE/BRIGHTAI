// AIGAS Design System v1 — shared behavioural controllers.
// Progressive enhancement only: dialogs, drawers and tabs are fully readable
// and operable from markup/CSS alone; this module adds modal focus handling
// and RTL-aware keyboard tab navigation.

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

type DialogWithOpener = HTMLDialogElement & { __aigasOpener?: HTMLElement };

let delegated = false;

function focusableIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(node => node.getClientRects().length > 0);
}

function openDialog(dialog: HTMLDialogElement, trigger: HTMLElement | null) {
  if (dialog.open) return;
  if (trigger) (dialog as DialogWithOpener).__aigasOpener = trigger;
  dialog.showModal();
  const auto = dialog.querySelector<HTMLElement>('[autofocus]');
  const target = auto ?? focusableIn(dialog)[0];
  if (target) target.focus();
  else {
    dialog.tabIndex = -1;
    dialog.focus();
  }
}

function onClick(event: MouseEvent) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const opener = target.closest<HTMLElement>('[data-aigas-dialog-open]');
  if (opener) {
    const id = opener.dataset.aigasDialogOpen;
    const dialog = id ? document.getElementById(id) : null;
    if (dialog instanceof HTMLDialogElement) {
      event.preventDefault();
      openDialog(dialog, opener);
    }
    return;
  }
  const closer = target.closest<HTMLElement>('[data-aigas-dialog-close]');
  if (closer) {
    const dialog = closer.closest('dialog');
    if (dialog) dialog.close();
  }
}

function onKeyDown(event: KeyboardEvent) {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement)) return;
  const dialog = active.closest('dialog[open]');
  if (!dialog) return;

  if (event.key === 'Escape') {
    // Native dialog cancel handles Escape; stop propagation so page handlers
    // do not also react to the same key press.
    event.stopPropagation();
    return;
  }
  if (event.key !== 'Tab') return;

  const items = focusableIn(dialog as HTMLElement);
  if (!items.length) {
    event.preventDefault();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && (active === first || !dialog.contains(active))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

function bindTabs(root: HTMLElement) {
  if (root.dataset.aigasBound === 'true') return;
  root.dataset.aigasBound = 'true';
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  if (!tabs.length) return;
  const panels = tabs.map(tab => {
    const id = tab.getAttribute('aria-controls');
    return id ? document.getElementById(id) : null;
  });

  const select = (tab: HTMLButtonElement, moveFocus: boolean) => {
    tabs.forEach((item, index) => {
      const selected = item === tab;
      item.setAttribute('aria-selected', selected ? 'true' : 'false');
      item.tabIndex = selected ? 0 : -1;
      const panel = panels[index];
      if (panel) panel.hidden = !selected;
    });
    if (moveFocus) tab.focus();
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => select(tab, false));
    tab.addEventListener('keydown', event => {
      const rtl = getComputedStyle(tab).direction === 'rtl';
      let next = -1;
      if (event.key === 'ArrowRight') next = rtl ? index - 1 : index + 1;
      else if (event.key === 'ArrowLeft') next = rtl ? index + 1 : index - 1;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = tabs.length - 1;
      else return;
      event.preventDefault();
      select(tabs[(next + tabs.length) % tabs.length], true);
    });
  });

  const selected = tabs.find(tab => tab.getAttribute('aria-selected') === 'true') ?? tabs[0];
  select(selected, false);
}

export function initAigasUi() {
  if (!delegated) {
    delegated = true;
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKeyDown);
  }
  document.querySelectorAll<HTMLDialogElement>('dialog[data-aigas-dialog]').forEach(dialog => {
    if (dialog.dataset.aigasDialogBound === 'true') return;
    dialog.dataset.aigasDialogBound = 'true';
    dialog.addEventListener('close', () => {
      const opener = (dialog as DialogWithOpener).__aigasOpener;
      (dialog as DialogWithOpener).__aigasOpener = undefined;
      // Native dialog close already returns focus to the opener in most
      // browsers; only restore it when focus was left idle (body) or inside
      // the closed dialog, never steal it from a control the user reached.
      const active = document.activeElement;
      const focusIdle = !active || active === document.body || dialog.contains(active);
      if (!opener || !focusIdle) return;
      if (opener.isConnected && opener.getClientRects().length && !opener.matches(':disabled')) {
        opener.focus({ preventScroll: true });
        return;
      }
      const main = document.querySelector<HTMLElement>('main');
      if (main) {
        if (!main.hasAttribute('tabindex')) main.tabIndex = -1;
        main.focus({ preventScroll: true });
      }
    });
  });
  document.querySelectorAll<HTMLElement>('[data-aigas-tabs]').forEach(bindTabs);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAigasUi);
else initAigasUi();
document.addEventListener('astro:page-load', initAigasUi);
