// One config-driven source for every trial data-handling statement. A value is
// only published as a fact when `verified` is true. Everything else is shown as
// "not verified" and must not be repeated as a marketing claim.
export const DATA_HANDLING_VERSION = 'trial-data-handling-v1';

export const DATA_HANDLING = Object.freeze({
  version: DATA_HANDLING_VERSION,
  updated_at: '2026-12-04',
  trial: Object.freeze({
    write_window_hours: 48,
    expiring_banner_hours: 6,
    read_only_export_days: 7,
    purge: 'hard delete of trial assets, assessments, checks, approvals and ledger entries',
    deletion_record: 'tenant id, deletion time and row counts only; no customer content',
  }),
  region: Object.freeze({
    value: 'ohio (aws-us-east-2)',
    verified: false,
    source: 'render.yaml region and docs/DATA-PRIVACY-AND-SECURITY.md; not independently verified for this runtime',
  }),
  encryption: Object.freeze({
    in_transit: Object.freeze({
      value: 'TLS is terminated by the hosting platform for HTTPS requests; internal hop coverage is not verified.',
      verified: false,
    }),
    at_rest: Object.freeze({ value: 'Not verified for this deployment.', verified: false }),
  }),
  retention: Object.freeze({
    trial_content: '48 hours of write access, then read-only export for 7 days, then purge.',
    deletion_record: 'Kept without customer content so the deletion can be audited.',
    backups: Object.freeze({ value: 'Backup retention and deletion are not verified.', verified: false }),
  }),
  subprocessors: Object.freeze([
    Object.freeze({ name: 'Neon', role: 'PostgreSQL database and Neon Auth identity', region: 'ohio (aws-us-east-2)', verified: false }),
    Object.freeze({ name: 'Render', role: 'Node application hosting', region: 'ohio', verified: false }),
    Object.freeze({ name: 'Cloudflare', role: 'Edge and DNS', region: 'not verified', verified: false }),
  ]),
  ai_providers: Object.freeze({
    trial_default: 'none',
    secure_chat: 'Synthetic local trials use governed loopback Ollama. Private provider processing requires approval. Trial chat stores operation evidence without conversation text.',
    verified: true,
  }),
  analytics: Object.freeze({
    trial_workspace: 'no third-party analytics or trackers are loaded',
    verified: true,
  }),
  consent: Object.freeze({
    version: 'trial-consent-v1',
    stored: Object.freeze(['text version', 'acceptance timestamp', 'keyed IP hash (never the raw IP)']),
    verified: true,
  }),
  not_claimed: Object.freeze([
    'شهادة خارجية',
    'حكم تنظيمي',
    'احتفاظ صفري',
    'إقامة بيانات',
    'تشفير عند السكون',
    'حذف النسخ الاحتياطية',
  ]),
});

export function publicDataHandling() {
  return DATA_HANDLING;
}
