// R12.8.2-G-D04 — safe DOM builders shared by the Secure Chat sections.
// Every string is written via textContent; no section uses innerHTML.
import type { CitationStatus } from './types';

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'error' | 'restricted' | 'accent';

export function node<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function clear(element: Element | null): void {
  element?.replaceChildren();
}

export function badge(label: string, tone: Tone): HTMLSpanElement {
  const element = node('span', 'aigas-badge', label);
  element.dataset.tone = tone;
  return element;
}

export function fact(label: string, value: string, options: { mono?: boolean; dir?: 'ltr' | 'auto' } = {}): HTMLDivElement {
  const row = node('div', 'sc-fact');
  row.append(node('dt', 'sc-fact__label', label));
  const dd = node('dd', options.mono ? 'sc-fact__value sc-mono' : 'sc-fact__value', value);
  if (options.dir) dd.dir = options.dir;
  row.append(dd);
  return row;
}

export function citationTone(status: CitationStatus): Tone {
  if (status === 'VERIFIED') return 'success';
  if (status === 'PARTIAL') return 'warning';
  if (status === 'PENDING') return 'restricted';
  return 'restricted';
}

export function safeExternalUrl(value: string | null | undefined): string | null {
  if (!value || typeof value !== 'string') return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}
