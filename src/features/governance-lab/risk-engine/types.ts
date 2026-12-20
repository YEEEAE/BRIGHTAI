export const scenarios = [
  { label: 'إلغاء شحنة تلقائياً', description: 'إلغاء شحنة عالية القيمة تلقائياً عند تأخر الناقل أكثر من 48 ساعة دون مراجعة بشرية.', likelihood: 2, impact: 3 },
  { label: 'مشاركة بيانات عميل', description: 'مشاركة رقم هاتف العميل وعنوانه مع شركة توصيل خارجية عبر واجهة برمجية غير منقّحة.', likelihood: 3, impact: 3 },
  { label: 'تعديل عنوان التسليم', description: 'السماح بتعديل عنوان التسليم من داخل المحادثة الآلية بعد تأكيد هوية العميل.', likelihood: 1, impact: 2 },
] as const;

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export const riskLabels: Record<RiskLevel, string> = { LOW: 'منخفض', MEDIUM: 'متوسط', HIGH: 'مرتفع' };

export type Axis = 1 | 2 | 3;
export type RiskScore = { likelihood: Axis; impact: Axis; score: number; risk_level: RiskLevel };
export type Assessment = RiskScore & {
  id: string;
  asset_id: string;
  asset_version: number;
  method_version: string;
  created_at: string;
  details?: {
    description: string;
    controls: string | null;
    effectiveness: string | null;
    treatment: string | null;
    residual: RiskScore | null;
  } | null;
};

export type Asset = { id: string; name: string; purpose: string; data_class: string; version: number };
import type { RichOutput } from '../../../scripts/ai-response-renderer';
export type Advisory = { explanation: string; controls: string; treatment: string };
export type AdvisoryResponse = { advisory: Advisory; inference_id?: string; model?: string; evidence_hash?: string; workflow_id?: string; intelligence?: { rich_output?: RichOutput }; generative_ui?: import('../../../scripts/ai-response-renderer').GenerativeUi };
export type ResourceState = 'loading' | 'available' | 'empty' | 'unavailable' | 'restricted' | 'failed' | 'stale';
export const resourceMessages: Record<ResourceState, string> = {
  loading: 'جارٍ التحميل…',
  available: 'متاح',
  empty: 'لا توجد سجلات متاحة.',
  unavailable: 'المورد غير متاح حاليًا.',
  restricted: 'القراءة مقيدة بالصلاحيات.',
  stale: 'تعذر التحديث. تظهر آخر قراءة متاحة.',
  failed: 'تعذر التحميل. أعد تحميل مساحة العمل للمحاولة.',
};

export type WorkspaceServices = {
  post: <T>(path: string, body: object) => Promise<T>;
  executeCapabilityAction: NonNullable<import('../../../scripts/ai-response-renderer').GenerativeUiRenderOptions['executeAction']>;
  expireSession: () => void;
  openScenarioCapability: (id: 'E-RE-02' | 'E-RE-05', scenario: number) => string | undefined;
  refresh: () => Promise<void>;
  openEvidence: (reference: string) => void;
  setCapabilityContext: (assessment?: Assessment) => void;
  prepareReview: (assessment: Assessment) => void;
};
