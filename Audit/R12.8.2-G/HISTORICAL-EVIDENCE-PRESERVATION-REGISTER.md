# Historical Evidence Preservation Register — BRIGHT AI Audit

- Generated: 2026-12-21T11:14:18.496Z
- HEAD at generation: `1f9c480de06db64ffeb844bf65b18a45ca442b35`
- Total deletion events reconstructed from git history: **2869** (unique paths: 2867; deletion commits: 16).
- Full per-file register: `HISTORICAL-EVIDENCE-PRESERVATION-REGISTER.csv` (path, last/deletion commit, stage, evidence type, documented deletion reason, restorability command, sensitive-data risk).
- Machine summary: `HISTORICAL-EVIDENCE-PRESERVATION-REGISTER.json`.

## Deletion reason
Every deletion commit inspected carries the generic message `update site`; no per-file deletion reason is documented in git history. This register records that absence rather than inventing a rationale.

## Restoration rule
- No file was restored by this register and no deleted content was opened.
- Restorability is from git history: `git show <deletion_commit>^:"<path>"`.
- Entries under `sensitive_data_risk != low-by-name-only` require manual review before restoration; the classification is name-based only.

## Counts by stage (top 20)
| Stage | Deleted files |
|---|---:|
| Audit/outhers | 734 |
| Audit/phase-01-creative-2026-12-03 | 255 |
| Audit/R8.7 | 176 |
| Audit/phase-03-production-2026-12-03 | 176 |
| G-D16 | 154 |
| Audit/R12.4 | 146 |
| Audit/BRIGHTAI-PHASE-03.2-updated | 112 |
| Audit/BRIGHTAI-PHASE-03-STUDIES | 104 |
| Audit/R12.8.2-G | 91 |
| Audit/R8.3 | 62 |
| Audit/R8.6 | 59 |
| Audit/R51 | 54 |
| Audit/R10.7 | 52 |
| Audit/R8.4 | 52 |
| Audit/R7.1 | 47 |
| Audit/R12.5 | 46 |
| Audit/phase-02-creative-2026-12-03 | 45 |
| Audit/phase-02-1-universe | 44 |
| Audit/R7.0 | 37 |
| Audit/R12.0 | 33 |

## Counts by evidence type
| Type | Deleted files |
|---|---:|
| visual-evidence | 1322 |
| structured-evidence | 638 |
| report | 546 |
| data-table | 103 |
| script | 67 |
| log-or-note | 53 |
| html-report | 28 |
| http-capture | 28 |
| test-log | 16 |
| style-evidence | 8 |
| config | 7 |
| other:woff2 | 5 |
| other:cjs | 5 |
| other:sql | 5 |
| other:sh | 4 |
| other:xml | 4 |
| other:jsonl | 3 |
| other:diff | 3 |
| other:lua | 3 |
| other:jpg | 3 |
| other:dot | 3 |
| other:riv | 2 |
| other:webm | 2 |
| other:md" | 2 |
| other:gz | 2 |
| other:psd | 1 |
| other:gif | 1 |
| other:sha256 | 1 |
| other:patch | 1 |
| other:tsv | 1 |
| other:pyc | 1 |
| other:dump | 1 |

## R12.8.2-G deletions

Files under `Audit/R12.8.2-G/`: **245**.

| Deletion commit | Date | Stage | Type | Path | Risk |
|---|---|---|---|---|---|
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall-1024-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall-1024-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall-1440-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall-1440-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall-1920-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall-1920-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall-320-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall-320-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall-360-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall-360-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall-375-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall-375-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall-390-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall-390-dark.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall-390-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall-390-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall-768-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall-768-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/firewall.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd15-advisory-unavailable-390-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd15-decision-context-1440-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd15-decision-context-320-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd15-decision-context-390-dark.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd15-decision-context-390-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-advisory-stub-390-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-comparison-390-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-info-confirm-390-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-info-form-390-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-inspector-390-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-investigation-1440-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-investigation-390-dark.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-investigation-390-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-open-390-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-overview-1024-dark.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-overview-1024-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-overview-1440-dark.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-overview-1440-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-overview-1920-dark.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-overview-1920-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-overview-320-dark.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-overview-320-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-overview-360-dark.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-overview-360-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-overview-375-dark.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-overview-375-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-overview-390-dark.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-overview-390-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-overview-768-dark.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-overview-768-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-responded-390-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/gd16-stale-advisory-390-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-1024-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-1024-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-1440-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-1440-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-1920-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-1920-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-320-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-320-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-360-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-360-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-375-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-375-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-390-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-390-dark.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-390-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-390-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-768-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-768-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-decision-dialog-390.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-empty-queue-390.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-recorded-decision-390.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-restricted-self-review-390.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate-unknown-outcome-390.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/human-gate.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel-1024-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel-1024-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel-1440-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel-1440-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel-1920-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel-1920-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel-320-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel-320-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel-360-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel-360-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel-375-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel-375-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel-390-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel-390-dark.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel-390-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel-390-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel-768-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel-768-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/kernel.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger-1024-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger-1024-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger-1440-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger-1440-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger-1920-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger-1920-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger-320-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger-320-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger-360-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger-360-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger-375-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger-375-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger-390-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger-390-dark.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger-390-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger-390-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger-768-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger-768-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/ledger.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine-1024-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine-1024-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine-1440-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine-1440-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine-1920-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine-1920-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine-320-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine-320-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine-360-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine-360-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine-375-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine-375-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine-390-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine-390-dark.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine-390-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine-390-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine-768-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine-768-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/risk-engine.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat-1024-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat-1024-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat-1440-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat-1440-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat-1920-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat-1920-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat-320-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat-320-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat-360-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat-360-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat-375-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat-375-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat-390-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat-390-dark.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat-390-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat-390-light.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat-768-dark-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat-768-light-viewport.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/secure-chat.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/sign-in-1440.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/sign-in-390.png` | low-by-name-only |
| `a8d10b429fea` | 2026-12-21T13:30:48+03:00 | G-D16 | visual-evidence | `Audit/R12.8.2-G/evidence/gd16/trial-before-activation.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-1024-dark-viewport.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-1024-light-viewport.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-1440-dark-viewport.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-1440-light-viewport.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-1920-dark-viewport.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-1920-light-viewport.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-320-dark-viewport.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-320-light-viewport.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-360-dark-viewport.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-360-light-viewport.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-375-dark-viewport.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-375-light-viewport.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-390-dark-viewport.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-390-dark.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-390-light-viewport.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-390-light.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-768-dark-viewport.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-768-light-viewport.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-decision-dialog-390.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-empty-queue-390.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate-restricted-self-review-390.png` | low-by-name-only |
| `697f9c591a26` | 2026-12-21T04:58:24+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd14/human-gate.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/after/lab-risk-engine-capability-open-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/after/lab-risk-engine-sovereign-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/after/lab-risk-engine-sovereign-390.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | structured-evidence | `Audit/R12.8.2-G/evidence/after/sovereign-review.json` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | structured-evidence | `Audit/R12.8.2-G/evidence/before/baseline-metrics.json` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/capability-whatif-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/capability-whatif-390.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/lab-firewall-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/lab-firewall-390.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/lab-human-gate-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/lab-human-gate-390.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/lab-kernel-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/lab-kernel-390.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/lab-ledger-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/lab-ledger-390.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/lab-risk-engine-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/lab-risk-engine-390.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/lab-secure-chat-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/lab-secure-chat-390.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/public-home-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/public-home-390.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | structured-evidence | `Audit/R12.8.2-G/evidence/before/public-metrics.json` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/public-pricing-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/public-pricing-390.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/public-products-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/public-products-390.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/public-products-firewall-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/public-products-firewall-390.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/public-status-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/public-status-390.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/public-trust-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/before/public-trust-390.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd01/dialog-confirm.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd01/docs-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd01/docs-390.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd01/drawer.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd01/firewall-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd01/human-gate-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd01/kernel-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd01/kernel-390.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd01/ledger-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd01/risk-engine-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd01/section-actions.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd01/section-ai.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd01/section-forms.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd01/section-overlays.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd01/section-tables.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd01/section-viz.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd01/section-workflow.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd01/secure-chat-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd02/kernel-1440-fold.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd02/kernel-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd02/kernel-390-fold.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd02/kernel-390.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | structured-evidence | `Audit/R12.8.2-G/evidence/gd02/verification-run.json` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd03/gd03-1024.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd03/gd03-1280.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd03/gd03-1440-advisory.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd03/gd03-1440-ai.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd03/gd03-1440-allow.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd03/gd03-1440-context.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd03/gd03-1440-initial.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd03/gd03-1440-redact.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd03/gd03-320.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd03/gd03-390-sheet.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd03/gd03-390.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd03/gd03-768.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd06/desktop-1440.png` | low-by-name-only |
| `079e4d7a5adf` | 2026-12-21T03:40:27+03:00 | Audit/R12.8.2-G | visual-evidence | `Audit/R12.8.2-G/evidence/gd06/mobile-390.png` | low-by-name-only |

## Sensitive-risk names requiring review

| Path | Risk | Deletion commit |
|---|---|---|
| `Audit/R10.0/AUTH-PRODUCTION-READINESS.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/R10.0/NEON-SCHEMA-PARITY.md` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R10.0/evidence/cloudflare-readonly-snapshot.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R10.0/evidence/neon-readonly-snapshot.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R10.0/evidence/render-readonly-snapshot.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R10.1/AUTH-E2E-EVIDENCE.json` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/R10.1/CLOUDFLARE-CUTOVER-PLAN.md` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R10.1/NEON-PARITY-REPORT.md` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R10.1/RENDER-READINESS-REPORT.md` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R10.1/evidence/google-oauth-chain-2026-12-11.json` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/R10.1/evidence/neon-owner-authenticated-review.json` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/R10.1/evidence/neon-staging-parity-and-archive-addendum.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R10.1/evidence/neon-staging-schema-gap-2026-12-11.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R10.4/AUTH-CACHE-ISOLATION.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/R10.6/AUTHENTICATION-FLOW-MATRIX.json` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/R10.6/evidence/authenticated-shell-fail-closed.png` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/R10.7.1/NEON-MIGRATION-REHEARSAL.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R10.7/AUTH-E2E-EVIDENCE.json` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/R10.7/NEON-SCHEMA-VALIDATION.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R10.7/evidence/production-headers-2026-12-11.txt` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.0/04-ENVIRONMENT-IDENTITY-MATRIX.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.0/05-RENDER-DEPLOYMENT-REPORT.md` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.0/06-NEON-ISOLATION-REPORT.md` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.0/07-AUTH-ACCEPTANCE-MATRIX.json` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/R12.0/17-CLOUDFLARE-CUTOVER-REPORT.md` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.3/GOOGLE-OAUTH-EVIDENCE.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/R12.3/NEON-PARITY-REPORT.md` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.3/RENDER-CLOUDFLARE-TOPOLOGY.md` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.3/evidence/environment.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.3/evidence/neon-parity.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.3/evidence/render-topology.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.4/AUTH-AND-ENTITLEMENTS/RESULTS.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/R12.4/AUTH-AND-ENTITLEMENTS/header.json` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/R12.4/DATABASE/neon.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.5/AUTH/GOOGLE-OAUTH-VERIFICATION.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/R12.5/AUTH/REAL-OAUTH-EVIDENCE.json` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/R12.5/AUTH/SESSION-LIFECYCLE.json` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/R12.5/CLOUDFLARE/CACHE-ISOLATION.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.5/CLOUDFLARE/DNS-CHANGE-PLAN.md` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.5/CLOUDFLARE/ORIGIN-TOPOLOGY.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.5/CLOUDFLARE/SECURITY-HEADERS.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.5/ENVIRONMENT-READINESS.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.5/NEON/MIGRATION-PLAN.md` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.5/NEON/MIGRATION-REHEARSAL.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.5/NEON/RECOVERY-PLAN.md` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.5/NEON/RLS-VERIFICATION.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.5/NEON/RUNTIME-ROLE-VERIFICATION.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.5/NEON/SCHEMA-DIFF.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.5/RENDER/DEPLOYMENT-EVIDENCE.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.5/RENDER/READINESS-RESULTS.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.5/RENDER/RELEASE-PROVENANCE.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R12.5/RENDER/SERVICE-INVENTORY.json` | review-required-external-snapshot-name | `1dab3b4bc7f5` |
| `Audit/R7.1/AUTH-REGRESSION-REPORT.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/R8.3/AUTHORIZATION-EVIDENCE.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/R8.7/AUTHENTICATION-EVIDENCE.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-lab-2026-12-04/AUTH-EXECUTION-REPORT.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-lab-2026-12-04/AUTH-FINAL-SCORECARD.json` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-lab-2026-12-04/AUTH-RELEASE-CHECKLIST.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-lab-2026-12-04/AUTH-UI-DESIGN-SPEC.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-lab-2026-12-04/SIGNOUT-MOTION-SPEC.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-lab-2026-12-04/visual/account-menu.png` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-lab-2026-12-04/visual/followup-account-profile.png` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-lab-2026-12-04/visual/followup-sign-out-unconfirmed.png` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-lab-2026-12-04/visual/google-cancelled.png` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-lab-2026-12-04/visual/google-network-error.png` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-lab-2026-12-04/visual/sign-in-1440.png` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-lab-2026-12-04/visual/sign-in-390.png` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-lab-2026-12-04/visual/sign-out-pending.png` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-lab-2026-12-04/visual/signed-out.png` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-lab-2026-12-04/visual/trial-active.png` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-lab-2026-12-04/visual/trial-before-activation.png` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r3-2026-12-06/AUTH-R3-ARCHITECTURE.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r3-2026-12-06/AUTH-R3-BLOCKER-REGISTER.json` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r3-2026-12-06/AUTH-R3-DATABASE-PARITY.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r3-2026-12-06/AUTH-R3-EXECUTION-REPORT.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r3-2026-12-06/AUTH-R3-FINAL-SCORECARD.json` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r3-2026-12-06/AUTH-R3-RELEASE-CHECKLIST.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r3-2026-12-06/AUTH-R3-ROLLBACK-PLAN.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r3-2026-12-06/AUTH-R3-SECURITY-CLOSURE.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r3-2026-12-06/AUTH-R3-TEST-MATRIX.json` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r3-2026-12-06/render-staging-retention-candidate.yaml` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r4-2026-12-06/AUTH-R4-DATABASE-VERIFICATION.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r4-2026-12-06/AUTH-R4-EXECUTION-REPORT.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r4-2026-12-06/AUTH-R4-FINAL-SCORECARD.json` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r4-2026-12-06/AUTH-R4-INFRASTRUCTURE-PARITY.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r4-2026-12-06/AUTH-R4-PRODUCT-TEST-MATRIX.json` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r4-2026-12-06/AUTH-R4-PRODUCTION-VERIFICATION.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r4-2026-12-06/AUTH-R4-REAL-AUTH-VERIFICATION.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r4-2026-12-06/AUTH-R4-RELEASE-APPROVAL.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r4-2026-12-06/AUTH-R4-ROLLBACK-PLAN.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r4-2026-12-06/AUTH-R4-SECURITY-CLOSURE.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/auth-r4-2026-12-06/AUTH-R4-STAGING-EVIDENCE.md` | review-required-credential-name | `1dab3b4bc7f5` |
| `Audit/R8.6/evidence/auth/account-menu.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/account-profile.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/email-account-error.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/email-active.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/email-expired-unconfirmed.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/email-membership-capabilities.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/email-multiple-memberships.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/email-pre-activation.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/email-purge-confirmed.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/email-read-only.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/email-session-expired.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/email-unverified.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/google-cancelled.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/google-network-error.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/sign-in-1440.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/sign-in-390.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/sign-out-pending.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/sign-out-unconfirmed.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/signed-out.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/trial-active.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/R8.6/evidence/auth/trial-before-activation.png` | review-required-credential-name | `b4f4363a9eea` |
| `Audit/auth-lab-2026-12-04/AUTH-ARCHITECTURE.md` | review-required-credential-name | `b423d92b34c3` |
| `Audit/auth-lab-2026-12-04/AUTH-CODE.diff` | review-required-credential-name | `b423d92b34c3` |
| `Audit/auth-lab-2026-12-04/AUTH-FOLLOWUP-CODE.diff` | review-required-credential-name | `b423d92b34c3` |
| `Audit/auth-lab-2026-12-04/AUTH-FOLLOWUP-VERIFICATION.md` | review-required-credential-name | `b423d92b34c3` |
| `Audit/auth-lab-2026-12-04/AUTH-ROLLBACK-PLAN.md` | review-required-credential-name | `b423d92b34c3` |
| `Audit/auth-lab-2026-12-04/AUTH-SECURITY-THREAT-MODEL.md` | review-required-credential-name | `b423d92b34c3` |
| `Audit/auth-lab-2026-12-04/AUTH-TECHNICAL-EVIDENCE.json` | review-required-credential-name | `b423d92b34c3` |
| `Audit/auth-lab-2026-12-04/AUTH-TEST-RESULTS.md` | review-required-credential-name | `b423d92b34c3` |
| `Audit/auth-lab-2026-12-04/CHANGED-FILES.txt` | review-required-credential-name | `b423d92b34c3` |
| `Audit/auth-lab-2026-12-04/DATABASE-IDENTITY-MAPPING.md` | review-required-credential-name | `b423d92b34c3` |
| `Audit/auth-lab-2026-12-04/GOOGLE-OAUTH-INTEGRATION.md` | review-required-credential-name | `b423d92b34c3` |
| `Audit/auth-lab-2026-12-04/LAB-ACCESS-CONTROL.md` | review-required-credential-name | `b423d92b34c3` |
| `Audit/BRIGHTAI-PHASE-03-STUDIES/baseline/originals/environment.png` | review-required-external-snapshot-name | `7f7f62bfe629` |
| `Audit/phase-02-1-universe/originals/environment.png` | review-required-external-snapshot-name | `7f7f62bfe629` |
| `Audit/phase-02-creative-2026-12-03/render-art.py` | review-required-external-snapshot-name | `7f7f62bfe629` |
| `Audit/R51/NEON-CATALOG-PARITY.csv` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/R51/NEON-MIGRATION-RECEIPTS-42.csv` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/R51/P01-local/live/enterprise-inquiry.body` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/R51/P01-local/live/enterprise-inquiry.headers` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/R51/P01-local/live/healthz.body` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/R51/P01-local/live/healthz.headers` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/R51/P01-local/live/measurement-status.body` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/R51/P01-local/live/measurement-status.headers` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/R51/P01-local/live/readyz.body` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/R51/P01-local/live/readyz.headers` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/R51/P01-local/live/trial-availability.body` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/R51/P01-local/live/trial-availability.headers` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/outhers/R63/R51-SCORE-SNAPSHOT.json` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/outhers/days-22-29-closure-2026-11-24/auth-browser.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/final-360-2026-11-10/BRIGHTAI-BETA-GATE-FINAL-2026-11-08/15-FINAL-OPENCODE-PROMPTS/05-NEON-STAGING-MIGRATION-PARITY.md` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/outhers/final-360-2026-11-10/BRIGHTAI-BETA-GATE-FINAL-2026-11-08/15-FINAL-OPENCODE-PROMPTS/06-NEON-LEAST-PRIVILEGE-RLS.md` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/outhers/final-360-2026-11-10/BRIGHTAI-BETA-GATE-FINAL-2026-11-08/15-FINAL-OPENCODE-PROMPTS/07-AUTH-FIRST-TENANT-INVITES.md` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/final-360-2026-11-10/BRIGHTAI-BETA-GATE-FINAL-2026-11-08/p05-auth-identity-2026-11-10/REPORT.md` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/final-360-2026-11-10/credentials.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/healthz-readiness-2026-11-24/authorization-2026-11-25/REPORT.md` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/healthz-readiness-2026-11-24/authorization-2026-11-25/rls.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/healthz-readiness-2026-11-24/authorization-2026-11-25/routes.csv` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/intent-map-2026-11-17/evidence/guide-source-snapshot.json` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/outhers/local-trial-2026-11-11/p02-staging-parity-2026-11-10/p03-runtime-rls-2026-11-10/neon-staging-posture.json` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/outhers/p11-trial-commercial-auth-2026-11-29/REPORT.md` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/r51-p02-2026-11-26/catalog-snapshot.json` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/outhers/schema-parity-neon-evidence.json` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/outhers/security-headers-2026-11-25/REPORT.md` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/PLAN.md` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/REPORT.md` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/SCHEMA-UX-AUTHORITY.md` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/__pycache__/collect.cpython-313.pyc` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/backlink-prospects.csv` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/browser-lab.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/browser.mjs` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/collect.py` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/file-plan.csv` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/ga4-channels.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/ga4-events.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/ga4-landings.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/ga4-previous-channels.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/gsc-compare.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/gsc-country.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/gsc-inspection-legacy.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/gsc-inspection-new.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/gsc-pages.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/gsc-previous-total.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/gsc-queries.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/gsc-sitemaps.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/gsc-total.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/internal-linking-plan.csv` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/internal-links.csv` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/issues.csv` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/legacy-migration.csv` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/live-discovery.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/live-http.csv` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/live-http.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/live-summary.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/live.py` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/main-text.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/plans.py` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/provenance.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/route-inventory-all.csv` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/route-inventory.csv` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/route-inventory.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/route-source-patterns.csv` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/schema-map-current.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/source-scan.csv` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/summary.json` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/seo-authority-2026-11-17/topical-map.csv` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/outhers/t04-neon-2026-11-30/REPORT.md` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/outhers/t04-neon-2026-11-30/rehearsal.json` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/r8-t02-migration-parity-2026-12-01/evidence/ledger-test-snapshot.json` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/r8-t13-secret-scan-2026-12-01/HANDOFF.md` | review-required-credential-name | `85cfc6bd657c` |
| `Audit/t01-origin-bind-2026-12-01/candidate/app.body` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/t01-origin-bind-2026-12-01/candidate/app.headers` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/t01-origin-bind-2026-12-01/candidate/healthz.body` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/t01-origin-bind-2026-12-01/candidate/healthz.headers` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/t01-origin-bind-2026-12-01/candidate/readyz.body` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/t01-origin-bind-2026-12-01/candidate/readyz.headers` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/t01-origin-bind-2026-12-01/domain/app.body` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/t01-origin-bind-2026-12-01/domain/app.headers` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/t01-origin-bind-2026-12-01/domain/healthz.body` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/t01-origin-bind-2026-12-01/domain/healthz.headers` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/t01-origin-bind-2026-12-01/domain/readyz.body` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/t01-origin-bind-2026-12-01/domain/readyz.headers` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/t01-origin-bind-2026-12-01/local/app.body` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/t01-origin-bind-2026-12-01/local/app.headers` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/t01-origin-bind-2026-12-01/local/healthz.body` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/t01-origin-bind-2026-12-01/local/healthz.headers` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/t01-origin-bind-2026-12-01/local/readyz.body` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/t01-origin-bind-2026-12-01/local/readyz.headers` | review-required-external-snapshot-name | `85cfc6bd657c` |
| `Audit/t08-edge-headers-2026-12-02/REPORT.md` | review-required-external-snapshot-name | `85cfc6bd657c` |

## Preservation findings
- The recent commit `a8d10b429` deleted 154 files under `Audit/R12.8.2-G/evidence/gd16/` (visual evidence from G-D16). The G-D17 E2E run regenerated a fresh `gd16/` evidence set under `Audit/R12.8.2-G/evidence/gd16/`; those are new artifacts from this run, not a git restore.
- No deletion is documented as intentional cleanup; the register classifies the gap as a traceability risk and does not restore or delete any file.
- Production/external snapshots named cloudflare/neon/render or HTTP headers/body are flagged for review before any restoration.

