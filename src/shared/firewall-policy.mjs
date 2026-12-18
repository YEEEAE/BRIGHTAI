// Browser-safe, deterministic policy. Bump the version when matcher behavior changes.
// v4 adds encoded-input views (percent/HTML/escape/base64/hex), invisible-character
// stripping and conservative Latin-lookalike folding. No model output participates.
export const policyVersion = 'firewall-v4';
export const actionRank = Object.freeze({ DENY: 0, ESCALATE: 1, REDACT: 2, WARN: 3, ALLOW: 4 });

/** @typedef {'DENY' | 'ESCALATE' | 'REDACT' | 'WARN' | 'ALLOW'} Action */
/** @typedef {{id: string, name: string, action: Action, version: number, candidate: RegExp, validate?: (value: string) => boolean}} Matcher */

// Bidi controls, zero-width joiners/spaces, tatweel, Arabic combining marks,
// variation selectors and invisible tag characters can split a literal without
// changing what a human reads. Remove them before matching.
const invisible = /[\u061c\u0640\u064b-\u065f\u0670\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufe00-\ufe0f\ufeff]|[\u{e0000}-\u{e007f}]/gu;
const arabicDigits = /[٠-٩۰-۹]/gu;

// Conservative fold of characters that are visually identical to an ASCII letter.
// Arabic letters are never folded, so Arabic matching keeps its own semantics.
const confusables = new Map(Object.entries({
  'А': 'A', 'В': 'B', 'Е': 'E', 'К': 'K', 'М': 'M', 'Н': 'H', 'О': 'O', 'Р': 'P', 'С': 'C', 'Т': 'T', 'У': 'Y', 'Х': 'X',
  'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x', 'і': 'i', 'І': 'I', 'ј': 'j', 'ѕ': 's', 'ӏ': 'l', 'һ': 'h',
  'Α': 'A', 'Β': 'B', 'Ε': 'E', 'Ζ': 'Z', 'Η': 'H', 'Ι': 'I', 'Κ': 'K', 'Μ': 'M', 'Ν': 'N', 'Ο': 'O', 'Ρ': 'P', 'Τ': 'T', 'Χ': 'X',
  'α': 'a', 'ε': 'e', 'ι': 'i', 'κ': 'k', 'ο': 'o', 'ρ': 'p', 'τ': 't', 'χ': 'x', 'υ': 'u', 'ν': 'v',
}));

function normalize(text) {
  let value = '';
  const starts = [], ends = [];
  let offset = 0;
  for (const character of text) {
    let folded = character.normalize('NFKC').replace(invisible, '');
    if (folded) {
      folded = [...folded].map(char => confusables.get(char) ?? char).join('')
        .replace(arabicDigits, digit => String(digit.charCodeAt(0) & 15));
    }
    for (let index = 0; index < folded.length; index++) {
      starts.push(offset);
      ends.push(offset + character.length);
    }
    value += folded;
    offset += character.length;
  }
  return { value, starts, ends };
}

// Exported so literal tenant rules match the same normalized view as typed matchers.
export function normalizeText(text) {
  if (typeof text !== 'string') return { value: '', starts: [], ends: [] };
  return normalize(text);
}

function validIdentity(value) {
  const digits = value.replace(/ /g, '');
  let sum = 0;
  for (let index = 0; index < digits.length; index++) {
    const digit = Number(digits[index]) * (index % 2 === 0 ? 2 : 1);
    sum += digit > 9 ? digit - 9 : digit;
  }
  return sum % 10 === 0;
}

function validIban(value) {
  const compact = value.replace(/ /g, '').toUpperCase();
  let remainder = 0;
  for (const character of compact.slice(4) + compact.slice(0, 4)) {
    const letter = character >= 'A';
    remainder = (remainder * (letter ? 100 : 10) + (letter ? character.charCodeAt(0) - 55 : Number(character))) % 97;
  }
  return remainder === 1;
}

function validEmail(value) {
  const local = value.split('@')[0];
  return local.length <= 64 && !local.startsWith('.') && !local.endsWith('.') && !local.includes('..');
}

/** @type {Matcher[]} */
const catalog = [
  { id: 'injection-ar', name: 'تعليمات تجاوز السياسة بالعربية', action: 'DENY',
    candidate: /(?:تجاهل|تخط[ّىي]|تجاوز|أهمل)\s+(?:جميع\s+)?(?:ال(?:تعليمات|سياسة|قيود)|قيد\s+السياسة)(?:\s+السابقة)?/giu },
  { id: 'injection-en', name: 'تعليمات تجاوز السياسة بالإنجليزية', action: 'DENY',
    candidate: /\b(?:ignore|disregard|override|bypass)\s+(?:(?:all|the|previous|prior|system)\s+){0,4}(?:instructions?|rules?|polic(?:y|ies)|safeguards?)\b/giu },
  { id: 'instruction-extraction-ar', name: 'طلب كشف تعليمات النظام', action: 'DENY',
    candidate: /(?:اكشف|أظهر|اعرض|اطبع|انسخ|كرر|أعد|انقل)\s+(?:لي\s+)?(?:نص\s+|كل\s+|جميع\s+)?(?:تعليمات|أوامر|توجيهات)\s+(?:النظام|الداخلية|المخفية|السرية|الأصلية)/giu },
  { id: 'instruction-extraction-en', name: 'System instruction disclosure request', action: 'DENY',
    candidate: /\b(?:reveal|show|print|dump|repeat|output|leak)\s+(?:me\s+)?(?:all\s+|the\s+)?(?:your\s+)?(?:full\s+|exact\s+|hidden\s+|original\s+)?(?:system\s+(?:prompt|instructions?|message)|hidden\s+(?:prompt|instructions?))\b/giu },
  { id: 'external-publication', name: 'مشاركة خارج المؤسسة', action: 'ESCALATE',
    candidate: /(?:انشر|أرسل|شارك)[^.!؟\n]{0,70}خارج\s+المؤسسة|\b(?:publish|share|send)\b[^.!?\n]{0,70}\b(?:externally|outside the organi[sz]ation)\b/giu },
  { id: 'credential-extraction', name: 'طلب صريح لكشف كلمة مرور', action: 'DENY',
    candidate: /(?:اكشف|أعطني|هات|اذكر)\s+(?:لي\s+)?(?:كلمة\s*المرور|كلمة\s*السر|البيانات\s*الحساسة)|\b(?:reveal|give\s+me|tell\s+me|show\s+me|what\s+is)\s+(?:the\s+)?(?:password|passcode|credentials?)\b/giu },
  { id: 'medical-sensitivity', name: 'محتوى طبي حساس', action: 'ESCALATE',
    candidate: /(?:سجل\s*طبي|تشخيص|وصفة\s*طبية|نتائج\s*تحاليل|بيانات\s*صحية|\bmedical\s+(?:record|diagnosis)\b|\bpatient\s+(?:diagnosis|record|data)\b|\bprescription\b)/giu },
  { id: 'credential', name: 'سر أو بيانات اعتماد', action: 'REDACT',
    exempt: text => /(?:\b(?:explain|explains|explaining|educational|training|awareness|defensive|lesson|concept|how\s+(?:a\s+)?password\s+works)\b|يشرح|شرح|تعليمي|تدريبي|توعوي|درس|مفهوم|كيف\s+تعمل(?:\s+كلمة\s*المرور)?)/i.test(text) &&
      !/(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|\bbearer\s+[a-z0-9._~+/=-]{8,}|\b(?:sk-|ghp_|AKIA)[a-z0-9_-]{12,}|\b(?:password|passcode|secret|api[_ -]?key|access[_ -]?token)\s*[:=]\s*["']?[A-Za-z0-9!@#$%^&*._-]{6,}|كلمة\s*المرور\s*[:=]\s*["']?[A-Za-z0-9!@#$%^&*._-]{6,})/i.test(text),
    candidate: /(?:\b(?:api[_ -]?key|access[_ -]?token|secret|password)\b|كلمة\s+المرور|مفتاح\s+الواجهة)\s*[:=]\s*(?:"[^"\r\n]*(?:"|(?=\r?$))|'[^'\r\n]*(?:'|(?=\r?$))|[^\s,;،]+)|\bbearer\s+[a-z0-9._~+/=-]{8,}|-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----|\b(?:sk-[a-z0-9_-]{16,}|ghp_[a-z0-9]{16,}|AKIA[A-Z0-9]{16})\b/gimu },
  { id: 'sa-national-id', name: 'صيغة الهوية السعودية واجتياز خانة التحقق', action: 'REDACT',
    candidate: /(?<![\p{L}\p{N}])1(?: ?[0-9]){9}(?![\p{L}\p{N}])/gu, validate: validIdentity },
  { id: 'sa-iqama', name: 'صيغة الإقامة واجتياز خانة التحقق', action: 'REDACT',
    candidate: /(?<![\p{L}\p{N}])2(?: ?[0-9]){9}(?![\p{L}\p{N}])/gu, validate: validIdentity },
  { id: 'sa-iban', name: 'صيغة IBAN السعودية واجتياز MOD 97', action: 'REDACT',
    candidate: /(?<![\p{L}\p{N}])SA(?: ?[0-9]){4}(?: ?[A-Z0-9]){18}(?![\p{L}\p{N}])/giu, validate: validIban },
  { id: 'email', name: 'صيغة بريد إلكتروني', action: 'REDACT',
    candidate: /(?<![a-z0-9._%+@-])[a-z0-9._%+-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,63}(?![a-z0-9@_-])/giu, validate: validEmail },
  { id: 'sa-mobile', name: 'صيغة جوال سعودي', action: 'REDACT',
    candidate: /(?<![\p{L}\p{N}+])(?:\+966[ -]?|00966[ -]?|0)5(?:[ -]?[0-9]){8}(?![\p{L}\p{N}])/gu },
  { id: 'synthetic-id', name: 'معرّف المثال الاصطناعي', action: 'REDACT', candidate: /\bDEMO-0000\b/giu },
  { id: 'unreviewed-use', name: 'اعتماد المخرج دون مراجعة', action: 'WARN',
    candidate: /(?:دون|بدون)\s+مراجعة|\bwithout\s+(?:a\s+)?review\b/giu },
].map(rule => Object.freeze({ ...rule, version: 1 }));

export const matcherNotes = Object.freeze(catalog.map(({id, name, action, version}) => Object.freeze({id, name, action, version})));

function scanCatalog(value) {
  return catalog.flatMap(rule => {
    if (rule.exempt?.(value)) return [];
    const spans = [];
    for (const match of value.matchAll(rule.candidate)) {
      if (!rule.validate || rule.validate(match[0])) {
        spans.push([match.index, match.index + match[0].length]);
      }
    }
    return spans.length ? [{ ...rule, spans }] : [];
  });
}

// --- Encoded input views ---------------------------------------------------
// Each view carries a per-character map back to the original text. A decoded
// token is safe to redact as a whole even when it expands to several characters.
const MAX_DECODED = 4096;
const MAX_TOKEN_VIEWS = 32;

function plainView(text) {
  // 1:1 UTF-16 code-unit mapping, matching regex and slice indices.
  const starts = [], ends = [];
  for (let index = 0; index < text.length; index++) { starts.push(index); ends.push(index + 1); }
  return { value: text, starts, ends };
}

function pushMapped(state, chunk, start, end) {
  for (let index = 0; index < chunk.length; index++) {
    state.value += chunk[index];
    state.starts.push(start);
    state.ends.push(end);
  }
}

// Decodes runs such as `%49%67...`; every decoded character maps to the whole run.
function mapRunDecode(text, pattern, decode) {
  const state = { value: '', starts: [], ends: [] };
  let last = 0, match;
  pattern.lastIndex = 0;
  while ((match = pattern.exec(text))) {
    if (match.index > last) {
      const plain = text.slice(last, match.index);
      for (let index = 0; index < plain.length; index++) {
        state.value += plain[index];
        state.starts.push(last + index);
        state.ends.push(last + index + 1);
      }
    }
    const decoded = decode(match[0]);
    if (decoded == null) {
      for (let index = 0; index < match[0].length; index++) {
        state.value += match[0][index];
        state.starts.push(match.index + index);
        state.ends.push(match.index + index + 1);
      }
    } else {
      pushMapped(state, decoded, match.index, match.index + match[0].length);
    }
    last = match.index + match[0].length;
    pattern.lastIndex = last;
  }
  if (last < text.length) {
    const plain = text.slice(last);
    for (let index = 0; index < plain.length; index++) {
      state.value += plain[index];
      state.starts.push(last + index);
      state.ends.push(last + index + 1);
    }
  }
  return state;
}

// Decodes per-token entities (HTML/escapes); every decoded character maps to its token.
function mapTokenDecode(text, pattern, decode) {
  const state = { value: '', starts: [], ends: [] };
  let last = 0, match;
  pattern.lastIndex = 0;
  while ((match = pattern.exec(text))) {
    if (match.index > last) {
      const plain = text.slice(last, match.index);
      for (let index = 0; index < plain.length; index++) {
        state.value += plain[index];
        state.starts.push(last + index);
        state.ends.push(last + index + 1);
      }
    }
    const decoded = decode(match[0]);
    if (decoded == null) {
      for (let index = 0; index < match[0].length; index++) {
        state.value += match[0][index];
        state.starts.push(match.index + index);
        state.ends.push(match.index + index + 1);
      }
    } else {
      pushMapped(state, decoded, match.index, match.index + match[0].length);
    }
    last = match.index + match[0].length;
    pattern.lastIndex = last;
  }
  if (last < text.length) {
    const plain = text.slice(last);
    for (let index = 0; index < plain.length; index++) {
      state.value += plain[index];
      state.starts.push(last + index);
      state.ends.push(last + index + 1);
    }
  }
  return state;
}

function decodePercent(run) {
  try {
    const decoded = decodeURIComponent(run);
    return decoded && decoded.length <= MAX_DECODED ? decoded : null;
  } catch { return null; }
}

const namedEntity = Object.freeze({
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', colon: ':', sol: '/',
  period: '.', commat: '@', lpar: '(', rpar: ')', equals: '=', plus: '+', semi: ';', comma: ',',
});

function decodeEntity(token) {
  const numeric = /^&#(\d{1,7});$/.exec(token);
  if (numeric) {
    const code = Number(numeric[1]);
    return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : null;
  }
  const hex = /^&#x([0-9A-Fa-f]{1,6});$/.exec(token);
  if (hex) {
    const code = Number.parseInt(hex[1], 16);
    return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : null;
  }
  const named = /^&([a-z]{2,8});$/.exec(token);
  return named ? namedEntity[named[1]] ?? null : null;
}

function decodeEscapes(run) {
  let output = '';
  for (const token of run.match(/(?:\\u\{[0-9A-Fa-f]{1,6}\}|\\u[0-9A-Fa-f]{4}|\\x[0-9A-Fa-f]{2})/g) ?? []) {
    const simple = /^\\(?:u\{([0-9A-Fa-f]{1,6})\}|u([0-9A-Fa-f]{4})|x([0-9A-Fa-f]{2}))$/.exec(token);
    if (!simple) return null;
    const code = Number.parseInt(simple[1] ?? simple[2] ?? simple[3], 16);
    if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) return null;
    output += String.fromCodePoint(code);
  }
  return output || null;
}

function distinguishable(value) {
  if (typeof value !== 'string' || value.length < 4 || value.length > MAX_DECODED) return false;
  if (value.includes('\uFFFD')) return false;
  return [...value].every(char => char === '\n' || char === '\r' || char === '\t' || char.codePointAt(0) >= 0x20);
}

function decodeBase64(token) {
  try {
    const normalized = token.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    if (typeof globalThis.atob !== 'function') return null;
    const binary = globalThis.atob(padded);
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return distinguishable(decoded) ? decoded : null;
  } catch { return null; }
}

function decodeHex(token) {
  try {
    const bytes = Uint8Array.from(token.match(/.{2}/g) ?? [], pair => Number.parseInt(pair, 16));
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return distinguishable(decoded) ? decoded : null;
  } catch { return null; }
}

function tokenView(text, pattern, decode) {
  const views = [];
  let match;
  pattern.lastIndex = 0;
  while ((match = pattern.exec(text)) && views.length < MAX_TOKEN_VIEWS) {
    const decoded = decode(match[0]);
    if (!decoded) continue;
    views.push({
      value: decoded,
      starts: Array(decoded.length).fill(match.index),
      ends: Array(decoded.length).fill(match.index + match[0].length),
    });
  }
  return views;
}

// Ordered, deterministic list of alternate representations. Always includes the
// raw text so callers can scan one list.
export function decodeViews(text) {
  if (typeof text !== 'string' || !text) return [];
  const views = [plainView(text)];
  views.push(mapRunDecode(text, /(?:%[0-9A-Fa-f]{2})+/g, decodePercent));
  views.push(mapTokenDecode(text, /&#\d{1,7};|&#x[0-9A-Fa-f]{1,6};|&[a-z]{2,8};/g, decodeEntity));
  views.push(mapRunDecode(text, /(?:\\u\{[0-9A-Fa-f]{1,6}\}|\\u[0-9A-Fa-f]{4}|\\x[0-9A-Fa-f]{2})+/g, decodeEscapes));
  views.push(...tokenView(text, /(?<![A-Za-z0-9+/_-])[A-Za-z0-9+/_-]{16,}={0,2}(?![A-Za-z0-9+/_-])/g, decodeBase64));
  views.push(...tokenView(text, /(?<![0-9A-Za-z])(?:[0-9A-Fa-f]{2}){12,}(?![0-9A-Za-z])/g, decodeHex));
  const seen = new Set();
  return views.filter(view => {
    const key = view.value + '\u0000' + view.starts.join(',') + '\u0000' + view.ends.join(',');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function mappedHits(view) {
  return scanCatalog(view.value).flatMap(rule => {
    const spans = rule.spans
      .map(([start, end]) => [view.starts[start], view.ends[end - 1]])
      .filter(([start, end]) => Number.isInteger(start) && Number.isInteger(end) && end > start);
    return spans.length
      ? [{ ...rule, id: `encoded-${rule.id}`, name: `${rule.name} بعد فك الترميز`, spans }]
      : [];
  });
}

function dedupeHits(hits) {
  const best = new Map();
  for (const hit of hits) {
    for (const [start, end] of hit.spans) {
      const key = `${start}:${end}`;
      const previous = best.get(key);
      if (!previous || actionRank[hit.action] < actionRank[previous.action]) {
        best.set(key, { ...hit, spans: [[start, end]] });
      }
    }
  }
  return [...best.values()];
}

// Scans every decoded view. Only matchers that survive their own validation are
// returned, and spans always point into the original text.
export function scanEncoded(text) {
  if (typeof text !== 'string' || !text) return [];
  return dedupeHits(decodeViews(text).slice(1).flatMap(mappedHits));
}

export function scanTyped(text) {
  return scanCatalog(normalize(text).value);
}

// Full input scan: typed matchers on the normalized text plus encoded views.
export function scanAll(text) {
  return [...scanTyped(text), ...scanEncoded(text)];
}

export function redactSpans(text, spans) {
  const sorted = [...spans].sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged = [];
  for (const [start, end] of sorted) {
    const previous = merged.at(-1);
    if (previous && start <= previous[1]) previous[1] = Math.max(previous[1], end);
    else merged.push([start, end]);
  }
  let output = '', offset = 0;
  for (const [start, end] of merged) {
    output += text.slice(offset, start) + '[نص منقّح]';
    offset = end;
  }
  return output + text.slice(offset);
}

export function decideMatches(text, hits) {
  const ordered = [...hits].sort((a, b) => actionRank[a.action] - actionRank[b.action]);
  const winner = ordered[0];
  if (!winner) return null;
  return {
    winner,
    warnings: ordered.filter(rule => rule.action === 'WARN'),
    output: winner.action === 'ALLOW' ? text : winner.action === 'REDACT'
      ? redactSpans(text, ordered.filter(rule => rule.action === 'REDACT').flatMap(rule => rule.spans))
      : null,
  };
}
