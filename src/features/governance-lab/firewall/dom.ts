// R12.8.2-G-D03 — small DOM builders shared by the firewall sections.
// Text is always assigned via textContent (never innerHTML) so server strings
// cannot become markup.
import type { BadgeTone } from './model';

export function node<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function badge(label: string, tone: BadgeTone): HTMLSpanElement {
  const element = node('span', 'aigas-badge', label);
  element.dataset.tone = tone;
  return element;
}

export function clear(element: Element | null): void {
  element?.replaceChildren();
}

export function setState(element: HTMLElement | null, state: string, message: string): void {
  if (!element) return;
  element.dataset.state = state;
  element.textContent = message;
  element.hidden = !message;
}

export function fact(label: string, value: string, options: { mono?: boolean; dir?: 'ltr' | 'auto' } = {}): HTMLDivElement {
  const row = node('div', 'fwi-fact');
  row.append(node('dt', '', label));
  const dd = node('dd', options.mono ? 'fwi-mono' : '', value);
  if (options.dir) dd.dir = options.dir;
  row.append(dd);
  return row;
}

export function monoLink(text: string, onClick: () => void): HTMLAnchorElement {
  const link = node('a', 'fwi-mono fwi-evidence-link', text);
  link.href = '#ledger';
  link.addEventListener('click', event => {
    event.preventDefault();
    onClick();
  });
  return link;
}

export function emptyNote(message: string): HTMLParagraphElement {
  return node('p', 'fwi-empty-note', message);
}
