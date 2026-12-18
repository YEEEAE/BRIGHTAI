// R12.8.2-F — E1-01/E1-02 document parser resource-exhaustion hardening.
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, deflateSync } from 'node:zlib';
import {
  DOCUMENT_LIMITS, readZipEntries, extractPdfText, parseDocument,
} from '../src/server/ai/document-intelligence.mjs';

// Minimal ZIP builder (local header + data + central directory + EOCD).
function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const method = entry.method ?? 8;
    const data = method === 0 ? entry.data : deflateRawSync(entry.data);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    localParts.push(local, data);
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    centralParts.push(central);
    offset += local.length + data.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

test('ZIP entry count above the limit is rejected', () => {
  const buffer = buildZip([{ name: 'a.txt', data: Buffer.from('hello') }]);
  // Overwrite the EOCD count fields to 65 while keeping one real entry.
  const eocd = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  buffer.writeUInt16LE(65, eocd + 8);
  buffer.writeUInt16LE(65, eocd + 10);
  assert.throws(() => readZipEntries(buffer), error => error.code === 'DOCUMENT_ARCHIVE_LIMIT');
});

test('decompression bomb beyond per-entry bytes is rejected', () => {
  const big = Buffer.alloc(DOCUMENT_LIMITS.maxEntryBytes + 1024, 0x41);
  const buffer = buildZip([{ name: 'word/document.xml', data: big }]);
  // compressor output may legitimately be small; the ratio guard catches it first
  assert.throws(
    () => readZipEntries(buffer),
    error => ['DOCUMENT_COMPRESSION_RATIO_LIMIT', 'DOCUMENT_DECOMPRESSED_SIZE_LIMIT'].includes(error.code),
  );
});

test('abnormal compression ratio is rejected', () => {
  const zeros = Buffer.alloc(2 * 1024 * 1024, 0x00);
  const buffer = buildZip([{ name: 'word/document.xml', data: zeros }]);
  assert.throws(() => readZipEntries(buffer), error => error.code === 'DOCUMENT_COMPRESSION_RATIO_LIMIT');
});

test('malformed central directory and truncated local data are rejected', () => {
  const good = buildZip([{ name: 'a.txt', data: Buffer.from('hello') }]);
  const badCentral = Buffer.from(good);
  const cdOffset = badCentral.readUInt32LE(badCentral.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])) + 16);
  badCentral.writeUInt32LE(0xdeadbeef, cdOffset);
  assert.throws(() => readZipEntries(badCentral), error => error.code === 'DOCUMENT_ARCHIVE_CORRUPT');

  const truncated = buildZip([{ name: 'a.txt', data: Buffer.from('hello') }]).subarray(0, 40);
  assert.throws(
    () => parseDocument({ filename: 'broken.docx', content: truncated }),
    error => ['DOCUMENT_ARCHIVE_CORRUPT', 'DOCUMENT_DOCX_INVALID'].includes(error.code),
  );
});

test('PDF compressed stream expansion above the limit is rejected', () => {
  const expanded = deflateSync(Buffer.alloc(DOCUMENT_LIMITS.maxPdfStreamBytes + 4096, 0x20));
  const header = Buffer.from('%PDF-1.4\n1 0 obj << /Length 10 /Filter /FlateDecode >>\nstream\n', 'latin1');
  const footer = Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1');
  const pdf = Buffer.concat([header, expanded, footer]);
  assert.throws(() => extractPdfText(pdf), error => error.code === 'DOCUMENT_PDF_EXPANSION_LIMIT');
});

test('parse deadline throws on an exhausted parser', () => {
  const buffer = buildZip([{ name: 'a.txt', data: Buffer.from('hello') }]);
  const expired = () => 10_000;
  assert.throws(() => readZipEntries(buffer, DOCUMENT_LIMITS, expired), error => error.code === 'DOCUMENT_PARSE_TIMEOUT');
});

test('a valid bounded DOCX still parses', () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>الفصل الأول</w:t></w:r></w:p></w:body></w:document>';
  const buffer = buildZip([{ name: 'word/document.xml', data: Buffer.from(xml, 'utf8'), method: 0 }]);
  const parsed = parseDocument({ filename: 'policy.docx', content: buffer });
  assert.equal(parsed.format, 'DOCX');
  assert.equal(parsed.paragraphs, 1);
  assert.ok(parsed.sections >= 1);
});
