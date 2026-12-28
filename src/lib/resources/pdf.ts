// Minimal Arabic-capable PDF writer (browser runtime, no dependency).
//
// - Embeds the project's IBM Plex Sans Arabic TTF (OFL) as a Type0 /
//   Identity-H CID font with a ToUnicode CMap, so text is real (copyable and
//   searchable) and glyphs use the font's glyph numbers.
// - Arabic is shaped to presentation forms and reversed per run for visual
//   (LTR) order by arabic-shaping.ts.
// - Object ids are assigned up front; each object is serialized with an exact
//   byte length so the xref table is valid.

import { shapeText, shapeToVisual, hasArabic, logicalForPresentationForm } from './arabic-shaping';

const enc = new TextEncoder();

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN_X = 52;
const MARGIN_TOP = 56;
const MARGIN_BOTTOM = 60;
const CONTENT_W = PAGE_W - MARGIN_X * 2;

export interface PdfBlock {
  kind: 'heading' | 'paragraph' | 'rule' | 'tableRow' | 'bullet' | 'space' | 'keyValue';
  text?: string;
  level?: number;
  cells?: string[];
}
export interface PdfDocument {
  title: string;
  subtitle?: string;
  footer?: string;
  blocks: PdfBlock[];
}

interface FontMeta {
  cmap: Map<number, number>;
  advances: Map<number, number>;
  unitsPerEm: number;
  ascent: number;
  descent: number;
}

export function parseTrueType(buffer: Uint8Array): FontMeta {
  const dv = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const numTables = dv.getUint16(4);
  const tables = new Map<string, { offset: number; length: number }>();
  for (let i = 0; i < numTables; i++) {
    const at = 12 + i * 16;
    const tag = String.fromCharCode(buffer[at], buffer[at + 1], buffer[at + 2], buffer[at + 3]);
    tables.set(tag, { offset: dv.getUint32(at + 8), length: dv.getUint32(at + 12) });
  }
  const head = tables.get('head'), maxp = tables.get('maxp'), hhea = tables.get('hhea');
  const hmtx = tables.get('hmtx'), cmapTable = tables.get('cmap');
  if (!head || !maxp || !hhea || !hmtx || !cmapTable) throw new Error('font-tables-missing');
  const unitsPerEm = dv.getUint16(head.offset + 18);
  const ascent = dv.getInt16(hhea.offset + 4);
  const descent = dv.getInt16(hhea.offset + 6);
  const numGlyphs = dv.getUint16(maxp.offset + 4);
  const numHMetrics = dv.getUint16(hhea.offset + 34);
  const cmap = new Map<number, number>();
  const cmapOff = cmapTable.offset;
  const nSub = dv.getUint16(cmapOff + 2);
  let best: { offset: number; format: number } | null = null;
  for (let i = 0; i < nSub; i++) {
    const rec = cmapOff + 4 + i * 8;
    const platform = dv.getUint16(rec), encoding = dv.getUint16(rec + 2);
    const offset = cmapOff + dv.getUint32(rec + 4);
    const format = dv.getUint16(offset);
    const unicode = (platform === 3 && (encoding === 1 || encoding === 10)) || platform === 0;
    if (unicode && (format === 4 || format === 12)) {
      best = { offset, format };
      if (format === 12) break;
    }
  }
  if (best?.format === 4) {
    const o = best.offset;
    const segCount = dv.getUint16(o + 6) / 2;
    const endCodes = o + 14;
    const startCodes = endCodes + segCount * 2 + 2;
    const idDeltas = startCodes + segCount * 2;
    const idRange = idDeltas + segCount * 2;
    for (let s = 0; s < segCount; s++) {
      const end = dv.getUint16(endCodes + s * 2);
      const start = dv.getUint16(startCodes + s * 2);
      const delta = dv.getInt16(idDeltas + s * 2);
      const rangeOffset = dv.getUint16(idRange + s * 2);
      for (let cp = start; cp <= end && cp !== 0xffff; cp++) {
        let gid: number;
        if (rangeOffset === 0) gid = (cp + delta) & 0xffff;
        else {
          const addr = idRange + s * 2 + rangeOffset + (cp - start) * 2;
          const g = dv.getUint16(addr);
          gid = g === 0 ? 0 : (g + delta) & 0xffff;
        }
        if (gid !== 0) cmap.set(cp, gid);
      }
    }
  } else if (best?.format === 12) {
    const o = best.offset;
    const groups = dv.getUint32(o + 12);
    for (let g = 0; g < groups; g++) {
      const at = o + 16 + g * 12;
      const start = dv.getUint32(at), end = dv.getUint32(at + 4), startGid = dv.getUint32(at + 8);
      if (end - start > 0x20000) continue;
      for (let cp = start; cp <= end; cp++) cmap.set(cp, startGid + (cp - start));
    }
  }
  const advances = new Map<number, number>();
  const defaultAdvance = dv.getUint16(hmtx.offset);
  for (let gid = 0; gid < numGlyphs; gid++) {
    advances.set(gid, gid < numHMetrics ? dv.getUint16(hmtx.offset + gid * 4) : defaultAdvance);
  }
  return { cmap, advances, unitsPerEm, ascent, descent };
}

const hex = (n: number) => n.toString(16).toUpperCase().padStart(4, '0');

/** Shape a string for visual (LTR) drawing and return glyph ids. */
function glyphIds(text: string, font: FontMeta): number[] {
  const visual = hasArabic(text) ? shapeToVisual(text) : text;
  const ids: number[] = [];
  for (const ch of visual) {
    const cp = ch.codePointAt(0)!;
    const gid = font.cmap.get(cp);
    ids.push(gid ?? font.cmap.get(0x25a1) ?? 0);
  }
  return ids;
}

function shapedLine(text: string, size: number, font: FontMeta): GlyphLine {
  const shaped = shapeText(text);
  const advance = (cp: number) => ((font.advances.get(font.cmap.get(cp) ?? 0) ?? 0) / font.unitsPerEm) * size;
  const visualWidths = shaped.visual.map(item => advance(item.cp));
  const visualOffsets: number[] = [];
  let width = 0;
  for (const advance of visualWidths) { visualOffsets.push(width); width += advance; }
  return {
    text,
    glyphs: shaped.logical.map(item => font.cmap.get(item.cp) ?? font.cmap.get(0x25a1) ?? 0),
    positions: shaped.logical.map(item => visualOffsets[item.visualIndex] ?? 0),
    advances: shaped.logical.map(item => advance(item.cp)),
    width,
  };
}

interface GlyphLine { text: string; glyphs: number[]; positions: number[]; advances: number[]; width: number }
function wrap(text: string, size: number, width: number, font: FontMeta): GlyphLine[] {
  const words = text.normalize('NFC').split(/\s+/u).filter(Boolean);
  const lines: GlyphLine[] = [];
  let currentText = '';
  const makeLine = (value: string): GlyphLine => shapedLine(value, size, font);
  for (const word of words) {
    const candidate = currentText ? `${currentText} ${word}` : word;
    const candidateLine = makeLine(candidate);
    if (currentText && candidateLine.width > width) {
      lines.push(makeLine(currentText));
      currentText = word;
    } else {
      currentText = candidate;
    }
  }
  if (currentText) lines.push(makeLine(currentText));
  return lines;
}

interface Draw { x: number; y: number; size: number; text: string; glyphs: number[]; positions: number[]; advances: number[]; bold: boolean; color: [number, number, number] }
interface LayoutPage { draws: Draw[]; rules: number[] }

function layout(doc: PdfDocument, regular: FontMeta, bold: FontMeta): LayoutPage[] {
  const pages: LayoutPage[] = [{ draws: [], rules: [] }];
  let page = pages[0];
  let y = PAGE_H - MARGIN_TOP;
  const pushPage = () => {
    page = { draws: [], rules: [] };
    pages.push(page);
    y = PAGE_H - MARGIN_TOP;
  };
  const ensure = (needed: number) => { if (y - needed < MARGIN_BOTTOM) pushPage(); };

  const drawLines = (lines: GlyphLine[], size: number, lineHeight: number, options: { bold?: boolean; color?: [number, number, number]; indent?: number; ruleAfter?: boolean; bullet?: boolean } = {}) => {
    for (const line of lines) {
      ensure(size * lineHeight);
      page.draws.push({
        x: MARGIN_X + (options.indent ?? 0) + (hasArabic(line.text) ? CONTENT_W - line.width : 0),
        y, size, text: line.text, glyphs: line.glyphs, positions: line.positions, advances: line.advances,
        bold: options.bold ?? false, color: options.color ?? [0.12, 0.12, 0.12],
      });
      y -= size * lineHeight;
    }
    if (options.bullet) { /* bullet marker is part of the text */ }
    if (options.ruleAfter) { page.rules.push(y + size * 0.4); y -= 6; }
  };

  if (doc.title) {
    const lines = wrap(doc.title, 21, CONTENT_W, bold);
    for (const line of lines) {
      ensure(21 * 1.7);
      page.draws.push({ x: MARGIN_X + (hasArabic(line.text) ? CONTENT_W - line.width : 0), y, size: 21, text: line.text, glyphs: line.glyphs, positions: line.positions, advances: line.advances, bold: true, color: [0.09, 0.09, 0.09] });
      y -= 21 * 1.55;
    }
    y -= 2;
    page.rules.push(y + 8);
    y -= 14;
  }
  if (doc.subtitle) {
    drawLines(wrap(doc.subtitle, 10.5, CONTENT_W, regular), 10.5, 1.75, { color: [0.38, 0.38, 0.38] });
    y -= 8;
  }

  for (const block of doc.blocks) {
    switch (block.kind) {
      case 'heading': {
        const size = block.level === 1 ? 15.5 : 12.5;
        y -= size * 0.55;
        ensure(size * 2.4);
        const lines = wrap(block.text ?? '', size, CONTENT_W, bold);
        for (const line of lines) {
          ensure(size * 1.9);
          page.draws.push({ x: MARGIN_X + (hasArabic(line.text) ? CONTENT_W - line.width : 0), y, size, text: line.text, glyphs: line.glyphs, positions: line.positions, advances: line.advances, bold: true, color: [0.08, 0.08, 0.08] });
          y -= size * 1.5;
        }
        y -= size * 0.35;
        break;
      }
      case 'rule': ensure(14); page.rules.push(y); y -= 14; break;
      case 'space': y -= 10; break;
      case 'bullet': {
        const size = 10.5;
        const lines = wrap(block.text ?? '', size, CONTENT_W - 16, regular);
        if (!lines.length) break;
        ensure(size * 1.8 * lines.length + 4);
        page.draws.push({ x: MARGIN_X + CONTENT_W - 6, y, size, text: '•', glyphs: [regular.cmap.get(0x2022) ?? 0], positions: [0], advances: [size], bold: false, color: [0.25, 0.25, 0.25] });
        drawLines(lines, size, 1.8, { indent: 12 });
        break;
      }
      case 'tableRow':
      case 'keyValue': {
        const cells = (block.cells ?? []).filter(c => c !== undefined);
        if (!cells.length) break;
        const size = 9.6;
        const head = wrap(cells[0] ?? '', size, CONTENT_W, regular);
        ensure(size * 1.7 * head.length + 6);
        drawLines(head, size, 1.6, { bold: true, color: [0.1, 0.1, 0.1] });
        for (let c = 1; c < cells.length; c++) {
          for (const paragraph of cells[c].split('\n')) {
            drawLines(wrap(paragraph, size, CONTENT_W - 14, regular), size, 1.7, { indent: 10, color: [0.22, 0.22, 0.22] });
          }
        }
        y -= 5;
        break;
      }
      default: {
        const size = 10.8;
        for (const paragraph of (block.text ?? '').split('\n')) {
          if (!paragraph.trim()) { y -= 8; continue; }
          drawLines(wrap(paragraph, size, CONTENT_W, regular), size, 1.85, { color: [0.14, 0.14, 0.14] });
          y -= 4;
        }
      }
    }
  }
  return pages;
}

function buildContentStream(pageLayout: LayoutPage, font: FontMeta, pageNo: number, total: number, footer: string | undefined): string {
  void font;
  const ops: string[] = [];
  for (const rule of pageLayout.rules) {
    ops.push(`0.82 0.84 0.86 RG 0.6 w ${MARGIN_X} ${rule.toFixed(2)} m ${(PAGE_W - MARGIN_X).toFixed(2)} ${rule.toFixed(2)} l S`);
  }
  for (const draw of pageLayout.draws) {
    const [r, g, b] = draw.color;
    const array: string[] = [];
    for (let i = 0; i < draw.glyphs.length; i++) {
      array.push(`<${hex(draw.glyphs[i])}>`);
      if (i + 1 < draw.glyphs.length) {
        const cursor = draw.positions[i] + draw.advances[i];
        const next = draw.positions[i + 1];
        array.push(((cursor - next) / draw.size * 1000).toFixed(2));
      }
    }
    const x = draw.x + (draw.positions[0] ?? 0);
    ops.push(`/Span << /ActualText ${pdfString(draw.text)} >> BDC BT /${draw.bold ? 'F2' : 'F1'} ${draw.size.toFixed(2)} Tf ${r.toFixed(2)} ${g.toFixed(2)} ${b.toFixed(2)} rg 1 0 0 1 ${x.toFixed(2)} ${draw.y.toFixed(2)} Tm [${array.join(' ')}] TJ ET EMC`);
  }
  if (footer) {
    const text = `${footer}  ${pageNo} / ${total}`;
    const size = 8.2;
    const glyphs = glyphIds(text, font);
    ops.push(`BT /F1 ${size} Tf 0.42 0.42 0.42 rg 1 0 0 1 ${MARGIN_X.toFixed(2)} 26 Tm <${glyphs.map(hex).join('')}> Tj ET`);
  }
  return ops.join('\n');
}

function toUnicodeCMap(font: FontMeta): string {
  const gidToText = new Map<number, string>();
  for (const [cp, gid] of font.cmap) {
    const mapped = logicalForPresentationForm(cp) ?? String.fromCodePoint(cp);
    if (!gidToText.has(gid) || mapped.length > (gidToText.get(gid)?.length ?? 0)) gidToText.set(gid, mapped);
  }
  const gids = [...gidToText.keys()].sort((a, b) => a - b);
  const blocks: string[] = [];
  for (let i = 0; i < gids.length; i += 100) {
    const group = gids.slice(i, i + 100);
    blocks.push(`${group.length} beginbfchar`);
    for (const gid of group) {
      const unicode = [...gidToText.get(gid)!].map(ch => {
        const cp = ch.codePointAt(0)!;
        if (cp <= 0xffff) return hex(cp);
        const scalar = cp - 0x10000;
        return hex(0xd800 + (scalar >> 10)) + hex(0xdc00 + (scalar & 0x3ff));
      }).join('');
      blocks.push(`<${hex(gid)}> <${unicode}>`);
    }
    blocks.push('endbfchar');
  }
  return `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange ${blocks.join(' ')} endcmap CMapName currentdict /CMap defineresource pop end end`;
}

async function fetchFont(path: string): Promise<Uint8Array> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`font-unavailable:${path}`);
  return new Uint8Array(await response.arrayBuffer());
}

export async function buildPdf(doc: PdfDocument): Promise<Uint8Array> {
  const regularData = await fetchFont('/fonts/plex-arabic-400.ttf');
  let boldData: Uint8Array;
  try { boldData = await fetchFont('/fonts/plex-arabic-600.ttf'); }
  catch { boldData = regularData; }
  const regular = parseTrueType(regularData);
  const bold = parseTrueType(boldData);
  const pages = layout(doc, regular, bold);

  // Object ids:
  // 1 catalog | 2 pages | 3 + i*2 page, 4 + i*2 content
  // then: F1, F2 (Type0), CID1, CID2, FontFile2 x2, ToUnicode x2, descriptors x2, info
  const pageCount = pages.length;
  const base = 3;
  const idPage = (i: number) => base + i * 2;
  const idContent = (i: number) => base + i * 2 + 1;
  let next = base + pageCount * 2;
  const idF1 = next++, idF2 = next++;
  const idCid1 = next++, idCid2 = next++;
  const idFile1 = next++, idFile2 = next++;
  const idCmap1 = next++, idCmap2 = next++;
  const idDesc1 = next++, idDesc2 = next++;
  const idInfo = next++;

  const objects = new Map<number, Uint8Array | string>();
  const stream = (body: Uint8Array | string, extra = '') => {
    const bytes = typeof body === 'string' ? enc.encode(body) : body;
    const head = enc.encode(`<< /Length ${bytes.length}${extra ? ' ' + extra : ''} >>\nstream\n`);
    const tail = enc.encode('\nendstream');
    const out = new Uint8Array(head.length + bytes.length + tail.length);
    out.set(head, 0); out.set(bytes, head.length); out.set(tail, head.length + bytes.length);
    return out;
  };

  objects.set(1, '<< /Type /Catalog /Pages 2 0 R >>');
  objects.set(2, `<< /Type /Pages /Kids [${Array.from({ length: pageCount }, (_, i) => `${idPage(i)} 0 R`).join(' ')}] /Count ${pageCount} >>`);
  for (let i = 0; i < pageCount; i++) {
    objects.set(idPage(i), `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${idF1} 0 R /F2 ${idF2} 0 R >> >> /Contents ${idContent(i)} 0 R >>`);
    objects.set(idContent(i), stream(buildContentStream(pages[i], regular, i + 1, pageCount, doc.footer)));
  }
  const fontObj = (cid: number, cmap: number) => `<< /Type /Font /Subtype /Type0 /BaseFont /IBMPlexSansArabic /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${cmap} 0 R >>`;
  const cidFont = (desc: number, font: FontMeta) => {
    const widths = [...font.advances.entries()].sort(([a], [b]) => a - b)
      .map(([, advance]) => Math.round(advance / font.unitsPerEm * 1000)).join(' ');
    return `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /IBMPlexSansArabic /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /DW 1000 /W [0 [${widths}]] /CIDToGIDMap /Identity >>`;
  };
  const descriptor = (file: number) => `<< /Type /FontDescriptor /FontName /IBMPlexSansArabic /Flags 4 /FontBBox [-500 -300 1600 1100] /ItalicAngle 0 /Ascent 950 /Descent -250 /CapHeight 700 /StemV 80 /FontFile2 ${file} 0 R >>`;
  objects.set(idF1, fontObj(idCid1, idCmap1));
  objects.set(idF2, fontObj(idCid2, idCmap2));
  objects.set(idCid1, cidFont(idDesc1, regular));
  objects.set(idCid2, cidFont(idDesc2, bold));
  objects.set(idFile1, stream(regularData, `/Length1 ${regularData.length}`));
  objects.set(idFile2, stream(boldData, `/Length1 ${boldData.length}`));
  objects.set(idCmap1, stream(toUnicodeCMap(regular)));
  objects.set(idCmap2, stream(toUnicodeCMap(bold)));
  objects.set(idDesc1, descriptor(idFile1));
  objects.set(idDesc2, descriptor(idFile2));
  objects.set(idInfo, `<< /Title ${pdfString(doc.title)} /Producer (BRIGHTAI) /Creator (BRIGHTAI resource tools) >>`);

  const chunks: Uint8Array[] = [];
  const offsets: number[] = new Array(next).fill(0);
  let pos = 0;
  const push = (value: Uint8Array | string) => { const b = typeof value === 'string' ? enc.encode(value) : value; chunks.push(b); pos += b.length; };
  push('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n');
  for (let id = 1; id < next; id++) {
    offsets[id] = pos;
    push(`${id} 0 obj\n`);
    const obj = objects.get(id);
    if (obj === undefined) throw new Error(`missing-object:${id}`);
    push(obj);
    push('\nendobj\n');
  }
  const xrefAt = pos;
  let xref = `xref\n0 ${next}\n0000000000 65535 f \n`;
  for (let id = 1; id < next; id++) xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  push(xref);
  push(`trailer\n<< /Size ${next} /Root 1 0 R /Info ${idInfo} 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);

  const out = new Uint8Array(pos);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

function pdfString(text: string): string {
  // UTF-16BE with BOM so non-ASCII survives.
  let out = '<FEFF';
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (cp > 0xffff) {
      const v = cp - 0x10000;
      out += (0xd800 + (v >> 10)).toString(16).toUpperCase().padStart(4, '0');
      out += (0xdc00 + (v & 0x3ff)).toString(16).toUpperCase().padStart(4, '0');
    } else out += cp.toString(16).toUpperCase().padStart(4, '0');
  }
  return out + '>';
}
