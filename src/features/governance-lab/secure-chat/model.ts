// R12.8.2-G-D04 — pure projections for Secure Chat.
// Everything here maps server values to Arabic labels/tones without inventing
// fields. Missing data is surfaced as missing, never filled in.
import type { Citation, CitationStatus, ChatResult, Conversation, KnowledgeSource } from './types';

export function shortText(text: string, max: number): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  const chars = Array.from(normalized);
  return chars.length <= max ? normalized : chars.slice(0, max - 1).join('') + '…';
}

export function conversationTitle(conversation: Conversation): string {
  const firstUser = conversation.turns.find(({ turn }) => turn.role === 'user')?.turn.content;
  if (firstUser) return shortText(firstUser, 46);
  if (conversation.turns.length) return 'محادثة';
  return 'محادثة جديدة';
}

export type ConversationStatus = { label: string; tone: 'neutral' | 'info' | 'success' | 'warning' | 'error' };

export function conversationStatus(conversation: Conversation): ConversationStatus {
  if (!conversation.turns.length) return { label: 'فارغة', tone: 'neutral' };
  const lastAssistant = [...conversation.turns].reverse().find(({ turn }) => turn.role === 'assistant');
  const evidence = lastAssistant?.evidence;
  if (!evidence) return { label: 'نشطة', tone: 'info' };
  if (evidence.decision === 'BLOCK') return { label: 'محجوبة', tone: 'error' };
  if (evidence.decision === 'REDACT') return { label: 'منقّحة', tone: 'warning' };
  return { label: 'مكتملة', tone: 'success' };
}

export function decisionLabel(decision: string | undefined): string {
  if (decision === 'ALLOW') return 'سماح';
  if (decision === 'REDACT') return 'تنقيح';
  if (decision === 'BLOCK') return 'حجب';
  return decision || 'غير محدد';
}

export function decisionTone(decision: string | undefined): 'neutral' | 'success' | 'warning' | 'error' {
  if (decision === 'ALLOW') return 'success';
  if (decision === 'REDACT') return 'warning';
  if (decision === 'BLOCK') return 'error';
  return 'neutral';
}

export function modeLabel(mode: string | undefined): string {
  if (mode === 'GROQ') return 'Groq المعتمد';
  if (mode === 'PROVIDER') return 'مزوّد معتمد';
  if (mode === 'OLLAMA') return 'نموذج محلي';
  if (mode === 'PREFLIGHT') return 'مراجعة أولية قبل الإرسال';
  if (mode === 'GOVERNANCE_BLOCKED') return 'مراجعة حوكمة';
  return mode || 'لم تُنفّذ معالجة بعد';
}

export function riskLabel(level: string | undefined): string {
  if (level === 'LOW') return 'منخفض';
  if (level === 'MEDIUM') return 'متوسط';
  if (level === 'HIGH') return 'مرتفع';
  if (level === 'CRITICAL') return 'حرج';
  return level || 'غير محدد';
}

export function roleLabel(role: string | null | undefined): string {
  if (role === 'ADMIN') return 'مدير المساحة';
  if (role === 'APPROVER') return 'مراجع الالتزام';
  if (role === 'ANALYST') return 'محلل';
  if (role === 'VIEWER') return 'مشاهد';
  return role || '—';
}

export function verificationLabel(source: KnowledgeSource | null): string {
  if (!source) return 'غير متاح';
  const status = source.verification_status ?? '';
  if (status === 'VERIFIED_REFERENCE') return 'مرجع متحقق';
  if (status === 'INTERNAL_VERIFIED') return 'مصدر داخلي متحقق';
  if (status === 'OFFICIAL_PORTAL_REACHED') return 'بوابة رسمية تم الوصول إليها';
  if (status === 'LISTED_BY_OFFICIAL_PAGE') return 'مدرج في صفحة رسمية';
  if (status === 'EXISTING_PROJECT_REFERENCE') return 'مرجع قائم في المشروع';
  if (status === 'PENDING_VERIFICATION') return 'بانتظار التحقق';
  return status || 'غير محدد';
}

export function bindingLabel(value: string | null | undefined): string {
  if (value === 'BINDING_LEGISLATION') return 'تشريع ملزم';
  if (value === 'REGULATORY_REQUIREMENT') return 'متطلب تنظيمي';
  if (value === 'MANDATORY_ORGANIZATIONAL_POLICY') return 'سياسة تنظيمية إلزامية';
  if (value === 'VOLUNTARY_STANDARD') return 'معيار طوعي';
  if (value === 'VOLUNTARY_FRAMEWORK') return 'إطار طوعي';
  if (value === 'TECHNICAL_GUIDANCE') return 'إرشاد تقني';
  if (value === 'RECOMMENDED_PRACTICE') return 'ممارسة موصى بها';
  if (value === 'INTERNAL_PRODUCT_DOCUMENTATION') return 'توثيق منتج داخلي';
  return value || '—';
}

export function licensingLabel(value: string | null | undefined): string {
  if (value === 'PUBLIC_OFFICIAL') return 'مصدر رسمي عام';
  if (value === 'OPEN_LICENSE') return 'ترخيص مفتوح';
  if (value === 'COPYRIGHT_RESTRICTED') return 'محتوى محمي — لا يُعرض النص';
  if (value === 'INTERNAL') return 'داخلي';
  return value || '—';
}

export function citationStatusLabel(status: CitationStatus): string {
  if (status === 'VERIFIED') return 'مصدر متحقق';
  if (status === 'PARTIAL') return 'مرجع جزئي';
  if (status === 'PENDING') return 'بانتظار التحقق';
  return 'مصدر غير متاح للعرض';
}

export function citationStatusOf(source: KnowledgeSource | null): CitationStatus {
  if (!source) return 'RESTRICTED';
  const tier = source.verification_tier;
  if (source.verified === true && (tier === 'VERIFIED' || tier == null)) return 'VERIFIED';
  if (tier === 'PARTIAL') return 'PARTIAL';
  if (tier === 'PENDING') return 'PENDING';
  if (source.verified === true) return 'VERIFIED';
  return 'RESTRICTED';
}

// Resolves server-validated knowledge references into citation items. A
// reference without a server-provided source projection stays RESTRICTED — the
// UI never turns an identifier into a verified source on its own.
export function resolveCitations(result: ChatResult): Citation[] {
  const references = result.intelligence?.ai_output?.knowledge_references;
  if (!Array.isArray(references) || !references.length) return [];
  const sources = Array.isArray(result.knowledge_sources) ? result.knowledge_sources : [];
  const byId = new Map(sources.map(source => [source.source_id, source]));
  const seen = new Set<string>();
  const citations: Citation[] = [];
  for (const raw of references) {
    const id = typeof raw === 'string' ? raw.trim() : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const source = byId.get(id) ?? null;
    citations.push({
      id,
      index: citations.length + 1,
      title: source?.title || id,
      status: citationStatusOf(source),
      source,
    });
  }
  return citations;
}

export type ResponseHighlights = {
  advisory: boolean;
  summary: string | null;
  recommendations: string[];
  assumptions: string[];
  missing: string[];
  limitations: string[];
};

export function responseHighlights(result: ChatResult): ResponseHighlights {
  const intelligence = result.intelligence;
  const ai = intelligence?.ai_output;
  const rich = intelligence?.rich_output;
  return {
    advisory: intelligence?.authority === 'ADVISORY_ONLY' || intelligence?.authority == null,
    summary: rich?.summary ?? ai?.summary_ar ?? null,
    recommendations: ai?.recommendations ?? [],
    assumptions: ai?.assumptions ?? [],
    missing: ai?.missing_information ?? [],
    limitations: ai?.limitations ?? rich?.limitations ?? [],
  };
}

export function dateLabel(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(value + 'T00:00:00Z');
  if (Number.isNaN(time)) return null;
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-gregory', {
      day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
    }).format(new Date(time));
  } catch {
    return value;
  }
}

export function timeLabel(timestamp: number): string {
  if (!Number.isFinite(timestamp)) return '';
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-gregory', {
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Riyadh',
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

export function quotaLabel(inference: { approved?: boolean; perProductLimit?: number | null } | null | undefined): string {
  if (inference?.approved === true && Number.isSafeInteger(inference.perProductLimit)) {
    return `${inference.perProductLimit} محاولة استدلال لكل منتج (سيناريوهات اصطناعية فقط)`;
  }
  return 'غير مفعّلة — يلزم اعتماد حصة الاستدلال من المشغّل';
}
