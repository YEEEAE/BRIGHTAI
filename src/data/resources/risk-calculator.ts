// AI Risk Assessment Calculator — pure model.
//
// A 5×5 likelihood × impact matrix (inherent score 1–25) plus additive hazard
// signals for data sensitivity, autonomy, human review, controls, monitoring,
// detectability and impact on individuals. The matrix is explanatory, not a
// validated statistical model: it provides a documented, repeatable internal
// classification. Residual risk is scored independently after controls.

export type Probability = 1 | 2 | 3 | 4 | 5;
export type Impact = 1 | 2 | 3 | 4 | 5;

export const LIKELIHOOD_LABELS: Record<number, string> = {
  1: 'نادر', 2: 'محتمل', 3: 'ممكن', 4: 'مرجح', 5: 'شبه مؤكد',
};
export const IMPACT_LABELS: Record<number, string> = {
  1: 'محدود', 2: 'ملحوظ', 3: 'متوسط', 4: 'جسيم', 5: 'حرج',
};

export interface RiskInputs {
  useCase: string; // free text label, kept client-side
  likelihood: Probability;
  impact: Impact;
  dataSensitivity: 'public' | 'internal' | 'confidential' | 'personal' | 'sensitive';
  autonomy: 'suggestion' | 'assisted' | 'automated' | 'autonomous';
  humanReview: 'always' | 'conditional' | 'exception' | 'none';
  controls: 'strong' | 'partial' | 'weak' | 'none';
  monitoring: 'continuous' | 'periodic' | 'reactive' | 'none';
  detectability: 'immediate' | 'days' | 'weeks' | 'difficult';
  individualsImpact: 'none' | 'low' | 'moderate' | 'high' | 'severe';
}

export interface ResidualInputs {
  residualLikelihood: Probability;
  residualImpact: Impact;
}

export type RiskBand = 'low' | 'medium' | 'high' | 'critical';

export const BANDS: { band: RiskBand; title: string; range: [number, number]; description: string }[] = [
  { band: 'low', title: 'منخفض', range: [1, 4], description: 'خطر محدود مع ممارسة روتينية؛ وثّق التقييم وأعد المراجعة دوريًا.' },
  { band: 'medium', title: 'متوسط', range: [5, 9], description: 'يحتاج ضوابط موثقة وخطة معالجة ومراجعة أقرب.' },
  { band: 'high', title: 'مرتفع', range: [10, 16], description: 'لا يُشغَّل دون ضوابط واعتماد صاحب صلاحية وخطة معالجة.' },
  { band: 'critical', title: 'حرج', range: [17, 25], description: 'توقّف عن التشغيل أو عالجه فورًا؛ يلزم قرار إدارة عليا ومراجعة بشرية.' },
];

export const bandFor = (score: number): RiskBand | null => {
  if (!Number.isFinite(score) || score < 1 || score > 25) return null;
  return (BANDS.find(band => score >= band.range[0] && score <= band.range[1])?.band as RiskBand) ?? null;
};

export const bandTitle = (band: RiskBand) => BANDS.find(b => b.band === band)?.title ?? '';
export const bandDescription = (band: RiskBand) => BANDS.find(b => b.band === band)?.description ?? '';

export interface RiskSignal { title: string; detail: string; points: number; kind: 'hazard' | 'mitigating' }

export interface RiskResult {
  inherent: number;
  band: RiskBand;
  bandTitle: string;
  bandDescription: string;
  signals: RiskSignal[];
  hazardPoints: number;
  mitigations: string[];
  escalation: 'none' | 'single_owner' | 'governance_committee' | 'management' | 'stop';
  escalationText: string;
  residual?: { score: number; band: RiskBand; bandTitle: string; delta: number; valid: boolean; note: string };
  matrix: { row: number; col: number }[];
  narrative: string[];
}

export const DATA_SENSITIVITY: Record<RiskInputs['dataSensitivity'], { title: string; points: number; detail: string }> = {
  public: { title: 'بيانات عامة', points: 0, detail: 'لا يترتب على استخدامها أثر حساس.' },
  internal: { title: 'بيانات داخلية', points: 1, detail: 'قد تكشف معلومات عن المنشأة.' },
  confidential: { title: 'بيانات سرية', points: 3, detail: 'أثر تجاري أو أمني كبير عند الكشف.' },
  personal: { title: 'بيانات شخصية', points: 3, detail: 'تُفعّل أحكام حماية البيانات الشخصية ونقل البيانات.' },
  sensitive: { title: 'بيانات مصنفة حساسة', points: 5, detail: 'استخدم هذا التصنيف فقط عند انطباق تعريف نظامي أو تصنيف معتمد لدى الجهة؛ لا يكفي كون البيانات مالية أو بيانات هوية وحده.' },
};

export const AUTONOMY: Record<RiskInputs['autonomy'], { title: string; points: number; detail: string }> = {
  suggestion: { title: 'اقتراح فقط', points: 0, detail: 'المخرج اقتراح يراجعه الإنسان قبل أي إجراء.' },
  assisted: { title: 'مساعدة', points: 1, detail: 'يساعد الأداة الإنسان في إنجاز الخطوة لكنه يقرر.' },
  automated: { title: 'تنفيذ تلقائي', points: 3, detail: 'تنفذ الأداة الإجراء دون موافقة فردية.' },
  autonomous: { title: 'استقلالي', points: 5, detail: 'تعمل الأداة بقرار ذاتي وتتخذ إجراءات مؤثرة.' },
};

export const HUMAN_REVIEW: Record<RiskInputs['humanReview'], { title: string; points: number; detail: string }> = {
  always: { title: 'مراجعة دائمة', points: 0, detail: 'كل مخرج مؤثر يمر بمراجعة بشرية موثقة.' },
  conditional: { title: 'مراجعة مشروطة', points: 1, detail: 'المراجعة تحدث حسب حالة أو حد أو عينة.' },
  exception: { title: 'استثناء فقط', points: 3, detail: 'المراجعة تحدث عند التصعيد فقط.' },
  none: { title: 'بلا مراجعة', points: 5, detail: 'لا توجد مراجعة بشرية منظمة.' },
};

export const CONTROLS: Record<RiskInputs['controls'], { title: string; points: number; detail: string }> = {
  strong: { title: 'ضوابط قوية', points: 0, detail: 'مُختبرة بفعالية وبدليل.' },
  partial: { title: 'ضوابط جزئية', points: 1, detail: 'مطبقة في بعض الحالات أو بلا اختبار كافٍ.' },
  weak: { title: 'ضوابط ضعيفة', points: 2, detail: 'موجودة شكليًا أو غير موثقة.' },
  none: { title: 'بلا ضوابط', points: 4, detail: 'لا توجد ضوابط موثوقة.' },
};

export const MONITORING: Record<RiskInputs['monitoring'], { title: string; points: number; detail: string }> = {
  continuous: { title: 'مراقبة مستمرة', points: 0, detail: 'متابعة مستمرة مع مؤشرات وتنبيهات.' },
  periodic: { title: 'مراقبة دورية', points: 1, detail: 'مراجعة دورية للسجلات والمؤشرات.' },
  reactive: { title: 'استجابة فقط', points: 2, detail: 'لا تُراجع إلا بعد شكو أو حادث.' },
  none: { title: 'بلا مراقبة', points: 4, detail: 'لا توجد متابعة منظمة.' },
};

export const DETECTABILITY: Record<RiskInputs['detectability'], { title: string; points: number; detail: string }> = {
  immediate: { title: 'فوري', points: 0, detail: 'يمكن اكتشاف الخطأ فورًا (مثل مراجعة قبل الإرسال).' },
  days: { title: 'خلال أيام', points: 1, detail: 'يظهر الخطأ خلال أيام.' },
  weeks: { title: 'خلال أسابيع', points: 2, detail: 'الاكتشاف يعتمد على شكوى أو مراجعة لاحقة.' },
  difficult: { title: 'صعب', points: 3, detail: 'قد يمر الخطأ دون أن يلاحَظ.' },
};

export const INDIVIDUALS_IMPACT: Record<RiskInputs['individualsImpact'], { title: string; points: number; detail: string }> = {
  none: { title: 'لا يوجد', points: 0, detail: 'لا يتأثر الأشخاص بقرار الأداة.' },
  low: { title: 'منخفض', points: 1, detail: 'أثر محدود يمكن تصحيحه.' },
  moderate: { title: 'متوسط', points: 2, detail: 'أثر على فرصة أو خدمة أو تصنيف.' },
  high: { title: 'مرتفع', points: 4, detail: 'أثر على حقوق أو مصلحة جوهرية.' },
  severe: { title: 'شديد', points: 5, detail: 'أثر على سلامة أو حقوق أساسية أو فئات ضعيفة.' },
};

export function scoreRisk(inputs: RiskInputs, residual?: ResidualInputs): RiskResult {
  const validate = (value: unknown, name: string) => {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 5) {
      throw new Error(`قيمة غير صالحة لـ ${name}: يجب أن تكون عددًا صحيحًا من 1 إلى 5.`);
    }
  };
  const validateChoice = (value: string, options: Record<string, unknown>, name: string) => {
    if (!Object.hasOwn(options, value)) throw new Error(`قيمة غير صالحة لـ ${name}.`);
  };
  validateChoice(inputs.dataSensitivity, DATA_SENSITIVITY, 'تصنيف البيانات');
  validateChoice(inputs.autonomy, AUTONOMY, 'مستوى الاستقلالية');
  validateChoice(inputs.humanReview, HUMAN_REVIEW, 'المراجعة البشرية');
  validateChoice(inputs.controls, CONTROLS, 'الضوابط');
  validateChoice(inputs.monitoring, MONITORING, 'المراقبة');
  validateChoice(inputs.detectability, DETECTABILITY, 'قابلية الاكتشاف');
  validateChoice(inputs.individualsImpact, INDIVIDUALS_IMPACT, 'الأثر على الأفراد');
  validate(inputs.likelihood, 'الاحتمالية');
  validate(inputs.impact, 'الأثر');
  const inherent = inputs.likelihood * inputs.impact;
  const band = bandFor(inherent)!;
  const signals: RiskSignal[] = [];
  const push = (points: number, title: string, detail: string) => {
    if (points > 0) signals.push({ title, detail, points, kind: 'hazard' });
  };
  // Hazard signals add context; they never silently reduce the inherent score.
  push(DATA_SENSITIVITY[inputs.dataSensitivity].points, DATA_SENSITIVITY[inputs.dataSensitivity].title, DATA_SENSITIVITY[inputs.dataSensitivity].detail);
  push(AUTONOMY[inputs.autonomy].points, AUTONOMY[inputs.autonomy].title, AUTONOMY[inputs.autonomy].detail);
  push(HUMAN_REVIEW[inputs.humanReview].points, HUMAN_REVIEW[inputs.humanReview].title, HUMAN_REVIEW[inputs.humanReview].detail);
  push(CONTROLS[inputs.controls].points, CONTROLS[inputs.controls].title, CONTROLS[inputs.controls].detail);
  push(MONITORING[inputs.monitoring].points, MONITORING[inputs.monitoring].title, MONITORING[inputs.monitoring].detail);
  push(DETECTABILITY[inputs.detectability].points, DETECTABILITY[inputs.detectability].title, DETECTABILITY[inputs.detectability].detail);
  push(INDIVIDUALS_IMPACT[inputs.individualsImpact].points, INDIVIDUALS_IMPACT[inputs.individualsImpact].title, INDIVIDUALS_IMPACT[inputs.individualsImpact].detail);
  const hazardPoints = signals.reduce((sum, signal) => sum + signal.points, 0);

  // Mitigation suggestions derived from the signals, not generic paragraphs.
  const mitigations: string[] = [];
  if (inputs.dataSensitivity === 'sensitive' || inputs.dataSensitivity === 'personal') {
    mitigations.push('قلّل البيانات الشخصية والحساسة إلى الحد الأدنى وأخفِ الهوية قبل الإرسال.');
    mitigations.push('تحقق من أساس المعالجة وملحق حماية البيانات مع المورد.');
  }
  if (inputs.dataSensitivity === 'confidential') mitigations.push('اعتمد أداة داخلية أو بوابة تحجب البيانات السرية.');
  if (inputs.autonomy === 'automated' || inputs.autonomy === 'autonomous') {
    mitigations.push('خفّض مستوى الاستقلالية إلى اقتراح أو مساعدة للقرارات المؤثرة.');
  }
  if (inputs.humanReview === 'none' || inputs.humanReview === 'exception') {
    mitigations.push('أضف مراجعة بشرية موثقة قبل التنفيذ وحدد من يملك رفض المخرج.');
  }
  if (inputs.controls === 'none' || inputs.controls === 'weak') {
    mitigations.push('طبّق ضابطًا محددًا (تصفية مدخل، فحص مخرج) واختبره بدليل.');
  }
  if (inputs.monitoring === 'none' || inputs.monitoring === 'reactive') {
    mitigations.push('أنشئ مراقبة دورية للسجلات مع مؤشرات اكتشاف.');
  }
  if (inputs.detectability === 'difficult' || inputs.detectability === 'weeks') {
    mitigations.push('أضف إجراء اكتشاف مبكر (مراجعة عينة، شكوى داخلية).');
  }
  if (inputs.individualsImpact === 'high' || inputs.individualsImpact === 'severe') {
    mitigations.push('أجرِ تقييم أثر على الأفراد وأدرجهم في قرار قبول الخطر.');
  }
  if (!mitigations.length) mitigations.push('حافظ على الضوابط الحالية ووثّق التقييم مع تاريخ مراجعة.');

  // Escalation guidance: inherent band plus hazard signals.
  let escalation: RiskResult['escalation'] = 'none';
  let escalationText = 'لا يلزم تصعيد إضافي ضمن المستوى الحالي.';
  if (band === 'critical' || hazardPoints >= 18) {
    escalation = 'stop';
    escalationText = 'قرار استرشادي: أوقف التشغيل أو علّق الحالة حتى اعتماد إدارة عليا ومراجعة بشرية.';
  } else if (band === 'high' || hazardPoints >= 12) {
    escalation = 'governance_committee';
    escalationText = 'قرار استرشادي: يُرفع إلى لجنة الحوكمة أو صاحب الصلاحية قبل التشغيل مع خطة معالجة.';
  } else if (band === 'medium' || hazardPoints >= 6) {
    escalation = 'single_owner';
    escalationText = 'قرار استرشادي: يملك المالك المعالجة ويوثّق الضابط وتاريخ المراجعة.';
  }

  let residualResult: RiskResult['residual'];
  if (residual) {
    validate(residual.residualLikelihood, 'الاحتمالية بعد الضوابط');
    validate(residual.residualImpact, 'الأثر بعد الضوابط');
    const score = residual.residualLikelihood * residual.residualImpact;
    const residualBand = bandFor(score)!;
    residualResult = {
      score, band: residualBand, bandTitle: bandTitle(residualBand), delta: score - inherent,
      valid: score <= inherent,
      note: score > inherent
        ? 'الدرجة المتبقية أعلى من المتأصلة؛ راجع المدخلات لأن تقديرًا بعد الضوابط يفترض عادةً ألا يتجاوز خط الأساس دون تغير في السياق.'
        : 'المخاطر المتبقية تُقدّر مستقلة بعد الضوابط؛ لا تُشتق تلقائيًا من وجود الضابط.',
    };
  }

  const narrative: string[] = [];
  narrative.push(`الدرجة الأولى = ${inputs.likelihood} × ${inputs.impact} = ${inherent} (${bandTitle(band)}).`);
  if (hazardPoints) narrative.push(`إشارات الخطر الإضافية = ${hazardPoints} نقطة (لا تُغيّر الدرجة الأولى؛ تُستخدم للتصعيد والتوصيات).`);
  narrative.push('التصنيف استرشادي داخلي وليس تقييمًا إحصائيًا أو حكمًا تنظيميًا.');
  if (band === 'critical' && hazardPoints < 6) narrative.push('حتى لو كانت إشارات الخطر منخفضة، الدرجة الأولى الحرجة تمنع تخفيض التصنيف تلقائيًا.');

  return {
    inherent, band, bandTitle: bandTitle(band), bandDescription: bandDescription(band),
    signals, hazardPoints, mitigations, escalation, escalationText,
    residual: residualResult,
    matrix: [{ row: inputs.likelihood, col: inputs.impact }],
    narrative,
  };
}

/** Build the 5×5 matrix grid for display: rows = likelihood, columns = impact. */
export function matrixGrid(): number[][] {
  return Array.from({ length: 5 }, (_, row) => Array.from({ length: 5 }, (_, col) => (row + 1) * (col + 1)));
}

export const RISK_OPTIONS = {
  likelihood: [1, 2, 3, 4, 5].map(v => ({ value: v, label: `${v} — ${LIKELIHOOD_LABELS[v]}` })),
  impact: [1, 2, 3, 4, 5].map(v => ({ value: v, label: `${v} — ${IMPACT_LABELS[v]}` })),
  sensitivity: Object.entries(DATA_SENSITIVITY).map(([value, v]) => ({ value, label: v.title })),
  autonomy: Object.entries(AUTONOMY).map(([value, v]) => ({ value, label: v.title })),
  humanReview: Object.entries(HUMAN_REVIEW).map(([value, v]) => ({ value, label: v.title })),
  controls: Object.entries(CONTROLS).map(([value, v]) => ({ value, label: v.title })),
  monitoring: Object.entries(MONITORING).map(([value, v]) => ({ value, label: v.title })),
  detectability: Object.entries(DETECTABILITY).map(([value, v]) => ({ value, label: v.title })),
  individualsImpact: Object.entries(INDIVIDUALS_IMPACT).map(([value, v]) => ({ value, label: v.title })),
};
