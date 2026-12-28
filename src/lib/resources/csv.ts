/** Quote a CSV field and neutralize spreadsheet formula prefixes in text. */
export function safeCsvCell(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  const text = String(value ?? '');
  const protectedText = /^[\u0000-\u0020]*[=+\-@]/u.test(text) ? `'${text}` : text;
  return `"${protectedText.replace(/"/g, '""')}"`;
}
