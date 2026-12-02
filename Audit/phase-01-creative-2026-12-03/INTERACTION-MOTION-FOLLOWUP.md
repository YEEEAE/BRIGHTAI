# Interaction, motion and live baseline follow-up — 2026-12-03

Status: PARTIAL. Inspected source HEAD `85cfc6bd657cb6537ae12f0a7d5d78e2f3e78387`; no source or production change. This adds evidence to `REPORT.md` and `CONTINUATION.md`.

## Keyboard and reference interactions

On the Cofounder home page, focus placed on “Business positioning” and Enter opened its dialog and moved focus to its close button. In a six-Tab sample the next focus was the dialog CTA, then BODY and the background navigation links Home, Start, Build and Sell: focus was not contained within the displayed dialog in this browser run. Escape was separately retested immediately after opening; after 800ms the dialog was removed, but focus was on BODY rather than the opener. This is a reproducible sampled concern, not a comprehensive keyboard accessibility audit. See [keyboard-test.json](keyboard-test.json). The earlier run verified all 12 capability dialog opens and closes with a pointer.

On [the docs pricing calculator](https://docs.cofounder.co/pricing), keyboard End on the first range changed additional inboxes from 5 to 20 and the corresponding amount from $10 to $40. The resulting estimated credits used displayed $59.55 and additional credits needed $19.55. The default 5-inbox case was not captured with its overall total; no claim is made about full calculation correctness. See [calculator-test.json](calculator-test.json). An initial attempt to select the High quality option timed out after browser sessions changed; all other range limits, options, rounding and keyboard cases remain NOT TESTED.

## Live BRIGHT AI

[Live survey](live-survey.json): `/products/`, `/demo/governance/`, and `/request-access/` returned 200. The following returned actual 404 pages on the live domain: `/auth/sign-up/`, `/app/trial/`, `/app/secure-chat/`, `/app/human-gate/`, `/app/firewall/`, `/app/ledger/`, `/app/risk-engine/`. These results cannot verify authenticated behavior; no login or access restriction was bypassed. They are consistent with, but do not themselves establish the cause of, the existing static-origin blocker documented in Project Mind.

In the public synthetic lab, navigate by the section links before interacting. The first attempt to click controls from the overview timed out because their panels were not active. After opening each section, the default Firewall sample returned ALLOW; default Risk Engine returned 1×1=1/9 LOW and explicitly labeled its methodology draft; Ledger added a third synthetic event and described the chain as unsigned. [live-lab-test.json](live-lab-test.json) contains the results. No export or external submission was made. Human Gate approval/rejection, Secure Chat public demo, alternative samples and mobile/keyboard journeys were not tested in this pass.

## DevTools trace

Chrome DevTools captured a 6.45-second auto-stopped navigation trace of `https://cofounder.co/`, no CPU/network throttling. The tool reported lab LCP 609ms and CLS 0.00 for that single load. These are lab observations, not an audit of animation smoothness, scroll-linked movement, the complete site or user performance. The trace was an initial-navigation trace, not a scroll-interaction recording, and the raw trace was not saved; no video was recorded. Previous WAAPI timing samples are in [motion-samples.json](motion-samples.json). Attribution to GSAP/Rive and a comprehensive reduced-motion verdict remain unverified.

## Visual evidence and limits

The preceding capture pass stored 111 scrolled screenshots for 37 pages at three sizes. The desktop pricing and comparison captures and mobile students capture were visually sampled, but the entire screenshot corpus and each intermediate interaction state have not been manually reviewed. Full-page captures flatten time and do not establish start/middle/end animation states. Individual comparison, article, guide, pricing and product page visual states, keyboard sequence, mobile and hover behavior remain open. Continue reviewing these by page family and record observation, viewport, scroll position and evidence for each.

## Priority findings and handoff

1. **Reference dialog keyboard containment/focus return:** observed focus escaped to background; Escape closed but focus returned to BODY in the separate sample. Verify in a second browser and with assistive technology before generalizing; BRIGHT AI should implement and test the expected modal focus behavior.
2. **Live protected surfaces unavailable at the observed domain:** 404 prevents authenticated trial, workspace and product flow assessment. An authorized working environment and suitable synthetic accounts are needed; do not infer implementation absence from these 404s.
3. **Motion evidence incomplete:** collect video or a trace that includes deliberate scroll, hover and interaction, then compare reduced motion and mobile. Do not infer reference library from appearance.
4. **Calculator and visual corpus incomplete:** test all ranges, mode buttons and boundary cases and manually inspect the screenshot corpus including mid-transition states.
