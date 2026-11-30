# T12 — Firewall Agent: input/output hardening and reproducible metrics

**Status: PARTIAL (local source evidence)** · 2026-12-01
**Base:** `637c2ea8` on `main` · working tree local, no commit/push/deploy
**Environment:** macOS local · Node `22.23.5` · Astro `7.4.13`
**Change scope:** `src/shared/firewall-policy.mjs`, `src/server/firewall/{core,guard,provider,metrics}.mjs`, `src/server/agents/firewall-agent.mjs`, `src/shared/firewall-demo.mjs`, `src/server/governance/gateway.mjs`, `tests/firewall*.mjs`, `tests/fixtures/firewall-corpus-v1.mjs`, `docs/FIREWALL-DEVELOPMENT.md`.

## What changed

1. **Deterministic five-state contract preserved.** `ALLOW`, `WARN`, `REDACT`, `ESCALATE` (= `REQUEST_APPROVAL`), `DENY` (= `BLOCK`). No sixth state. `DENY` still outranks everything.
2. **Normalization.** `firewall-v4` strips bidi/zero-width/tag/variation characters, folds a conservative Cyrillic/Greek-to-Latin lookalike map, and normalizes Arabic-Indic digits. Literal tenant rules now match the same normalized view.
3. **Encoded inputs.** Bounded views for percent, HTML entities, `\u`/`\x` escapes, base64 and hex are decoded before matching. Redaction spans always map back to the original text, so the encoded form is replaced, not released.
4. **Output screening.** `evaluateOutput` blocks raw and encoded credentials, applies typed/decoded redaction, and returns `{action, reason, rule_id, rule_version, matcher_id, matcher_version}` evidence. On `OUTPUT_BLOCKED` the guard returns `output_evidence` and `output_length` but never the raw output.
5. **Advisory isolation.** `explainInjectionRisk` accepts only a preflight verdict and returns `advisory_only:true, decision_effect:'NONE'`. The Firewall agent returns `preflight` metadata and never applies model text to a decision. `DENY`/`ESCALATE`/`WARN` stop before provider resolution.
6. **No active policy.** Empty, disabled or structurally invalid rule sets still return `DENY` (`NO_ACTIVE_POLICY` / `INVALID_POLICY`). Output screening maps these to `OUTPUT_POLICY_UNAVAILABLE`/`OUTPUT_POLICY_BLOCK`.

## Evidence

| ID | Evidence |
|---|---|
| T12-E01 | Firewall suite: `57 PASS / 1 SKIP / 0 FAIL` (58 total; skip is the PG fixture without a local DB). |
| T12-E02 | Agent suite: `75 PASS / 2 SKIP / 0 FAIL` (77 total). |
| T12-E03 | API contract suite: `228/228 PASS`. |
| T12-E04 | Build: `67 public pages`, exit `0`. |
| T12-E05 | `firewall-corpus-v1`: TP 18 · FP 1 · TN 7 · FN 1; denominators positives 19, negatives 8, total 27; precision 18/19, recall 18/19, FPR 1/8, FNR 1/19. Two runs are `deepEqual` and the JSON strings match. |
| T12-E06 | `git diff --check` exit `0`. |

Measured commands:

```text
node --test tests/firewall.test.mjs tests/firewall-agent.test.mjs tests/firewall-demo.test.mjs \
  tests/firewall-governance.test.mjs tests/firewall-review-binding.test.mjs \
  tests/firewall-corpus.test.mjs tests/firewall-output.test.mjs tests/firewall-provider-negative.test.mjs
# tests 58 | pass 57 | fail 0 | skipped 1

node --test tests/agent-*.test.mjs
# tests 77 | pass 75 | fail 0 | skipped 2

node --test tests/api-contract*.test.mjs
# tests 228 | pass 228 | fail 0

ASTRO_TELEMETRY_DISABLED=1 npm run build
# 67 pages | exit 0

git diff --check
# exit 0
```

## Standards note (denominators unchanged)

| Criterion | Local effect | Limit |
|---|---|---|
| `R7-06-01` | Deterministic decisions + fail-closed controls extended to encoded views; source-level PASS maintained. | SOURCE only. |
| `R7-06-02` | New local re-test evidence is PASS (T12-E01). | The R7.1 canonical status stays `BLOCKED LOCAL` until the audit owner accepts the re-run; staging/live NOT VERIFIED. |
| `R7-06-03` | Not changed. `approvedProviders=[]` still means no approved provider is registered. | BLOCKED/FAIL_VERIFIED; needs owner approval and a reviewed registry entry. |
| `R7-07-03` | Not changed. External approved execution is unavailable. | BLOCKED/FAIL_VERIFIED; no owner authorization in this task. |
| `R6-09` | BLOCK/ESCALATE/WARN/tool-DENY zero provider calls proven by `tests/firewall-provider-negative.test.mjs`. | Local harness only. |
| `R6-11` | Output filtering blocks raw and encoded credential/injection with evidence. | Local harness only; no streaming proof. |

No criterion was removed, re-weighted or re-scored. R7.1 totals and the 83-condition denominator are untouched.

## Explicit limits

- No provider is registered or called externally; `R7-06-03` and `R7-07-03` remain blocked.
- No staging/production/Neon/Cloudflare/DNS/deploy action was performed.
- Output-block decisions are returned with evidence but are not persisted as a new decision row; the existing decision rows persist matcher/rule/version/reason for input decisions.
- The corpus covers bounded pattern detection only. The semantic-paraphrase FN and quoted-instruction FP are counted and documented, not hidden.
- Nested encodings beyond one decode pass and encodings outside the five implemented families are not claimed.

## Rollback

1. Restore the previous `firewall-v3` version of `src/shared/firewall-policy.mjs` and the previous `core/guard/provider/firewall-agent` files from `637c2ea8`.
2. Remove `src/server/firewall/metrics.mjs`, `tests/fixtures/firewall-corpus-v1.mjs`, `tests/firewall-corpus.test.mjs`, `tests/firewall-output.test.mjs`, `tests/firewall-provider-negative.test.mjs`.
3. Keep provider execution closed: the approved registry is empty and `PROVIDER_NOT_CONFIGURED` remains the only truthful state.
4. Re-run the firewall suite and `git diff --check`; no data migration is involved.
