// Shared server-side instances. Defaults use the Kernel-backed Postgres store,
// real Kernel access/policy checks, Kernel audit + Ledger evidence and no outbox
// dispatcher until one is configured (an undispatched event never reports success).

import { createAgentRuntime } from './runtime.mjs';
import { createGovernedRuntime } from './execution.mjs';
import { createOrchestrator } from './orchestrator.mjs';
import { createProductTools } from './product-tools.mjs';
import { firewallTools, firewallEvaluateTool, createFirewallAgent } from './firewall-agent.mjs';
import { agentEntry } from '../governance/instance.mjs';

import { createSecureChatAgent, secureChatTools } from './secure-chat-agent.mjs';

// Every manifest in contracts.mjs must have a registered server-owned handler.
// Ledger, Human Gate, Risk Engine and Secure Chat readiness were declared but
// unregistered; a TOOL step for those agents now executes a bounded read-only
// handler instead of reporting the tool as unconfigured.
export const agentTools = Object.freeze({ ...createProductTools(), ...firewallTools,
  'firewall-evaluate': firewallEvaluateTool, ...secureChatTools });

export const runtime = createGovernedRuntime({ runtime: createAgentRuntime({ tools: agentTools }), entry: agentEntry });
export const orchestrator = createOrchestrator({ runtime });
export const firewallAgent = createFirewallAgent({ runtime });

export const secureChatAgent = createSecureChatAgent({ runtime });
