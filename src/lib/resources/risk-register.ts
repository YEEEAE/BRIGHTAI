// AI Risk Register XLSX — client-side builder with real Excel formulas.
//
// Formulas are generated with honest blanks: an empty likelihood/impact leaves
// Inherent Risk blank (IF(COUNTA(...)=0,"",...)), never a fake 0 that would
// read as "low risk". The same applies to residual risk. The file is built in
// xlsx.ts (no dependency) and downloads through the browser.

import { buildXlsx, type XlsxSheet, type XlsxRow } from './xlsx';
import { BANDS } from '../../data/resources/risk-calculator';

const HEADERS = [
  'Risk ID', 'Risk Name', 'Use Case', 'Business Owner', 'AI System', 'Data Classification', 'Risk Category',
  'Risk Description', 'Likelihood', 'Impact', 'Inherent Risk', 'Existing Controls', 'Control Effectiveness',
  'Residual Likelihood', 'Residual Impact', 'Residual Risk', 'Risk Owner', 'Mitigation Action', 'Due Date',
  'Status', 'Evidence', 'Review Date', 'Approval',
];

const DATA_CLASSES = ['عام', 'داخلي', 'سري', 'شخصي', 'حساس'];
const CATEGORIES = ['خصوصية', 'أمن', 'سلامة', 'تحيز', 'شفافية', 'مساءلة', 'استمرارية', 'امتثال', 'أخرى'];
const EFFECTIVENESS = ['قوية', 'جزئية', 'ضعيفة', 'غير مقيمة'];
const STATUSES = ['مفتوح', 'قيد المعالجة', 'مقبول', 'مغلق', 'متوقف'];
const APPROVALS = ['معتمد', 'مرفوض', 'بانتظار الاعتماد', 'غير مقيم'];

export interface RegisterRow {
  id: string; name: string; useCase: string; owner: string; system: string; dataClass: string; category: string;
  description: string; likelihood: number | ''; impact: number | ''; controls: string; effectiveness: string;
  residualLikelihood: number | ''; residualImpact: number | ''; riskOwner: string; action: string; due: string;
  status: string; evidence: string; review: string; approval: string;
}

const blankRow = (index: number): RegisterRow => ({
  id: `R-${String(index).padStart(3, '0')}`, name: '', useCase: '', owner: '', system: '', dataClass: 'داخلي',
  category: 'أمن', description: '', likelihood: '', impact: '', controls: '', effectiveness: 'غير مقيمة',
  residualLikelihood: '', residualImpact: '', riskOwner: '', action: '', due: '', status: 'مفتوح', evidence: '',
  review: '', approval: 'بانتظار الاعتماد',
});

/** A synthetic, clearly labelled example row. */
const EXAMPLE_ROW: RegisterRow = {
  id: 'R-001', name: 'تسرب بيانات العملاء في ملخص محادثة', useCase: 'UC-001: تلخيص طلبات الدعم', owner: 'إدارة خدمة العملاء',
  system: 'أداة محادثة مؤسسية', dataClass: 'شخصي', category: 'خصوصية',
  description: 'قد يعيد نموذج تجميعي بيانات عميل مدرجة في السياق عند إرسال الإجابة لموظف آخر.',
  likelihood: 3, impact: 4, controls: 'تصفية المدخلات + مراجعة بشرية قبل الإرسال', effectiveness: 'جزئية',
  residualLikelihood: 2, residualImpact: 3, riskOwner: 'مسؤول حماية البيانات', action: 'إضافة فحص مخرج للبيانات الشخصية واختباره بعينات',
  due: '2026-02-15', status: 'قيد المعالجة', evidence: 'نتيجة اختبار فحص المخرج (اصطناعي)', review: '2026-06-30', approval: 'بانتظار الاعتماد',
};

function rowCells(row: RegisterRow, index: number): XlsxRow {
  const r = index + 2; // header is row 1
  const formula = (col: string, expr: string) => ({ formula: expr });
  const cells = [
    { text: row.id, style: 0 }, { text: row.name }, { text: row.useCase }, { text: row.owner }, { text: row.system },
    { text: row.dataClass }, { text: row.category }, { text: row.description },
    row.likelihood === '' ? { text: '' } : { number: row.likelihood },
    row.impact === '' ? { text: '' } : { number: row.impact },
    formula('K', `IF(OR(I${r}="",J${r}=""),"",I${r}*J${r})`),
    { text: row.controls }, { text: row.effectiveness },
    row.residualLikelihood === '' ? { text: '' } : { number: row.residualLikelihood },
    row.residualImpact === '' ? { text: '' } : { number: row.residualImpact },
    formula('P', `IF(OR(N${r}="",O${r}=""),"",N${r}*O${r})`),
    { text: row.riskOwner }, { text: row.action }, { text: row.due }, { text: row.status }, { text: row.evidence },
    { text: row.review }, { text: row.approval },
  ];
  void formula;
  return { cells };
}

const instructionsSheet = (): XlsxSheet => {
  const lines: [string, string][] = [
    ['ما هذا الملف؟', 'سجل مخاطر الذكاء الاصطناعي — قالب BRIGHTAI بالعربية مع معادلات حقيقية وقوائم منسدلة وتنسيق شرطي.'],
    ['كيف أستخدمه؟', '1) املأ صفًا لكل خطر في ورقة Risk Register. 2) اختر الاحتمالية والأثر (1–5). 3) تُحسب الدرجة الأولى تلقائيًا. 4) حدّث الضابط وفعاليته. 5) قدّر المخاطر المتبقية بعد الضوابط.'],
    ['الاحتمالية (1–5)', '1 نادر · 2 محتمل · 3 ممكن · 4 مرجح · 5 شبه مؤكد'],
    ['الأثر (1–5)', '1 محدود · 2 ملحوظ · 3 متوسط · 4 جسيم · 5 حرج'],
    ['الدرجة الأولى', 'الاحتمالية × الأثر (1–25): 1–4 منخفض، 5–9 متوسط، 10–16 مرتفع، 17–25 حرج.'],
    ['المخاطر المتبقية', 'تقدير مستقل بعد الضوابط (احتمالية × أثر جديدان). لا يُخفّض الخطر لمجرد وجود ضابط.'],
    ['الخلايا الفارغة', 'لا تعرض المخاطر المنخفضة: الصف بلا احتمال/أثر يبقى فارغًا حتى تُملأ القيمتان.'],
    ['ورقة Risk Matrix', 'مصفوفة 5×5 مرجعية للقراءة والتصنيف.'],
    ['ورقة Mitigation Actions', 'إجراءات المعالجة مع المالك والموعد والدليل.'],
    ['ورقة Review Log', 'سجل المراجعات والقرارات.'],
    ['ورقة Example Data', 'صف مثال اصطناعي كامل؛ احذفه قبل الاستخدام الحقيقي.'],
    ['حدود الاستخدام', 'هذا القالب استرشادي داخلي؛ ليس حكمًا تنظيميًا ولا تقديمًا لامتثال جهة معينة.'],
    ['الترخيص', '© 2026 BRIGHTAI — CC BY 4.0 — https://brightai.live/resources/ai-risk-register-excel/'],
  ];
  return {
    name: 'Instructions',
    columns: [{ header: 'البند', width: 26 }, { header: 'الشرح', width: 96 }],
    rows: lines.map(([label, text]) => ({ cells: [{ text: label, style: 0 }, { text }] })),
    freezeHeader: true, rightToLeft: true,
  };
};

const matrixSheet = (): XlsxSheet => {
  const rows: XlsxRow[] = [];
  for (let likelihood = 5; likelihood >= 1; likelihood--) {
    const cells = [{ text: String(likelihood) }];
    for (let impact = 1; impact <= 5; impact++) {
      cells.push({ number: likelihood * impact, style: 0 } as never);
    }
    rows.push({ cells: [...cells] });
  }
  return {
    name: 'Risk Matrix', columns: [
      { header: 'الاحتمالية \\ الأثر', width: 18 }, { header: '1', width: 10 }, { header: '2', width: 10 },
      { header: '3', width: 10 }, { header: '4', width: 10 }, { header: '5', width: 10 },
    ],
    rows, freezeHeader: true, rightToLeft: true,
    conditionalFormats: [{
      range: 'B2:F6',
      rules: [
        { type: 'expression', formula: 'AND(B2>=17)', fill: 'FF4A1114' },
        { type: 'expression', formula: 'AND(B2>=10,B2<=16)', fill: 'FF3A1D10' },
        { type: 'expression', formula: 'AND(B2>=5,B2<=9)', fill: 'FF2A2A10' },
        { type: 'expression', formula: 'AND(B2>=1,B2<=4)', fill: 'FF12261A' },
      ],
    }],
  };
};

const riskRegisterSheet = (rows: RegisterRow[], blankCount = 30, includeExample = true): XlsxSheet => {
  const allRows = includeExample ? [EXAMPLE_ROW, ...rows] : rows;
  const padded = [...allRows, ...Array.from({ length: Math.max(0, blankCount - allRows.length) }, (_, i) => blankRow(allRows.length + i + 1))];
  const dataRows = padded.map((row, index) => rowCells(row, index));
  const lastRow = Math.max(dataRows.length + 1, 2);
  const validation = (col: string, list: string[]) => ({ range: `${col}2:${col}${lastRow + 40}`, list, title: 'قيمة غير صحيحة', message: 'اختر قيمة من القائمة المنسدلة.' });
  return {
    name: 'Risk Register', columns: HEADERS.map((header, i) => ({ header, width: [8, 26, 22, 18, 18, 14, 14, 34, 10, 10, 12, 24, 14, 12, 12, 12, 16, 30, 12, 14, 20, 12, 14][i] ?? 16 })),
    rows: dataRows, freezeHeader: true, autofilter: true, rightToLeft: true,
    validations: [
      validation('F', DATA_CLASSES), validation('G', CATEGORIES), validation('M', EFFECTIVENESS),
      validation('T', STATUSES), validation('W', APPROVALS),
      { range: `I2:I${lastRow + 40}`, list: ['1', '2', '3', '4', '5'], allowBlank: true, title: 'الاحتمالية', message: '1 نادر إلى 5 شبه مؤكد.' },
      { range: `J2:J${lastRow + 40}`, list: ['1', '2', '3', '4', '5'], allowBlank: true, title: 'الأثر', message: '1 محدود إلى 5 حرج.' },
      { range: `N2:N${lastRow + 40}`, list: ['1', '2', '3', '4', '5'], allowBlank: true, title: 'الاحتمالية بعد الضوابط', message: '1 إلى 5.' },
      { range: `O2:O${lastRow + 40}`, list: ['1', '2', '3', '4', '5'], allowBlank: true, title: 'الأثر بعد الضوابط', message: '1 إلى 5.' },
    ],
    conditionalFormats: [{
      range: `K2:K${lastRow + 40}`,
      rules: [
        { type: 'expression', formula: 'AND(ISNUMBER(K2),K2>=17)', fill: 'FF4A1114' },
        { type: 'expression', formula: 'AND(ISNUMBER(K2),K2>=10,K2<=16)', fill: 'FF3A1D10' },
        { type: 'expression', formula: 'AND(ISNUMBER(K2),K2>=5,K2<=9)', fill: 'FF2A2A10' },
        { type: 'expression', formula: 'AND(ISNUMBER(K2),K2>=1,K2<=4)', fill: 'FF12261A' },
      ],
    }, {
      range: `P2:P${lastRow + 40}`,
      rules: [
        { type: 'expression', formula: 'AND(ISNUMBER(P2),P2>=17)', fill: 'FF4A1114' },
        { type: 'expression', formula: 'AND(ISNUMBER(P2),P2>=10,P2<=16)', fill: 'FF3A1D10' },
        { type: 'expression', formula: 'AND(ISNUMBER(P2),P2>=5,P2<=9)', fill: 'FF2A2A10' },
        { type: 'expression', formula: 'AND(ISNUMBER(P2),P2>=1,P2<=4)', fill: 'FF12261A' },
      ],
    }],
  };
};

const mitigationSheet = (rows: RegisterRow[]): XlsxSheet => {
  const actions = rows.filter(row => row.action.trim() || row.name.trim());
  const header = ['Risk ID', 'المعالجة', 'المالك', 'الموعد', 'الحالة', 'الدليل المتوقع'];
  const data = (actions.length ? actions : [EXAMPLE_ROW]).map(row => ({ cells: [
    { text: row.id }, { text: row.action }, { text: row.riskOwner || row.owner }, { text: row.due },
    { text: row.status }, { text: row.evidence },
  ] }));
  return { name: 'Mitigation Actions', columns: header.map((h, i) => ({ header: h, width: [10, 40, 20, 14, 14, 30][i] })), rows: data, freezeHeader: true, autofilter: true, rightToLeft: true };
};

const reviewSheet = (): XlsxSheet => {
  return {
    name: 'Review Log',
    columns: [{ header: 'التاريخ', width: 14 }, { header: 'الخطر', width: 12 }, { header: 'نوع المراجعة', width: 18 }, { header: 'القرار', width: 26 }, { header: 'صاحب الصلاحية', width: 20 }, { header: 'الدليل', width: 30 }],
    rows: [{ cells: [{ text: '2026-12-28' }, { text: 'R-001' }, { text: 'مراجعة أولى' }, { text: 'متابعة خطة المعالجة' }, { text: 'لجنة الحوكمة (افتراضي)' }, { text: 'محضر اصطناعي للتوضيح' }] }],
    freezeHeader: true, rightToLeft: true,
  };
};

const exampleSheet = (): XlsxSheet => ({
  name: 'Example Data',
  columns: HEADERS.map(header => ({ header, width: 16 })),
  rows: [rowCells(EXAMPLE_ROW, 0)],
  freezeHeader: true, rightToLeft: true,
});

export interface RegisterDocumentInput {
  rows?: RegisterRow[];
  includeExample?: boolean;
}

export function blankRegisterRow(index: number): RegisterRow { return blankRow(index); }

export function buildRiskRegisterXlsx(input: RegisterDocumentInput = {}): Uint8Array {
  const rows = input.rows ?? [];
  const includeExample = input.includeExample ?? true;
  const sheets: XlsxSheet[] = [
    instructionsSheet(),
    riskRegisterSheet(rows, 30, includeExample),
    matrixSheet(),
    mitigationSheet(rows),
    reviewSheet(),
    exampleSheet(),
  ];
  return buildXlsx({ sheets, creator: 'BRIGHTAI' });
}

/** Parse a small CSV (the register rows exported from the page) back into rows. */
export function parseRegisterCsv(text: string): RegisterRow[] {
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (!lines.length) return [];
  const parseLine = (line: string): string[] => {
    const out: string[] = []; let field = ''; let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) { if (ch === '"') { if (line[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += ch; }
      else if (ch === '"') quoted = true;
      else if (ch === ',') { out.push(field); field = ''; }
      else field += ch;
    }
    out.push(field);
    return out;
  };
  const header = parseLine(lines[0]);
  const idx = (name: string) => header.indexOf(name);
  return lines.slice(1).map((line, i) => {
    const cells = parseLine(line);
    const at = (name: string) => cells[idx(name)] ?? '';
    return {
      id: at('Risk ID') || `R-${String(i + 1).padStart(3, '0')}`, name: at('Risk Name'), useCase: at('Use Case'), owner: at('Business Owner'),
      system: at('AI System'), dataClass: at('Data Classification') || 'داخلي', category: at('Risk Category') || 'أمن',
      description: at('Risk Description'), likelihood: at('Likelihood') ? Number(at('Likelihood')) as 1 | 2 | 3 | 4 | 5 : '',
      impact: at('Impact') ? Number(at('Impact')) as 1 | 2 | 3 | 4 | 5 : '', controls: at('Existing Controls'),
      effectiveness: at('Control Effectiveness') || 'غير مقيمة',
      residualLikelihood: at('Residual Likelihood') ? Number(at('Residual Likelihood')) as 1 | 2 | 3 | 4 | 5 : '',
      residualImpact: at('Residual Impact') ? Number(at('Residual Impact')) as 1 | 2 | 3 | 4 | 5 : '',
      riskOwner: at('Risk Owner'), action: at('Mitigation Action'), due: at('Due Date'), status: at('Status') || 'مفتوح',
      evidence: at('Evidence'), review: at('Review Date'), approval: at('Approval') || 'بانتظار الاعتماد',
    };
  });
}

export { BANDS };
