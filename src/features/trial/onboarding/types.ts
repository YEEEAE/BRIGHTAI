// The onboarding screens are a presentation projection of server facts. Every
// field below comes from /app/api/trial/workspace/provisioning or the provider
// session; none of them is produced by a timer or a synthetic preview toggle.
export type OnboardingScreen =
  | 'entry'
  | 'verify'
  | 'consent'
  | 'provisioning'
  | 'welcome'
  | 'resume'
  | 'expired'
  | 'unavailable';

export type VerifyState =
  | 'email'
  | 'code'
  | 'resend'
  | 'invalid'
  | 'expired'
  | 'rate-limited'
  | 'processing'
  | 'unavailable';

export type StepStatus = 'done' | 'active' | 'pending' | 'failed';

export interface ProvisioningStep {
  id: 'identity' | 'consent' | 'workspace' | 'products' | 'ready';
  title: string;
  status: StepStatus;
  detail: string;
}

export interface TrialProduct {
  slug: string;
  name: string;
  benefit: string;
  href: string;
  enabled: boolean;
}

export interface TrialLifecycleView {
  state: string;
  can_write: boolean;
  can_read: boolean;
  can_export: boolean;
  remaining_ms: number;
  started_at: string | null;
  expires_at: string | null;
  read_only_until: string | null;
}

export interface ConsentView {
  version: string;
  accepted_at: string | null;
  text: { version: string; title: string; body: string[] };
}

export interface ProvisioningResponse {
  configured: boolean;
  state: string;
  role: string | null;
  tenant_id: string | null;
  purge_confirmed?: boolean;
  consent: ConsentView;
  lifecycle: TrialLifecycleView | null;
  steps: ProvisioningStep[];
  complete: boolean;
  products: TrialProduct[];
  limits: { activeHours: number; expiringHours: number; readOnlyDays: number };
}

export interface ApiFailure {
  code?: string;
  message?: string;
  status?: number;
}

export interface OnboardingConfig {
  destination: string;
  product: string;
  productName: string;
  trialHours: number;
  portalEnabled: boolean;
  googleEnabled: boolean;
  passwordReady: boolean;
  consentVersion: string;
}

export interface GoogleOutcomeMessage {
  key: 'cancelled' | 'invalid' | 'unavailable';
  text: string;
}
