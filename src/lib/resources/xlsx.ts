// Minimal XLSX writer (browser runtime, no dependency) with real Excel
// formulas, list validations, conditional formatting rules, frozen panes,
// autofilter, RTL sheet view, and Arabic support.

import { zipStore } from './zip';

const xmlEscape = (value: string) => value
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

export interface XlsxColumn { header: string; width?: number; type?: 'text' | 'number' | 'formula' | 'date' }
export interface XlsxCell { text?: string; number?: number; formula?: string; style?: number }
export interface XlsxRow { cells: XlsxCell[]; height?: number }

export interface XlsxSheet {
  name: string;
  columns: XlsxColumn[];
  rows: XlsxRow[];
  freezeHeader?: boolean;
  autofilter?: boolean;
  validations?: { range: string; list: string[]; allowBlank?: boolean; title?: string; message?: string }[];
  conditionalFormats?: {
    range: string;
    rules: { type: 'expression'; formula: string; fill: string; font?: string }[];
  }[];
  rightToLeft?: boolean;
  /** Named sheet-local defined names for formulas that reference other sheets. */
  definedNames?: { name: string; ref: string }[];
}

export interface XlsxDocument {
  sheets: XlsxSheet[];
  creator?: string;
}

const stylesXml = (extra: { headerStyle: number }[] = []) => {
  void extra;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="4">
<font><sz val="11"/><name val="Arial"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/><family val="2"/></font>
<font><sz val="11"/><color rgb="FF1F2937"/><name val="Arial"/><family val="2"/></font>
<font><sz val="9"/><color rgb="FF6B7280"/><name val="Arial"/><family val="2"/></font>
</fonts>
<fills count="5">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF1F2430"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF3F4F6"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF2E6B4F"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFD5D9DE"/></left><right style="thin"><color rgb="FFD5D9DE"/></right><top style="thin"><color rgb="FFD5D9DE"/></top><bottom style="thin"><color rgb="FFD5D9DE"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4">
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"><alignment vertical="top" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
<dxfs count="4">
<dxf><font><color rgb="FFFFC2C6"/></font><fill><patternFill><bgColor rgb="FF4A1114"/></patternFill></fill></dxf>
<dxf><font><color rgb="FFFFB38A"/></font><fill><patternFill><bgColor rgb="FF3A1D10"/></patternFill></fill></dxf>
<dxf><font><color rgb="FFFFD479"/></font><fill><patternFill><bgColor rgb="FF2A2A10"/></patternFill></fill></dxf>
<dxf><font><color rgb="FF9FE6C8"/></font><fill><patternFill><bgColor rgb="FF12261A"/></patternFill></fill></dxf>
</dxfs>
</styleSheet>`;
};

const colLetter = (index: number): string => {
  let n = index + 1;
  let out = '';
  while (n > 0) { const rem = (n - 1) % 26; out = String.fromCharCode(65 + rem) + out; n = Math.floor((n - 1) / 26); }
  return out;
};

function cellXml(cell: XlsxCell, ref: string): string {
  const style = cell.style ?? 0;
  if (cell.formula !== undefined) {
    return `<c r="${ref}" s="${style}" t="str"><f>${xmlEscape(cell.formula)}</f><v></v></c>`;
  }
  if (cell.number !== undefined) return `<c r="${ref}" s="${style}"><v>${cell.number}</v></c>`;
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(cell.text ?? '')}</t></is></c>`;
}

function sheetXml(sheet: XlsxSheet): string {
  const cols = sheet.columns.map(col => `<col min="${col.width ? 0 : 0}" max="0"/>`);
  void cols;
  let dim = 1;
  const colXml = sheet.columns.map((column, index) => {
    const width = column.width ?? Math.max(14, Math.min(48, column.header.length + 6));
    void index;
    return `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`;
  }).join('');
  const headerRow = `<row r="1" ht="30" customHeight="1">${sheet.columns.map((column, index) => cellXml({ text: column.header, style: 1 }, `${colLetter(index)}1`)).join('')}</row>`;
  const bodyRows = sheet.rows.map((row, rowIndex) => {
    const r = rowIndex + 2;
    dim = r;
    const cells = row.cells.map((cell, colIndex) => cellXml(cell, `${colLetter(colIndex)}${r}`)).join('');
    const height = row.height ? ` ht="${row.height}" customHeight="1"` : '';
    return `<row r="${r}"${height}>${cells}</row>`;
  }).join('');
  // Data validations
  const validationXml = sheet.validations?.length ? `<dataValidations count="${sheet.validations.length}">${sheet.validations.map(v => {
    const list = `"${v.list.join(',')}"`;
    return `<dataValidation type="list" allowBlank="${v.allowBlank ? 1 : 0}" showErrorMessage="1" showInputMessage="1" errorTitle="${xmlEscape(v.title ?? 'قيمة غير صحيحة')}" error="${xmlEscape(v.message ?? 'اختر قيمة من القائمة.')}" sqref="${v.range}"><formula1>${xmlEscape(list)}</formula1></dataValidation>`;
  }).join('')}</dataValidations>` : '';
  const cfXml = sheet.conditionalFormats?.length ? `<conditionalFormatting sqref="${sheet.conditionalFormats[0].range}">${sheet.conditionalFormats[0].rules.map((rule, index) => `<cfRule type="expression" priority="${index + 1}" dxfId="${index}"><formula>${xmlEscape(rule.formula)}</formula></cfRule>`).join('')}</conditionalFormatting>` : '';
  const pane = sheet.freezeHeader
    ? `<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>`
    : '';
  const sheetViews = `<sheetViews><sheetView workbookViewId="0"${sheet.rightToLeft ? ' rightToLeft="1"' : ''}>${pane}</sheetView></sheetViews>`;
  const autofilter = sheet.autofilter ? `<autoFilter ref="A1:${colLetter(sheet.columns.length - 1)}${Math.max(1, dim)}"/>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${sheetViews}<sheetFormatPr defaultRowHeight="16"/><cols>${colXml}</cols><sheetData>${headerRow}${bodyRows}</sheetData>${autofilter}${cfXml}${validationXml}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/></worksheet>`;
}

export function buildXlsx(doc: XlsxDocument): Uint8Array {
  const sheetNames = doc.sheets.map(sheet => sheet.name.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
  const sheetXmls = doc.sheets.map(sheetXml);
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetNames.map((name, i) => `<sheet name="${xmlEscape(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`;
  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheetNames.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheetNames.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${sheetNames.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;
  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const entries = [
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rootRels },
    { name: 'xl/workbook.xml', data: workbook },
    { name: 'xl/_rels/workbook.xml.rels', data: wbRels },
    { name: 'xl/styles.xml', data: stylesXml() },
    ...sheetXmls.map((xml, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: xml })),
  ];
  return zipStore(entries);
}

export { colLetter };
