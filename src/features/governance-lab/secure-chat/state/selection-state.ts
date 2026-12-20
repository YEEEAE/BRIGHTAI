// R12.8.2-G-D05 — selection state for citation inspection, analytical context
// and the mobile drawer. One active context at a time; changing conversation or
// replacing the answer clears any stale selection.
import type { AnalyticalSelection } from '../../../../scripts/ai-response-renderer';
import type { Citation } from '../types';

export type ActiveAnalyticalSelection = AnalyticalSelection & { conversationId: string };

export function createSelectionState() {
  let activeSourceId: string | null = null;
  let activeMessageId: string | null = null;
  let activeCitation: Citation | null = null;
  let activeAnalytical: ActiveAnalyticalSelection | null = null;
  let inspectorOpen = false;
  let trigger: HTMLElement | null = null;

  return {
    get activeSourceId() { return activeSourceId; },
    get activeMessageId() { return activeMessageId; },
    get activeCitation() { return activeCitation; },
    get activeAnalytical() { return activeAnalytical; },
    get hasContext() { return Boolean(activeCitation || activeAnalytical); },
    get inspectorOpen() { return inspectorOpen; },
    get trigger() { return trigger; },
    select(citation: Citation | null, messageId: string | null, chip?: HTMLElement | null) {
      activeCitation = citation;
      activeSourceId = citation?.id ?? null;
      activeMessageId = messageId;
      activeAnalytical = null;
      trigger = chip ?? trigger;
    },
    selectAnalytical(selection: AnalyticalSelection, conversationId: string, origin?: HTMLElement | null) {
      activeAnalytical = { ...selection, conversationId };
      activeCitation = null;
      activeSourceId = null;
      activeMessageId = selection.messageId;
      trigger = origin ?? trigger;
    },
    clear() {
      activeSourceId = null;
      activeMessageId = null;
      activeCitation = null;
      activeAnalytical = null;
      trigger = null;
    },
    clearAnalytical() {
      activeAnalytical = null;
    },
    markInspector(open: boolean) {
      inspectorOpen = open;
    },
  };
}
