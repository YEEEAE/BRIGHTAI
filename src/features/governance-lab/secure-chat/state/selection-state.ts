// R12.8.2-G-D04 — selection state for citation inspection and the mobile drawer.
import type { Citation } from '../types';

export function createSelectionState() {
  let activeSourceId: string | null = null;
  let activeMessageId: string | null = null;
  let activeCitation: Citation | null = null;
  let inspectorOpen = false;
  let trigger: HTMLElement | null = null;

  return {
    get activeSourceId() { return activeSourceId; },
    get activeMessageId() { return activeMessageId; },
    get activeCitation() { return activeCitation; },
    get inspectorOpen() { return inspectorOpen; },
    get trigger() { return trigger; },
    select(citation: Citation | null, messageId: string | null, chip?: HTMLElement | null) {
      activeCitation = citation;
      activeSourceId = citation?.id ?? null;
      activeMessageId = messageId;
      trigger = chip ?? trigger;
    },
    clear() {
      activeSourceId = null;
      activeMessageId = null;
      activeCitation = null;
      trigger = null;
    },
    markInspector(open: boolean) {
      inspectorOpen = open;
    },
  };
}
