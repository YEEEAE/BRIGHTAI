export type LedgerEntry = {
  id: string; sequence_no: number; event_type: string; hash: string;
  hash_profile: string; previous_hash: string | null; created_at: string;
  created_by?: string | null;
  payload?: Record<string, unknown>;
};

export type SyntheticEntry = LedgerEntry & { payload: { actor: string; detail: string; synthetic: true } };
