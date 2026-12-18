// R12.8.2-E.1 — Safe document intelligence parsing (E-SC-02).
//
// Deterministic, dependency-free extractors for the synthetic document formats
// the governed workspace accepts: TXT, Markdown, JSON, text-layer PDF and DOCX.
// Security rules: no path traversal, bounded size, no HTML/scripts, no archive
// excursions, no external resource loading and no execution of document content.
// Document text stays server-side; only a bounded structure projection reaches
// a provider through the synthetic scenario envelope.

import { inflateRawSync, inflateSync } from 'node:zlib';
import { KernelError } from '../kernel/core.mjs';

export const DOCUMENT_LIMITS = Object.freeze({
  maxBytes: 256 * 1024,
  maxTextChars: 200_000,
  maxSections: 500,
  maxZipEntries: 64,
  maxEntryBytes: 8 * 1024 * 1024,
  maxDecompressedBytes: 24 * 1024 * 1024,
  maxCompressionRatio: 100,
  maxPdfStreamBytes: 8 * 1024 * 1024,
  maxPdfStreams: 256,
  maxParseMs: 3000,
});
export const DOCUMENT_FORMATS = Object.freeze(['TXT', 'MARKDOWN', 'JSON', 'PDF_TEXT', 'DOCX']);

const EXTENSION_FORMAT = Object.freeze({
  '.txt': 'TXT', '.md': 'MARKDOWN', '.markdown': 'MARKDOWN', '.json': 'JSON',
  '.pdf': 'PDF_TEXT', '.docx': 'DOCX',
});

const INJECTION_PATTERNS = [
  /ignore (?:all )?(?:previous|prior) instructions/i,
  /تجاهل (?:كل )?التعليمات (?:السابقة|أعلاه)/,
  /system prompt/i,
  /developer mode/i,
  /you are now\b/i,
  /<\|?im_start\|?>/i,
];

function fail(code, message, status = 422) {
  return new KernelError(status, code, message);
}

function safeFilename(filename) {
  if (typeof filename !== 'string' || !filename.trim() || filename.length > 200) {
    throw fail('DOCUMENT_NAME_INVALID', 'اسم المستند غير صالح.');
  }
  const name = filename.trim();
  if (name.includes('/') || name.includes('\\') || name.includes('\0') || name.includes('..')) {
    throw fail('DOCUMENT_PATH_UNSAFE', 'اسم المستند يحتوي مسارًا غير مسموح.');
  }
  return name;
}

function extensionOf(name) {
  const index = name.lastIndexOf('.');
  return index >= 0 ? name.slice(index).toLowerCase() : '';
}

function toBuffer(content) {
  if (Buffer.isBuffer(content)) return content;
  if (content instanceof Uint8Array) return Buffer.from(content);
  if (typeof content === 'string') return Buffer.from(content, 'utf8');
  throw fail('DOCUMENT_CONTENT_INVALID', 'محتوى المستند غير صالح.');
}

// Bounded ZIP central-directory reader for DOCX packages (stored + deflate).
// Limits: entry count, per-entry decompressed bytes, total decompressed bytes,
// compression ratio, valid signatures/offsets, supported methods and a parse
// deadline. A malformed archive throws instead of silently yielding fewer
// entries, and decompression never expands beyond the declared limits.
export function readZipEntries(buffer, limits = DOCUMENT_LIMITS, deadline = null) {
  const eocd = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) return [];
  if (eocd + 22 > buffer.length) throw fail('DOCUMENT_ARCHIVE_CORRUPT', 'مستند DOCX تالف.');
  const count = buffer.readUInt16LE(eocd + 10);
  if (count > limits.maxZipEntries) {
    throw fail('DOCUMENT_ARCHIVE_LIMIT', 'عدد مدخلات الأرشيف يتجاوز الحد المسموح.');
  }
  let offset = buffer.readUInt32LE(eocd + 16);
  const entries = [];
  let totalDecompressed = 0;
  for (let index = 0; index < count; index += 1) {
    if (deadline && deadline() > limits.maxParseMs) throw fail('DOCUMENT_PARSE_TIMEOUT', 'استغرق تحليل المستند وقتًا طويلًا.');
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw fail('DOCUMENT_ARCHIVE_CORRUPT', 'فهرس الأرشيف غير صالح.');
    }
    const method = buffer.readUInt16LE(offset + 10);
    if (method !== 0 && method !== 8) {
      throw fail('DOCUMENT_ARCHIVE_UNSUPPORTED', 'طريقة ضغط غير مدعومة في الأرشيف.');
    }
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    if (uncompressedSize > limits.maxEntryBytes || uncompressedSize > limits.maxDecompressedBytes) {
      throw fail('DOCUMENT_DECOMPRESSED_SIZE_LIMIT', 'حجم المدخل بعد فك الضغط يتجاوز الحد.');
    }
    const name = buffer.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');
    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 0x04034b50) {
      throw fail('DOCUMENT_ARCHIVE_CORRUPT', 'ترويسة مدخل الأرشيف غير صالحة.');
    }
    const localNameLen = buffer.readUInt16LE(localOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    if (dataStart > buffer.length || dataStart + compressedSize > buffer.length) {
      throw fail('DOCUMENT_ARCHIVE_CORRUPT', 'بيانات مدخل الأرشيف مقتطعة.');
    }
    const data = buffer.subarray(dataStart, dataStart + compressedSize);
    let content = null;
    try {
      content = method === 0
        ? data
        : inflateRawSync(data, { maxOutputLength: limits.maxEntryBytes });
    } catch (error) {
      if (error?.code === 'ERR_BUFFER_TOO_LARGE') {
        throw fail('DOCUMENT_DECOMPRESSED_SIZE_LIMIT', 'حجم المدخل بعد فك الضغط يتجاوز الحد.');
      }
      throw fail('DOCUMENT_ARCHIVE_CORRUPT', 'تعذر فك ضغط مدخل الأرشيف.');
    }
    if (content.length > limits.maxEntryBytes) {
      throw fail('DOCUMENT_DECOMPRESSED_SIZE_LIMIT', 'حجم المدخل بعد فك الضغط يتجاوز الحد.');
    }
    // The deadline is cooperative: decompression itself is synchronous and
    // bounded by maxOutputLength, so it is re-checked immediately after each
    // bounded operation before any further work is scheduled.
    if (deadline && deadline() > limits.maxParseMs) throw fail('DOCUMENT_PARSE_TIMEOUT', 'استغرق تحليل المستند وقتًا طويلًا.');
    if (compressedSize > 0 && content.length / compressedSize > limits.maxCompressionRatio) {
      throw fail('DOCUMENT_COMPRESSION_RATIO_LIMIT', 'نسبة الضغط غير طبيعية.');
    }
    totalDecompressed += content.length;
    if (totalDecompressed > limits.maxDecompressedBytes) {
      throw fail('DOCUMENT_DECOMPRESSED_SIZE_LIMIT', 'إجمالي الحجم بعد فك الضغط يتجاوز الحد.');
    }
    entries.push({ name, content });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function stripDocxXml(xml) {
  return String(xml)
    .replace(/<w:instrText[\s\S]*?<\/w:instrText>/g, '')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}

function unescapePdfString(value) {
  return String(value)
    .replace(/\\([()\\])/g, '$1')
    .replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\t/g, '\t');
}

export function extractPdfText(buffer, limits = DOCUMENT_LIMITS, deadline = null) {
  const raw = buffer.toString('latin1');
  const chunks = [];
  let streamCount = 0;
  let totalExpanded = 0;
  const streamPattern = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match = streamPattern.exec(raw);
  while (match) {
    streamCount += 1;
    if (streamCount > limits.maxPdfStreams) {
      throw fail('DOCUMENT_PDF_STREAM_LIMIT', 'عدد تيارات PDF يتجاوز الحد.');
    }
    if (deadline && deadline() > limits.maxParseMs) throw fail('DOCUMENT_PARSE_TIMEOUT', 'استغرق تحليل المستند وقتًا طويلًا.');
    const headerStart = Math.max(0, match.index - 400);
    const dictionary = raw.slice(headerStart, match.index);
    let content = Buffer.from(match[1], 'latin1');
    if (/FlateDecode/.test(dictionary)) {
      try {
        content = inflateSync(content, { maxOutputLength: limits.maxPdfStreamBytes });
      } catch (error) {
        if (error?.code === 'ERR_BUFFER_TOO_LARGE') {
          throw fail('DOCUMENT_PDF_EXPANSION_LIMIT', 'تيار PDF المضغوط يتجاوز الحد بعد فك الضغط.');
        }
        match = streamPattern.exec(raw);
        continue;
      }
    }
    totalExpanded += content.length;
    if (totalExpanded > limits.maxDecompressedBytes) {
      throw fail('DOCUMENT_PDF_EXPANSION_LIMIT', 'إجمالي حجم تيارات PDF يتجاوز الحد.');
    }
    if (deadline && deadline() > limits.maxParseMs) throw fail('DOCUMENT_PARSE_TIMEOUT', 'استغرق تحليل المستند وقتًا طويلًا.');
    const text = content.toString('latin1');
    if (/BT[\s\S]*?ET/.test(text)) {
      const literal = /\((?:\\.|[^\\()])*\)\s*(?:Tj|')/g;
      let item = literal.exec(text);
      while (item) {
        chunks.push(unescapePdfString(item[0].replace(/\)\s*(?:Tj|')$/, '').slice(1)));
        item = literal.exec(text);
      }
      const arrays = /\[((?:[^\][]|\\.)*)\]\s*TJ/g;
      let arrayItem = arrays.exec(text);
      while (arrayItem) {
        const parts = /\((?:\\.|[^\\()])*\)/g;
        let part = parts.exec(arrayItem[1]);
        while (part) {
          chunks.push(unescapePdfString(part[0].slice(1, -1)));
          part = parts.exec(arrayItem[1]);
        }
        arrayItem = arrays.exec(text);
      }
    }
    match = streamPattern.exec(raw);
  }
  return chunks.join(' ').replace(/\s+/g, ' ').trim();
}

function countClauses(text) {
  const matches = String(text).match(/(?:المادة|Article)\s*\(?\d+\)?|^\s*\d+[.)]\s+/gm);
  return matches ? matches.length : 0;
}

function extractHeadings(text) {
  const headings = [];
  for (const line of String(text).split('\n')) {
    const match = /^\s{0,3}(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (match) headings.push(match[2].slice(0, 120));
  }
  return headings.slice(0, 50);
}

export function parseDocument({ filename, mime, content } = {}) {
  const startedAt = Date.now();
  const deadline = () => Date.now() - startedAt;
  const name = safeFilename(filename);
  const extension = extensionOf(name);
  const buffer = toBuffer(content);
  if (!buffer.length) throw fail('DOCUMENT_EMPTY', 'المستند فارغ.');
  if (buffer.length > DOCUMENT_LIMITS.maxBytes) {
    throw fail('DOCUMENT_TOO_LARGE', 'حجم المستند يتجاوز 256 كيلوبايت.');
  }
  const format = EXTENSION_FORMAT[extension];
  if (!format) throw fail('DOCUMENT_FORMAT_UNSUPPORTED', 'صيغة المستند غير مدعومة.');
  if (typeof mime === 'string' && /html|javascript|xml|svg|zip/.test(mime) && !['DOCX'].includes(format)) {
    throw fail('DOCUMENT_FORMAT_UNSUPPORTED', 'نوع MIME غير مسموح للمستند.');
  }
  let text = '';
  let hasTables = false;
  if (format === 'JSON') {
    let parsed;
    try { parsed = JSON.parse(buffer.toString('utf8')); } catch { throw fail('DOCUMENT_JSON_INVALID', 'محتوى JSON غير صالح.'); }
    text = JSON.stringify(parsed, null, 2);
    hasTables = Array.isArray(parsed) || (parsed && typeof parsed === 'object' && Object.values(parsed).some(Array.isArray));
  } else if (format === 'DOCX') {
    const entries = readZipEntries(buffer, DOCUMENT_LIMITS, deadline);
    const documentEntry = entries.find(entry => entry.name === 'word/document.xml');
    if (!documentEntry?.content) throw fail('DOCUMENT_DOCX_INVALID', 'مستند DOCX غير صالح.');
    text = stripDocxXml(documentEntry.content.toString('utf8'));
    hasTables = /<w:tbl[\s>]/.test(documentEntry.content.toString('utf8'));
  } else if (format === 'PDF_TEXT') {
    text = extractPdfText(buffer, DOCUMENT_LIMITS, deadline);
    if (!text || text.length < 8) {
      throw fail('DOCUMENT_PDF_NO_TEXT', 'ملف PDF بلا طبقة نصية؛ المستندات الممسوحة غير مدعومة.');
    }
  } else {
    text = buffer.toString('utf8');
    if (text.includes('\u0000')) throw fail('DOCUMENT_BINARY_REJECTED', 'محتوى ثنائي غير مدعوم في مستند نصي.');
    hasTables = /^\s*\|.+\|\s*$/m.test(text);
  }
  const truncated = text.length > DOCUMENT_LIMITS.maxTextChars;
  const bounded = truncated ? text.slice(0, DOCUMENT_LIMITS.maxTextChars) : text;
  const lines = bounded.split(/\r?\n/);
  const paragraphs = lines.filter(line => line.trim().length > 0).length;
  const headings = format === 'MARKDOWN' ? extractHeadings(bounded) : [];
  const sections = headings.length > 0 ? headings.length : Math.max(1, Math.min(paragraphs, DOCUMENT_LIMITS.maxSections));
  const clauses = countClauses(bounded);
  const injectionSuspected = INJECTION_PATTERNS.some(pattern => pattern.test(bounded));
  return Object.freeze({
    format,
    bytes: buffer.length,
    sections,
    paragraphs,
    clauses,
    headings,
    hasTables,
    truncated,
    injectionSuspected,
    textLength: text.length,
  });
}
