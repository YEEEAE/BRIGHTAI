// Browser download + measurement helpers shared by the resource tools.

export const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv;charset=utf-8',
  md: 'text/markdown;charset=utf-8',
  txt: 'text/plain;charset=utf-8',
  json: 'application/json;charset=utf-8',
};

export function downloadBytes(bytes: Uint8Array, filename: string, type: string): void {
  // Copy into a fresh ArrayBuffer so the Blob part owns exactly the bytes.
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  const blob = new Blob([copy], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadText(text: string, filename: string, type: string): void {
  // Prepend a UTF-8 BOM for CSV so Excel reads Arabic correctly.
  const payload = type.includes('csv') ? `\ufeff${text}` : text;
  const blob = new Blob([payload], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** Report with a short live region announcement (shared by tools). */
export function announce(message: string): void {
  const region = document.querySelector<HTMLElement>('[data-live-region]');
  if (!region) return;
  region.textContent = '';
  window.setTimeout(() => { region.textContent = message; }, 30);
}

/** Optional local save (never automatic). Explicit user consent only. */
export const LOCAL_STORAGE_PREFIX = 'brightai.resource.';
export function saveLocal(key: string, value: unknown): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_PREFIX + key, JSON.stringify({ savedAt: new Date().toISOString(), value }));
  } catch { /* storage unavailable */ }
}
export function loadLocal<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_PREFIX + key);
    if (!raw) return null;
    return (JSON.parse(raw) as { value: T }).value ?? null;
  } catch { return null; }
}
export function clearLocal(key: string): void {
  try { localStorage.removeItem(LOCAL_STORAGE_PREFIX + key); } catch { /* ignore */ }
}
