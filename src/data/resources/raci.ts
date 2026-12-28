// AI Governance RACI matrix — roles, activities, validation.
// One accountable owner per activity by default (single-accountable model).

export const RACI_ROLES = [
  { id: 'exec', title: 'الإدارة التنفيذية' },
  { id: 'aio', title: 'مسؤول الذكاء الاصطناعي' },
  { id: 'sec', title: 'الأمن السيبراني' },
  { id: 'dpo', title: 'حماية البيانات' },
  { id: 'legal', title: 'الإدارة القانونية' },
  { id: 'risk', title: 'إدارة المخاطر' },
  { id: 'it', title: 'تقنية المعلومات' },
  { id: 'owner', title: 'مالك حالة الاستخدام' },
  { id: 'reviewer', title: 'المراجع البشري' },
  { id: 'audit', title: 'التدقيق الداخلي' },
] as const;

export type RaciRole = typeof RACI_ROLES[number]['id'];
export type RaciCode = 'R' | 'A' | 'C' | 'I';

export const RACI_ACTIVITIES = [
  { id: 'approve_case', title: 'اعتماد حالة الاستخدام' },
  { id: 'assess_risk', title: 'تقييم المخاطر' },
  { id: 'review_data', title: 'مراجعة البيانات' },
  { id: 'select_vendor', title: 'اختيار المورد' },
  { id: 'approve_model', title: 'اعتماد النموذج' },
  { id: 'incident', title: 'معالجة الحوادث' },
  { id: 'review_output', title: 'مراجعة المخرجات' },
  { id: 'human_approval', title: 'الموافقة البشرية' },
  { id: 'updates', title: 'إدارة التحديثات' },
  { id: 'review_evidence', title: 'مراجعة الأدلة' },
  { id: 'stop_case', title: 'إيقاف حالة الاستخدام' },
] as const;

export type RaciActivity = typeof RACI_ACTIVITIES[number]['id'];
export type RaciMatrix = Partial<Record<RaciActivity, Partial<Record<RaciRole, RaciCode>>>>;

export interface RaciIssue {
  activity: RaciActivity;
  activityTitle: string;
  kind: 'missing_responsible' | 'missing_accountable' | 'multiple_accountable' | 'no_informed' | 'conflict';
  message: string;
  severity: 'error' | 'warning';
  roles?: RaciRole[];
}

export interface RaciValidation {
  valid: boolean;
  issues: RaciIssue[];
  stats: { activities: number; assigned: number; conflicts: number; warnings: number };
}

export function validateRaci(matrix: RaciMatrix, options: { singleAccountable?: boolean } = { singleAccountable: true }): RaciValidation {
  const issues: RaciIssue[] = [];
  let assigned = 0;
  for (const activity of RACI_ACTIVITIES) {
    const row = matrix[activity.id] ?? {};
    const r = (Object.entries(row) as [RaciRole, RaciCode][]).filter(([, code]) => code === 'R');
    const a = (Object.entries(row) as [RaciRole, RaciCode][]).filter(([, code]) => code === 'A');
    const c = (Object.entries(row) as [RaciRole, RaciCode][]).filter(([, code]) => code === 'C');
    const i = (Object.entries(row) as [RaciRole, RaciCode][]).filter(([, code]) => code === 'I');
    if (r.length) assigned++;
    if (!r.length) issues.push({ activity: activity.id, activityTitle: activity.title, kind: 'missing_responsible', severity: 'error', message: 'لا يوجد دور مسؤول عن التنفيذ (R).' });
    if (!a.length) issues.push({ activity: activity.id, activityTitle: activity.title, kind: 'missing_accountable', severity: 'error', message: 'لا يوجد صاحب اعتماد (A).' });
    if (options.singleAccountable && a.length > 1) {
      issues.push({ activity: activity.id, activityTitle: activity.title, kind: 'multiple_accountable', severity: 'error', roles: a.map(([role]) => role), message: 'أكثر من صاحب اعتماد في نموذج صاحب الاعتماد الواحد (A).' });
    }
    if (!i.length && !c.length) {
      issues.push({ activity: activity.id, activityTitle: activity.title, kind: 'no_informed', severity: 'warning', message: 'لا يوجد من يُستشار أو يُبلَّغ؛ قد ينعزل القرار.' });
    }
    // Conflict: the same role is both responsible and accountable on the same
    // activity is acceptable in small orgs, but flagged when an approver also
    // runs an activity that should be segregated (approval vs execution).
    const aRoles = new Set(a.map(([role]) => role));
    const rRoles = new Set(r.map(([role]) => role));
    const conflictPairs: [RaciRole, RaciRole][] = [['audit', 'owner'], ['audit', 'exec'], ['legal', 'owner']];
    for (const [left, right] of conflictPairs) {
      if (aRoles.has(left) && rRoles.has(right)) {
        issues.push({ activity: activity.id, activityTitle: activity.title, kind: 'conflict', severity: 'warning', roles: [left, right], message: 'تضارب محتمل: دور الرقابة المستقل يشترك في التنفيذ مع المالك.' });
      }
    }
  }
  return {
    valid: issues.filter(issue => issue.severity === 'error').length === 0,
    issues,
    stats: {
      activities: RACI_ACTIVITIES.length, assigned,
      conflicts: issues.filter(issue => issue.kind === 'conflict').length,
      warnings: issues.filter(issue => issue.severity === 'warning').length,
    },
  };
}

/** A defensible starting matrix: one accountable, one responsible per row. */
export const DEFAULT_RACI: RaciMatrix = {
  approve_case: { exec: 'A', owner: 'R', aio: 'C', risk: 'C', sec: 'C', dpo: 'C', legal: 'C', audit: 'I' },
  assess_risk: { risk: 'A', aio: 'R', owner: 'C', sec: 'C', dpo: 'C', audit: 'I' },
  review_data: { dpo: 'A', owner: 'R', sec: 'C', legal: 'C', it: 'C' },
  select_vendor: { it: 'A', aio: 'R', sec: 'C', dpo: 'C', legal: 'C', owner: 'I' },
  approve_model: { exec: 'A', aio: 'R', sec: 'C', risk: 'C', audit: 'I' },
  incident: { sec: 'A', it: 'R', aio: 'C', dpo: 'C', legal: 'C', exec: 'I', audit: 'I' },
  review_output: { reviewer: 'A', owner: 'R', aio: 'C', audit: 'I' },
  human_approval: { reviewer: 'A', owner: 'R', exec: 'I', audit: 'I' },
  updates: { it: 'A', aio: 'R', sec: 'C', owner: 'C', dpo: 'C' },
  review_evidence: { audit: 'A', aio: 'R', risk: 'C', exec: 'I' },
  stop_case: { exec: 'A', owner: 'R', sec: 'C', aio: 'C', audit: 'I' },
};
