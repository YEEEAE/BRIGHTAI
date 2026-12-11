export interface TrialLifecycle {
  state: string;
  started_at: string | null;
  expires_at: string | null;
  read_only_until: string | null;
  remaining_ms: number | null;
  can_write: boolean;
  can_read: boolean;
  can_export: boolean;
}

export function trialStateLabel(state: string, purgeConfirmed = false) {
  switch (state) {
    case 'pending_consent': return 'بانتظار الموافقة';
    case 'pending_verification': return 'بانتظار التحقق';
    case 'active': return 'نشطة';
    case 'expiring': return 'تنتهي قريبًا';
    case 'read_only_export': return 'للقراءة والتصدير فقط';
    case 'purged': return purgeConfirmed ? 'حُذفت محتويات المساحة' : 'انتهت فترة الإتاحة';
    case 'licensed': return 'وصول مؤسسي';
    case 'revoked': return 'أُلغيت صلاحية التجربة';
    default: return 'حالة التجربة غير متاحة';
  }
}

export function trialCountdown(initialMs: number) {
  const receivedAt = performance.now();
  return () => Math.max(0, initialMs - (performance.now() - receivedAt));
}

export function trialClockText(milliseconds: number) {
  const seconds = Math.ceil(Math.max(0, milliseconds) / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds % 3600 / 60), seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}

export function trialDate(value: string | null | undefined) {
  if (!value) return '—';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ar-SA', {
    calendar: 'gregory', timeZone: 'Asia/Riyadh', dateStyle: 'medium', timeStyle: 'short',
  }).format(date);
}
