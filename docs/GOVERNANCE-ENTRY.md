# Governance entry — one gate for every agent execution

**Status:** implemented and verified locally (unit + synthetic integration). Live
provider execution remains **off**.

## The single path

```
agent route / orchestrator / secure-chat / firewall / human-gate resume
        ↓
createGovernedRuntime().start|step|resume|retry|beginProviderAttempt|providerEvidence|settleProviderAttempt
        ↓
agentEntry.authorize()                 (src/server/governance/agent-entry.mjs)
        ↓
gateway.authorize()                    (src/server/governance/gateway.mjs)
        ↓
evaluate (risk matrix + input firewall)
        ↓
gate + (approval when required)
        ↓
signed receipt                         (EVENT key, hash-chained journal)
```

`src/server/agents/runtime.mjs` is still the bounded state machine, but product
code only receives the governed facade. A raw runtime is never exported to a
route: `src/server/agents/instance.mjs` builds it inside
`createGovernedRuntime({ runtime, entry })`, and the Human Gate resume path does
the same. The static rule in `tests/governance-entry.test.mjs` fails if an agent
route imports `agents/runtime.mjs` or if a production entry stops using the
facade.

## Refusal contract

One shape for every refusal, produced by `KernelError(403, code, message)`:

| code | meaning |
| --- | --- |
| `GATEWAY_POLICY_MISSING` | no server-owned policy is published — nothing runs |
| `GATEWAY_POLICY_INVALID` | the configured policy cannot be parsed |
| `GOVERNANCE_DENIED` | risk, input firewall or grant blocked the request |
| `GOVERNANCE_APPROVAL_REQUIRED` | the gate requires a human decision first |
| `GOVERNANCE_RECEIPT_UNAVAILABLE` | 503: accepted but the receipt cannot be signed |

Every error also carries `error.contract = 'aigas-governance-decision-v1'` and
`error.decision` (decision contract, mode, outcome, pins). Over HTTP the shared
error envelope reports the same `status`/`code`/`message`.

## Acceptance

- Rejected execution: zero provider calls, zero gateway evidence rows, zero
  receipts, and the governed runtime is never called.
- Accepted execution: one signed receipt (`aigas-governance-receipt-v1`) that
  verifies with the same Ledger EVENT keyring used by `ledger/signing.mjs`.
- Missing policy: 403 `GATEWAY_POLICY_MISSING`, zero effect.
- Missing signing key: 503 `GOVERNANCE_RECEIPT_UNAVAILABLE`, no acceptance.

Run:

```bash
node --test tests/governance-gateway.test.mjs tests/agent-contract-matrix.test.mjs tests/governance-entry.test.mjs
```

## Operational switches (live stays off)

| variable | default | effect |
| --- | --- | --- |
| `AIGAS_GOVERNANCE_GATEWAY` | unset → `SYNTHETIC_LAB` | `live` enables provider egress |
| `AIGAS_GOVERNANCE_POLICY` | unset → refuse | JSON policy document (`version`, `rules`, `risk.high`) |
| `AIGAS_LEDGER_KEYRING` or `AIGAS_LEDGER_SIGNING_*` | unset → refuse accepted runs | signs the receipt |

Without `AIGAS_GOVERNANCE_POLICY`, every agent execution returns 403. That is the
intended fail-closed default, not a bug.

## Not verified

- Live provider egress, durable gateway store (`createFileStore` is not wired in
  `governance/instance.mjs`; lab uses the in-memory store) and the DB-backed
  Ledger append are **NOT VERIFIED**.
- The receipt journal is in-process for the lab. Durable custody is a deployment
  decision and is not claimed here.
- No customer execution was enabled by this change.
