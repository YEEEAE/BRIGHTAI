// R12.8.2-G-D11 — per-workspace selection restoration.
//
// Only identifiers, coordinates and small enum-like values are kept in
// sessionStorage for the current browser tab session. No prompts, conversation
// text, evidence content, credentials or session tokens are written. Callers
// must validate a stored value against authorized server data before using it
// (a stored id is never proof that the resource exists or is still readable).

const PREFIX = 'aigas:lab:selection:';

export type StoredSelection = Record<string, string | number | boolean>;

const NAME = /^[a-zA-Z0-9_]{1,32}$/;
const MAX_KEYS = 12;
const MAX_STRING = 160;

function storageKey(product: string): string {
  return PREFIX + product.replace(/[^a-z0-9-]/gi, '').slice(0, 40);
}

export function loadSelection(product: string): StoredSelection | null {
  try {
    const raw = sessionStorage.getItem(storageKey(product));
    if (!raw || raw.length > 4096) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const clean: StoredSelection = {};
    let count = 0;
    for (const [name, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (count >= MAX_KEYS || !NAME.test(name)) continue;
      if (typeof value === 'string' && value.length <= MAX_STRING) { clean[name] = value; count += 1; }
      else if (typeof value === 'number' && Number.isFinite(value)) { clean[name] = value; count += 1; }
      else if (typeof value === 'boolean') { clean[name] = value; count += 1; }
    }
    return Object.keys(clean).length ? clean : null;
  } catch {
    return null;
  }
}

export function saveSelection(product: string, value: StoredSelection | null): void {
  try {
    if (value && Object.keys(value).length) sessionStorage.setItem(storageKey(product), JSON.stringify(value));
    else sessionStorage.removeItem(storageKey(product));
  } catch {
    /* Restoring context is best-effort; storage denial never blocks work. */
  }
}

export function clearSelection(product: string): void {
  saveSelection(product, null);
}

export function clearAllSelections(): void {
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(PREFIX)) sessionStorage.removeItem(key);
    }
  } catch {
    /* nothing to clear */
  }
}

if (typeof window !== 'undefined') {
  // Session end must not leave any prior selection behind for the next user.
  window.addEventListener('workspace-session-ended', clearAllSelections);
}

/** Restores keyboard focus after a contextual surface closes. */
export function restoreFocus(target: HTMLElement | null | undefined, fallback?: HTMLElement | null): void {
  if (target?.isConnected) { target.focus({ preventScroll: true }); return; }
  if (fallback?.isConnected) fallback.focus({ preventScroll: true });
}
