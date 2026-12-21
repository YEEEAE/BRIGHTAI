import { commandOperation, recordsOperation } from './interaction.ts';
import { safeResourceId } from './contextual-navigation.ts';

export const MAX_PENDING_WRITES = 12;
type Selections = {
  writes: Record<string, string>;
  view: Partial<Record<string, { scroll: number; inspector: boolean }>>;
  ledger: { eventId: string };
  kernel: { workflowId: string; eventId: string; source: 'workflow' | 'activity'; filter: string };
  firewall: { checkId: string; eventId?: string; evidenceIds?: string[]; inspectorScroll?: number };
  'human-gate': {
    approvalId: string;
    level?: string;
    alternative?: string;
    evidenceRef?: string;
    eventRef?: string;
    evidenceKind?: string;
    auditRef?: string;
    metadataOpen?: boolean;
  };
  'risk-engine': {
    assessmentId: string;
    assetId: string;
    level: string;
    version: string;
    review: string;
    cellFilter: string;
    likelihood: number;
    impact: number;
  };
};

const selections = new Map<keyof Selections, unknown>();
const LEGACY_PREFIX = 'aigas:lab:selection:';
const PREFIX = 'aigas:lab:selection-v2:';
let namespace: string | null = null;

function pruneStorage(keep: string | null): void {
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = sessionStorage.key(index);
      if (key && (key.startsWith(LEGACY_PREFIX) || key === 'aigas:lab:pending-review'
        || (key.startsWith(PREFIX) && (!keep || !key.startsWith(`${PREFIX}${keep}:`))))) {
        sessionStorage.removeItem(key);
      }
    }
  } catch {
    // A denied storage API leaves document-local memory available.
  }
}

export function setSelectionNamespace(value: string | null): void {
  const next = value && /^[a-f0-9]{64}$/.test(value) ? value : null;
  if (next !== namespace) selections.clear();
  namespace = next;
  pruneStorage(next);
}

function clearAllSelections(): void {
  selections.clear();
  setSelectionNamespace(null);
}

function cleanRisk(value: Record<string, unknown>): Selections['risk-engine'] {
  const likelihood = typeof value.likelihood === 'number' && [1, 2, 3].includes(value.likelihood) ? value.likelihood : 0;
  const impact = typeof value.impact === 'number' && [1, 2, 3].includes(value.impact) ? value.impact : 0;
  return {
    assessmentId: safeResourceId(value.assessmentId) ?? '',
    assetId: safeResourceId(value.assetId) ?? '',
    level: typeof value.level === 'string' && ['LOW', 'MEDIUM', 'HIGH'].includes(value.level) ? value.level : '',
    version: typeof value.version === 'string' && /^[1-9][0-9]{0,9}$/.test(value.version) ? value.version : '',
    review: typeof value.review === 'string' && ['required', 'optional'].includes(value.review) ? value.review : '',
    cellFilter: typeof value.cellFilter === 'string' && /^[1-3]-[1-3]$/.test(value.cellFilter) ? value.cellFilter : '',
    likelihood: impact ? likelihood : 0,
    impact: likelihood ? impact : 0,
  };
}

function cleanSelection(product: keyof Selections, value: unknown): Selections[keyof Selections] | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const fields = value as Record<string, unknown>;
  const id = (key: string) => safeResourceId(fields[key]) ?? '';
  switch (product) {
    case 'view': {
      const views: Selections['view'] = {};
      for (const product of ['kernel', 'firewall', 'risk-engine', 'human-gate', 'ledger', 'secure-chat']) {
        const entry = fields[product] ?? (fields.product === product ? fields : null);
        if (!entry || typeof entry !== 'object') continue;
        const view = entry as Record<string, unknown>;
        if (typeof view.scroll !== 'number' || !Number.isFinite(view.scroll)) continue;
        views[product] = { scroll: Math.max(0, Math.min(view.scroll, 100000)), inspector: view.inspector === true };
      }
      return views;
    }
    case 'writes': {
      const writes: Selections['writes'] = {};
      for (const [path, reference] of Object.entries(fields)) {
        const allowedReference = reference === '' || ((path === 'firewall-checks' || commandOperation(path)) && typeof reference === 'string'
          && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(reference));
        if (!/^[a-z0-9/-]{1,125}$/.test(path) || !recordsOperation(path) || !allowedReference) continue;
        writes[path] = reference;
        if (Object.keys(writes).length >= MAX_PENDING_WRITES) break;
      }
      return writes;
    }
    case 'ledger': return id('eventId') ? { eventId: id('eventId') } : null;
    case 'firewall': {
      const eventId = id('eventId');
      const checkId = id('checkId');
      if (!checkId && !eventId) return null;
      const evidenceIds = Array.isArray(fields.evidenceIds)
        ? fields.evidenceIds.slice(0, 12).map(safeResourceId).filter((value): value is string => value !== null) : [];
      const inspectorScroll = typeof fields.inspectorScroll === 'number' && Number.isFinite(fields.inspectorScroll)
        ? Math.max(0, Math.min(100000, fields.inspectorScroll)) : 0;
      return { checkId, eventId, evidenceIds, inspectorScroll };
    }
    case 'human-gate': {
      const approvalId = id('approvalId');
      if (!approvalId) return null;
      // R12.8.2-G-D16: level-3 investigation context. References are opaque
      // kind-prefixed ids only; the controller revalidates them against the
      // selected approval before restoring, so a foreign reference is dropped.
      const evidenceRef = typeof fields.evidenceRef === 'string'
        && /^(asset|assessment|firewall|event|info-response):[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(fields.evidenceRef)
        ? fields.evidenceRef : undefined;
      const eventRef = id('eventRef') || undefined;
      const evidenceKind = ['asset', 'assessment', 'firewall', 'event', 'information-response']
        .includes(String(fields.evidenceKind)) ? String(fields.evidenceKind) : undefined;
      // R12.8.2-G-D17: level-4 technical audit context. Opaque kind-prefixed
      // reference only; the controller revalidates it against the selected
      // approval before restoring, and receipt keys are never persisted.
      const auditRef = typeof fields.auditRef === 'string'
        && /^(event|approval|asset|assessment|firewall|info|workflow):[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(fields.auditRef)
        ? fields.auditRef : undefined;
      const metadataOpen = typeof fields.metadataOpen === 'boolean' ? fields.metadataOpen : undefined;
      return {
        approvalId,
        level: fields.level === '2' || fields.level === '3' || fields.level === '4' ? String(fields.level) : '1',
        alternative: ['approve', 'reject', 'information'].includes(String(fields.alternative))
          ? String(fields.alternative) : undefined,
        evidenceRef,
        eventRef,
        evidenceKind,
        auditRef,
        metadataOpen,
      };
    }
    case 'risk-engine': return cleanRisk(fields);
    case 'kernel': {
      const workflowId = id('workflowId');
      const eventId = id('eventId');
      const source = fields.source === 'workflow' ? 'workflow' : 'activity';
      const filter = typeof fields.filter === 'string' && ['ALL', 'security', 'approval', 'evidence', 'workflow'].includes(fields.filter)
        ? fields.filter : 'ALL';
      return { workflowId, eventId, source, filter };
    }
  }
}

export function loadSelection<P extends keyof Selections>(product: P): Selections[P] | null {
  let value = selections.get(product);
  if (value === undefined && namespace) {
    try {
      const raw = sessionStorage.getItem(`${PREFIX}${namespace}:${product}`);
      if (raw && raw.length <= 2048) value = JSON.parse(raw);
    } catch {
      // Malformed storage is ignored.
    }
  }
  return cleanSelection(product, value) as Selections[P] | null;
}

export function saveSelection<P extends keyof Selections>(product: P, value: Selections[P] | null): void {
  const clean = cleanSelection(product, value);
  selections.set(product, clean);
  if (!namespace) return;
  try {
    const key = `${PREFIX}${namespace}:${product}`;
    if (clean) sessionStorage.setItem(key, JSON.stringify(clean));
    else sessionStorage.removeItem(key);
  } catch {
    // Document-local state is already updated.
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('workspace-session-ended', clearAllSelections);
  document.addEventListener('workspace-selection-scope-changed', clearAllSelections);
}

/** Restores keyboard focus after a contextual surface closes. */
export function restoreFocus(target: HTMLElement | null | undefined, fallback?: HTMLElement | null): void {
  if (target?.isConnected) { target.focus({ preventScroll: true }); return; }
  if (fallback?.isConnected) fallback.focus({ preventScroll: true });
}
