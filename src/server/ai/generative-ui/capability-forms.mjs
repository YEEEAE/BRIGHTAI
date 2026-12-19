// R12.8.2-F — Capability-specific typed input forms.
//
// Replaces the generic "capability_id + resource_id + description" panel with
// descriptors derived from each capability's server-owned input needs. The
// descriptors drive real HTML controls in the UI; the server still validates
// every submitted value (client validation is never an authority boundary).

import { CAPABILITY_BY_ID } from '../capability-catalog.mjs';

const RESOURCE_LABELS = Object.freeze({
  check_id: 'معرّف فحص الجدار',
  assessment_id: 'معرّف تقييم المخاطر',
  approval_id: 'معرّف طلب الاعتماد',
  event_id: 'معرّف حدث الدفتر',
  workflow_id: 'معرّف مسار العمل',
  correlation_id: 'معرّف الارتباط',
  resource_id: 'معرّف المورد',
});

const FIELD_TYPES = Object.freeze(['text', 'textarea', 'number', 'select', 'checkbox', 'date', 'uuid']);

const field = (name, label_ar, type = 'text', extra = {}) => Object.freeze({
  name, label_ar, type, required: false, ...extra,
});

const DESCRIPTION = field('description', 'وصف اصطناعي قصير', 'textarea', {
  required: true, maxlength: 600, hint: 'لا يُرسل كنص خام للنموذج؛ يُصنَّف حتميًا أولًا.',
});

const SCENARIO = field('scenario_id', 'معرّف السيناريو الاصطناعي', 'text', { maxlength: 120 });

const CAPABILITY_FIELDS = Object.freeze({
  'E-FW-02': [
    DESCRIPTION,
    field('strictness', 'مستوى الصرامة', 'select', { options: ['LOW', 'MEDIUM', 'HIGH'], default: 'MEDIUM' }),
  ],
  'E-FW-05': [
    field('draft_policy.name', 'اسم مسودة السياسة', 'text', {
      required: true, default: 'policy-draft-1', dir: 'ltr', maxlength: 60,
      hint: 'أحرف لاتينية صغيرة وأرقام وشرطات (3-60).',
    }),
    field('draft_policy.effect', 'أثر السياسة المقترح', 'select', {
      required: true, options: ['ALLOW', 'WARN', 'REDACT', 'ESCALATE', 'BLOCK'], default: 'ESCALATE',
    }),
    field('draft_policy.match_terms', 'عبارات المطابقة (افصل بينها بفاصلة)', 'textarea', {
      required: true, value_type: 'string-list', maxlength: 300,
      hint: 'من عبارة إلى خمس عبارات، كل عبارة بين 2 و60 حرفًا. لا تُطبَّق أي سياسة فعليًا.',
    }),
  ],
  'E-RE-01': [DESCRIPTION],
  'E-RE-03': [
    field('proposed_likelihood', 'الاحتمالية المقترحة (1-3)', 'select', {
      required: true, options: ['1', '2', '3'], default: '2', value_type: 'number',
    }),
    field('proposed_impact', 'الأثر المقترح (1-3)', 'select', {
      required: true, options: ['1', '2', '3'], default: '2', value_type: 'number',
    }),
    field('control_effectiveness', 'فعالية الضابط', 'select', {
      options: ['NONE', 'LOW', 'MEDIUM', 'HIGH'], default: 'NONE',
    }),
  ],
  'E-SC-01': [
    field('topic', 'الموضوع', 'select', {
      options: ['ai_governance', 'ai_safety', 'ai_security', 'risk_management', 'human_oversight', 'evidence_management', 'privacy', 'saudi_regulation'],
      default: 'ai_governance',
    }),
    field('depth', 'عمق الإجابة', 'select', { options: ['brief', 'standard', 'detailed'], default: 'brief' }),
  ],
  'E-SC-02': [
    field('document.filename', 'اسم المستند', 'text', { required: true, maxlength: 200, dir: 'ltr' }),
    field('document.mime', 'نوع المستند', 'select', {
      required: true, options: ['text/plain', 'text/markdown', 'application/json', 'application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
      default: 'text/plain',
    }),
    field('document.content_base64', 'محتوى المستند (Base64)', 'textarea', { required: true, dir: 'ltr', maxlength: 350000 }),
  ],
  'E-SC-03': [
    field('intent', 'نية الأداة', 'select', {
      options: ['firewall_review', 'risk_review', 'approval_review', 'evidence_review', 'workflow_review', 'knowledge_question'],
      default: 'evidence_review',
    }),
  ],
  'E-SC-06': [
    field('template', 'قالب سير العمل', 'select', {
      options: ['incident_triage', 'risk_review', 'governance_brief', 'missing_evidence', 'policy_analysis'],
      default: 'governance_brief',
    }),
  ],
  'E-LG-06': [
    field('period', 'فترة التقرير', 'select', { options: ['HOURS', 'DAYS', 'WEEKS'], default: 'DAYS' }),
  ],
});

export function buildCapabilityForm(capabilityId) {
  const capability = CAPABILITY_BY_ID[capabilityId];
  if (!capability) {
    const error = new Error(`CAPABILITY_UNKNOWN:${capabilityId}`);
    error.code = 'CAPABILITY_UNKNOWN';
    throw error;
  }
  const fields = [];
  if (capability.resource) {
    fields.push(field('resource_id', RESOURCE_LABELS[capability.resource] ?? 'معرّف المورد', 'uuid', {
      required: true, dir: 'ltr', hint: 'UUID فريد ضمن مساحة المستأجر الحالية.',
    }));
  }
  const extra = CAPABILITY_FIELDS[capabilityId] ?? [];
  for (const entry of extra) if (!fields.some(existing => existing.name === entry.name)) fields.push(entry);
  if (capability.mode === 'AI' && !fields.some(existing => existing.name === 'scenario_id')) fields.push(SCENARIO);
  return Object.freeze({
    capability_id: capability.id,
    product: capability.product,
    operation: capability.operation,
    mode: capability.mode,
    resource: capability.resource ?? null,
    fields: Object.freeze(fields),
  });
}

export function capabilityFormsManifest() {
  return Object.freeze(Object.fromEntries(Object.keys(CAPABILITY_BY_ID).map(id => [id, buildCapabilityForm(id)])));
}

// Converts flat form values ("document.filename") into nested body fields.
// Prototype-polluting path segments are rejected; nesting is bounded to three
// segments (form descriptors never use deeper paths).
const FORBIDDEN_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);
export function formValuesToBody(values = {}) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    const error = new Error('FORM_VALUES_INVALID');
    error.code = 'FORM_VALUES_INVALID';
    throw error;
  }
  const body = {};
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null || value === '') continue;
    const parts = String(key).split('.');
    if (parts.length === 0 || parts.length > 3 || parts.some(part => !part || FORBIDDEN_SEGMENTS.has(part))) {
      const error = new Error(`FORM_FIELD_NAME_FORBIDDEN:${key}`);
      error.code = 'FORM_FIELD_NAME_FORBIDDEN';
      throw error;
    }
    let target = body;
    for (let i = 0; i < parts.length - 1; i += 1) {
      if (!Object.prototype.hasOwnProperty.call(target, parts[i]) || !target[parts[i]] || typeof target[parts[i]] !== 'object') {
        target[parts[i]] = {};
      }
      target = target[parts[i]];
    }
    target[parts[parts.length - 1]] = value;
  }
  return body;
}

export function assertKnownFieldType(type) {
  if (!FIELD_TYPES.includes(type)) {
    const error = new Error(`FORM_FIELD_TYPE_UNKNOWN:${type}`);
    error.code = 'FORM_FIELD_TYPE_UNKNOWN';
    throw error;
  }
  return type;
}
