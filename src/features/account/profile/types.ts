import type { TrialLifecycle } from '../../trial/lifecycle/presentation';

export interface TrialSummary {
  tenant_id: string | null;
  state: string;
  purge_confirmed?: boolean;
  lifecycle?: TrialLifecycle;
  products?: Record<string, {enabled:boolean}>;
  counts?: Record<string, number>;
}

export interface LegacyTrialSummary {
  status: 'NOT_STARTED' | 'NOT_CONFIGURED' | 'ACTIVE' | 'EXPIRED';
  remainingSeconds?: number;
}

export interface Membership {
  tenant_id: string;
  name: string;
  role: string;
}

export interface WorkspaceDashboard {
  memberships: Membership[];
  tenant?: Membership | null;
  canManageMembers?: boolean;
  canManageProducts?: boolean;
}
