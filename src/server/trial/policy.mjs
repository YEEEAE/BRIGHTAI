import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import { env } from '../kernel/env.mjs';

// One versioned consent text. Changing the text requires a new version; a stored
// acceptance always names the exact version the account accepted.
export const CONSENT_VERSION = 'trial-consent-v1';
export const CONSENT_TEXT = Object.freeze({
  version: CONSENT_VERSION,
  title: 'موافقة استخدام مساحة التجربة',
  body: [
    'هذه مساحة تجربة ببيانات اصطناعية. لا ترفع بيانات شخصية حقيقية، ولا بيانات مرضى، ولا أسرارًا تجارية، ولا معلومات صحية يمكن ربطها بشخص.',
    'أي نص ترفعه يخضع لفحص Firewall على الخادم. قد يُحجب النص أو يُنقّح قبل الحفظ، وقد لا يُحفظ النص الخام.',
    'قدرات التحليل بالذكاء الاصطناعي متاحة فقط لسيناريوهات اصطناعية مسجلة مسبقًا، وبحد حصة لكل منتج يظهر داخل مساحة العمل؛ قد تكون غير متاحة إذا لم يُهيأ المزود أو لم يجرَ اعتماد المعالجة.',
    'التجربة مؤقتة. تنتهي نافذة الكتابة بعد المدة المعلنة، ثم تصبح للقراءة والتصدير فقط، ثم تُحذف محتويات مساحة العمل وفق المدة المعلنة في صفحة معالجة البيانات.',
    'لا تُستخدم بياناتك لتدريب نموذج، ولا يوجد مزود ذكاء اصطناعي خارجي في هذه التجربة ما لم يُعلن خلاف ذلك في الواجهة.',
    'هذه التجربة ليست بيئة إنتاج، ولا تمنح شهادة أو حكمًا تنظيميًا أو قبولًا لجهة خارجية.',
  ],
});

// Disposable domains are rejected before any provider call. Free-mail domains are
// a configurable policy: allowed only when the operator explicitly enables them.
export const DISPOSABLE_DOMAINS = Object.freeze(new Set([
  'mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org',
  'throwawaymail.com', 'yopmail.com', 'sharklasers.com', 'trashmail.com', 'getnada.com',
  'dispostable.com', 'maildrop.cc', 'fakeinbox.com', 'mailnesia.com', 'mintemail.com',
  'spam4.me', 'grr.la', 'mailcatch.com', 'mytemp.email', 'emailondeck.com',
]));

export const FREE_MAIL_DOMAINS = Object.freeze(new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.uk', 'hotmail.com', 'outlook.com',
  'live.com', 'msn.com', 'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com',
  'gmx.com', 'gmx.net', 'mail.com', 'yandex.com', 'yandex.ru', 'zoho.com',
]));

export function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length < 5 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return null;
  return email;
}

export function emailDomain(email) {
  const normalized = normalizeEmail(email);
  return normalized ? normalized.slice(normalized.lastIndexOf('@') + 1) : null;
}

export function freeMailEnabled() {
  return env('AIGAS_TRIAL_ALLOW_FREEMAIL') !== 'false';
}

export function classifyEmail(email, { allowFreeMail = false } = {}) {
  const normalized = normalizeEmail(email);
  if (!normalized) return Object.freeze({ allowed: false, code: 'INVALID_EMAIL', domain: null });
  const domain = emailDomain(normalized);
  if (DISPOSABLE_DOMAINS.has(domain)) return Object.freeze({ allowed: false, code: 'DISPOSABLE_EMAIL', domain });
  if (!allowFreeMail && FREE_MAIL_DOMAINS.has(domain)) return Object.freeze({ allowed: false, code: 'WORK_EMAIL_REQUIRED', domain });
  return Object.freeze({ allowed: true, code: 'OK', domain, email: normalized });
}

// Trial roles. ADMIN manages the workspace; APPROVER decides Human Gate;
// ANALYST creates assets, checks and assessments; VIEWER reads only.
export const TRIAL_ROLE_LABELS = Object.freeze({
  ADMIN: 'مدير المساحة', APPROVER: 'مراجع الالتزام', ANALYST: 'محلل', VIEWER: 'مشاهد',
});

export const ROLE_PERMISSIONS = Object.freeze({
  ADMIN: Object.freeze(['read', 'write', 'decide', 'manage']),
  APPROVER: Object.freeze(['read', 'write', 'decide']),
  ANALYST: Object.freeze(['read', 'write']),
  VIEWER: Object.freeze(['read']),
});

export function can(role, permission) {
  return ROLE_PERMISSIONS[role]?.includes(permission) === true;
}

export function requirePermission(role, permission) {
  if (!can(role, permission)) {
    const error = new Error('صلاحياتك لا تسمح بهذه العملية.');
    error.code = 'FORBIDDEN';
    error.status = 403;
    throw error;
  }
}

// IP addresses are never stored raw. The hash uses a server-only pepper. If the
// pepper is absent the caller must store null rather than an unkeyed hash.
export function hashIp(ip, secret) {
  if (!ip || !secret) return null;
  return createHmac('sha256', secret).update(ip).digest('hex');
}

export function clientIp(request) {
  const secret = env('AIGAS_TRIAL_EDGE_SECRET');
  const proof = request?.headers?.get('x-brightai-trial-edge-proof');
  if (!secret || secret.length < 32 || !proof || proof.length > 512) return null;
  const digest = value => createHash('sha256').update(value).digest();
  if (!timingSafeEqual(digest(secret), digest(proof))) return null;
  const ip = request.headers.get('cf-connecting-ip')?.trim();
  return ip && isIP(ip) ? ip : null;
}
