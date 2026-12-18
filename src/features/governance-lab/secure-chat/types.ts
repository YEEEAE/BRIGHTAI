export type Turn = { role: 'user' | 'assistant'; content: string };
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
  intelligence?: { rich_output?: import('../../../scripts/ai-response-renderer').RichOutput; inference?: { provider?: string; model?: string } };
  generative_ui?: import('../../../scripts/ai-response-renderer').GenerativeUi;
};

export type Conversation = {
  id: string;
  draft: string;
  turns: { turn: Turn; evidence?: ChatResult }[];
  history: Turn[];
  receipt?: string;
};
