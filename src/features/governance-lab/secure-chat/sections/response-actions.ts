// R12.8.2-G-D04 — response actions and authored follow-up suggestions.
// Only behaviours backed by the current governed runtime are rendered: copy,
// source exploration, evidence inspection and the authored scenario follow-ups.
// Share/export/rating/regenerate are intentionally absent.
import { clear, node } from '../dom';

export type ActionDescriptor = {
  action: string;
  label: string;
  title?: string;
  disabled?: boolean;
};

export function renderResponseActions(host: HTMLElement, messageId: string, actions: ActionDescriptor[]): void {
  clear(host);
  if (!actions.length) return;
  host.setAttribute('role', 'group');
  host.setAttribute('aria-label', 'إجراءات الإجابة');
  for (const descriptor of actions) {
    const control = node('button', 'sc-action', descriptor.label);
    control.type = 'button';
    control.dataset.action = descriptor.action;
    control.dataset.actionMessage = messageId;
    if (descriptor.title) control.title = descriptor.title;
    if (descriptor.disabled) control.disabled = true;
    host.append(control);
  }
}

export type FollowUp = { id: string; label: string; content: string };

export function renderFollowUps(host: HTMLElement, followUps: FollowUp[], visible: boolean): void {
  clear(host);
  if (!visible || !followUps.length) {
    host.hidden = true;
    return;
  }
  host.hidden = false;
  host.append(node('span', 'sc-followups__label', 'متابعة مقترحة (سيناريو اصطناعي معتمد)'));
  for (const followUp of followUps) {
    const control = node('button', 'sc-followup', followUp.label);
    control.type = 'button';
    control.dataset.followupId = followUp.id;
    control.dataset.followupContent = followUp.content;
    host.append(control);
  }
}
