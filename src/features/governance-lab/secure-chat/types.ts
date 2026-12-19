// R12.8.2-G-D04 — Secure Chat contract types.
//
// These types mirror the server-owned contracts only: the trial chat completion
// response (`POST /app/api/trial/workspace/secure-chat`), the rich-output /
// generative-UI payloads rendered by the shared engine, and the verified
// knowledge-source projection assembled from the server knowledge registry.
import type { GenerativeUi, RichOutput } from '../../../scripts/ai-response-renderer';

export type Turn = { role: 'user' | 'assistant'; content: string };

export type KnowledgeChunk = {
  id: string;
  clause_ref?: string | null;
  text: string;
};

export type KnowledgeSource = {
  source_id: string;
  title: string;
  official_title?: string | null;
  organization?: string | null;
  reference?: string | null;
  jurisdiction?: string | null;
  category?: string | null;
  binding_status?: string | null;
  publication_date?: string | null;
  effective_date?: string | null;
  verification_status?: string | null;
  verification_tier?: string | null;
  verified?: boolean;
  verified_at?: string | null;
  trust_class?: string | null;
  licensing_status?: string | null;
  limitations?: string[] | null;
  official_url?: string | null;
  chunks?: KnowledgeChunk[] | null;
};

export type AiOutput = {
  summary_ar?: string;
  findings?: string[];
  reason_codes?: string[];
  recommendations?: string[];
  limitations?: string[];
  evidence_references?: string[];
  knowledge_references?: string[];
  assumptions?: string[];
  missing_information?: string[];
  priority?: string;
  authority?: string;
  decision_effect?: string;
};

export type Intelligence = {
  schema_version?: string;
  operation_id?: string;
  correlation_id?: string;
  workflow_id?: string | null;
  product?: string;
  operation?: string;
  status?: string;
  authority?: string;
  decision_effect?: string;
  deterministic_result?: Record<string, unknown>;
  ai_output?: AiOutput;
  rich_output?: RichOutput;
  policy?: { decision?: string; policy_version?: string; requires_human_review?: boolean };
  inference?: {
    provider?: string;
    model?: string;
    inference_id?: string;
    latency_ms?: number | null;
    input_tokens?: number | null;
    output_tokens?: number | null;
    validation_status?: string;
  };
  evidence?: { receipt_id?: string; ledger_reference?: string };
};

export type ChatResult = {
  decision: 'ALLOW' | 'REDACT' | 'BLOCK';
  mode: 'PREFLIGHT' | 'GOVERNANCE_BLOCKED' | 'OLLAMA' | 'GROQ' | 'PROVIDER';
  reply: string;
  correlation_id: string;
  evidence_hash: string;
  risk_level?: string;
  risk_score?: number;
  assessment_id?: string;
  output_decision?: string;
  rule?: string;
  safe_text?: string;
  approval_id?: string;
  approval_status?: string;
  model?: string;
  context_receipt?: string;
  workflow_id?: string;
  workflow_state?: string;
  intelligence?: Intelligence;
  generative_ui?: GenerativeUi;
  knowledge_sources?: KnowledgeSource[];
};

export type ChatPhase = 'review' | 'send';

export type ChatTurn = { turn: Turn; evidence?: ChatResult };

export type Conversation = {
  id: string;
  title: string;
  draft: string;
  turns: ChatTurn[];
  history: Turn[];
  receipt?: string;
  createdAt: number;
  updatedAt: number;
};

export type ChatScenarioCatalog = {
  scenarioId?: string;
  messages?: Record<string, Record<string, string>>;
  topics?: Array<{ id: string; label: string }>;
  details?: Array<{ id: string; label: string }>;
  followUps?: Array<{ id: string; label: string; content: string }>;
};

export type ChatContext = {
  workspace?: string | null;
  role?: string | null;
  inference?: { approved?: boolean; perProductLimit?: number | null; code?: string } | null;
};

export type CitationStatus = 'VERIFIED' | 'PARTIAL' | 'PENDING' | 'RESTRICTED';

export type Citation = {
  id: string;
  index: number;
  title: string;
  status: CitationStatus;
  source: KnowledgeSource | null;
};

export type CapabilitySummary = {
  id: string;
  product?: string;
  operation?: string;
  mode?: string;
  title?: string;
};
