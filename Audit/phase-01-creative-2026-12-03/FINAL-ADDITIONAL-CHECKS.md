# Additional checks — 2026-12-03

Status PARTIAL. Source HEAD `85cfc6bd657cb6537ae12f0a7d5d78e2f3e78387`. This supplements prior reports and does not assert exhaustive review.

## Pricing calculator

All 11 native range controls were focused and exercised with End then Home. Each reached its displayed maximum and minimum and its associated amount changed; see [calculator-boundaries.json](calculator-boundaries.json). Examples: 20 additional inboxes $40, 10 numbers $30, 10 databases $155.52, $5,000 ads $5,500, 10,000 contact lookups $120. These are displayed estimates, not a complete independent billing calculation.

Quality, clip and depth modes were successfully selected using their actual ARIA `tab` role after the earlier `button` locator timed out. High/Medium images, muted/audio video, Detailed search, Standard/Thorough research and prospects reported `aria-selected=true` and changed the displayed amount. Right Arrow moved image quality from Low to Medium. [calculator-modes.json](calculator-modes.json). Other option combinations and tab traversal remain unverified.

## Public synthetic lab

Five Firewall selections returned the corresponding ALLOW, WARN, REDACT, ESCALATE and BLOCK outcomes in the browser-local lab; [firewall-cases.json](firewall-cases.json). Human Gate independent review showed APPROVED and then REJECTED matching the selected option, with no external action; [human-gate-cases.json](human-gate-cases.json). Ledger verification was triggered on a clean and a locally tampered copy but no conclusive verification result was captured from the visible main content, so neither case is marked PASS; [ledger-cases.json](ledger-cases.json). Earlier Risk default 1/9 and synthetic Ledger insertion are documented in INTERACTION-MOTION-FOLLOWUP.md. This is not validation of an authenticated enterprise service.

## Scroll trace

Chrome DevTools recorded a non-navigation performance trace while scripted scrolling advanced 30 increments over 2.526 seconds to `scrollY=8506`; tool summary reported CLS 0.00 for that trace, CPU 1x, no network throttling. It did not provide a measured animation frame rate or identify parallax, and raw trace data were not saved. The preceding entry trace and WAAPI samples remain separately documented; no GSAP/Rive attribution is supported.

## Protected environment

The live app/auth surfaces tested previously returned 404. An independent local `npm run dev -- --host 127.0.0.1 --port 4399` did not start: Astro reported an existing process on 127.0.0.1:4321 (pid 88349). That process's source identity and configuration were not established; it was neither stopped nor relied upon. Authenticated protected journeys remain BLOCKED pending an identified isolated environment and authorized synthetic accounts.

## Remaining limitations

This round did not manually inspect all 111 screenshot captures or each start/middle/end visual state; all reference interactions and keyboard combinations are not exhaustively covered. Motion reduced-preference and mobile comparison, per-effect timing attribution, Human Gate linked escalation, Ledger clean/tampered verdict, and complete protected product flows remain unverified. No application or production changes were made.
