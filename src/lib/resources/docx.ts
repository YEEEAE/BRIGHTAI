// Minimal DOCX (WordprocessingML) writer for Arabic documents, no dependency.
// Produces a valid .docx package: [Content_Types].xml, _rels/.rels,
// word/document.xml, word/styles.xml, word/_rels/document.xml.rels.

import { zipStore } from './zip';

const xmlEscape = (value: string) => value
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

export interface DocxBlock {
  kind: 'heading' | 'paragraph' | 'table' | 'list' | 'note' | 'spacer';
  text?: string;
  level?: number;
  items?: string[];
  header?: string[];
  rows?: string[][];
  bold?: boolean;
}

export interface DocxDocument {
  title: string;
  blocks: DocxBlock[];
  /** Optional document properties shown in Word's info panel. */
  subject?: string;
  creator?: string;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:bidi/><w:spacing w:after="160" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="40"/><w:szCs w:val="40"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/><w:szCs w:val="30"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="100"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style>
</w:styles>`;

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`;

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`;

const DOC_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

function runXml(text: string, options: { bold?: boolean } = {}): string {
  const lines = text.split('\n');
  return lines.map((line, index) => {
    const br = index ? '<w:br/>' : '';
    const rpr = options.bold ? '<w:rPr><w:b/><w:bCs/></w:rPr>' : '';
    return `<w:r>${rpr}${br ? `<w:br/>` : ''}<w:t xml:space="preserve">${xmlEscape(line)}</w:t></w:r>`;
  }).join('');
}

function paragraph(text: string, style?: string, options: { bold?: boolean; rtl?: boolean } = {}): string {
  const ppr = `<w:pPr><w:bidi/>${style ? `<w:pStyle w:val="${style}"/>` : ''}<w:jc w:val="right"/></w:pPr>`;
  return `<w:p>${ppr}${runXml(text, options)}</w:p>`;
}

function tableXml(header: string[] | undefined, rows: string[][]): string {
  const width = 9360;
  const columns = Math.max(header?.length ?? 0, ...rows.map(r => r.length), 1);
  const cellWidth = Math.floor(width / columns);
  const border = `<w:tblBorders><w:top w:val="single" w:sz="6" w:color="B7BCC2"/><w:left w:val="single" w:sz="6" w:color="B7BCC2"/><w:bottom w:val="single" w:sz="6" w:color="B7BCC2"/><w:right w:val="single" w:sz="6" w:color="B7BCC2"/><w:insideH w:val="single" w:sz="6" w:color="D5D9DE"/><w:insideV w:val="single" w:sz="6" w:color="D5D9DE"/></w:tblBorders>`;
  const rowXml = (cells: string[], isHeader: boolean) => {
    const padded = Array.from({ length: columns }, (_, i) => cells[i] ?? '');
    const cell = (text: string) => `<w:tc><w:tcPr><w:tcW w:w="${cellWidth}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${isHeader ? '1F2430' : 'FFFFFF'}"/><w:vAlign w:val="top"/></w:tcPr><w:p><w:pPr><w:bidi/><w:jc w:val="right"/></w:pPr><w:r><w:rPr>${isHeader ? '<w:b/><w:bCs/><w:color w:val="FFFFFF"/>' : ''}</w:rPr><w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r></w:p></w:tc>`;
    return `<w:tr>${isHeader ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${padded.map(cell).join('')}</w:tr>`;
  };
  const headerXml = header?.length ? rowXml(header, true) : '';
  const bodyXml = rows.map(row => rowXml(row, false)).join('');
  const tblPr = `<w:tblPr><w:tblW w:w="${width}" w:type="dxa"/><w:bidiVisual/>${border}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${Array.from({ length: columns }, () => `<w:gridCol w:w="${cellWidth}"/>`).join('')}</w:tblGrid>`;
  return `<w:tbl>${tblPr}${headerXml}${bodyXml}</w:tbl>`;
}

export function buildDocx(doc: DocxDocument): Uint8Array {
  const parts: string[] = [];
  parts.push(paragraph(doc.title, 'Title', { bold: true }));
  for (const block of doc.blocks) {
    switch (block.kind) {
      case 'heading':
        parts.push(paragraph(block.text ?? '', block.level === 1 ? 'Heading1' : 'Heading2', { bold: true }));
        break;
      case 'paragraph':
        parts.push(paragraph(block.text ?? '', undefined, { bold: block.bold }));
        break;
      case 'note':
        parts.push(paragraph(block.text ?? '', undefined, { bold: false }));
        break;
      case 'list': {
        const items = (block.items ?? []).map(item => paragraph(`• ${item}`, undefined));
        parts.push(...items);
        break;
      }
      case 'table':
        parts.push(tableXml(block.header, block.rows ?? []));
        parts.push(paragraph('', undefined));
        break;
      case 'spacer':
        parts.push(paragraph('', undefined));
        break;
    }
  }
  const sectPr = `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/><w:cols w:space="708"/><w:docGrid w:linePitch="360"/></w:sectPr>`;
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${parts.join('')}${sectPr}</w:body></w:document>`;
  const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const coreXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>${xmlEscape(doc.title)}</dc:title><dc:creator>${xmlEscape(doc.creator ?? 'BRIGHTAI')}</dc:creator><dc:subject>${xmlEscape(doc.subject ?? '')}</dc:subject><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
  return zipStore([
    { name: '[Content_Types].xml', data: CONTENT_TYPES },
    { name: '_rels/.rels', data: ROOT_RELS },
    { name: 'word/document.xml', data: documentXml },
    { name: 'word/styles.xml', data: STYLES },
    { name: 'word/_rels/document.xml.rels', data: DOC_RELS },
    { name: 'docProps/core.xml', data: coreXml },
  ]);
}
