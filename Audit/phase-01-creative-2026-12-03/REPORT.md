# Phase 01 — Creative experience research (PARTIAL)

Date: 2026-12-03 Asia/Riyadh. Source baseline: `4690635c97d4b9c36bdfd09adaa734b383e3e6c4`, branch `main`. The live site and local source are distinct: deployed SHA was not verified. This is an initial evidence pack, not an exhaustive audit or Phase 02 implementation approval. No application files or production services were modified.

## Reference Experience Atlas and Visual Pattern Inventory

**Observed**, https://cofounder.co/: the desktop hero is a full-bleed pixel-art landscape with a blue sky, clouds, a distant city, trees and meadow, and a laptop and notebook in the foreground. The large text and CTA sit on the left; landscape transitions into the light page via an irregular pixel edge. The rest of the page uses spacious off-white surfaces, restrained grey typography, small monospace labels, pale interface mockups and a saturated blue product section. Sections proceed through product orchestration, launch/grow/operate, guide chapters, tools/approvals, industry word grid and footer. Computed body/section backgrounds sampled included `rgb(245,245,242)` and `rgb(26,111,209)`; sampled fonts included Neoris and IBM Plex Mono. See [desktop](screenshots/cofounder-desktop.png), [tablet](screenshots/cofounder-tablet.png), [mobile](screenshots/cofounder-mobile.png). Full-page screenshots are single moments and may capture components before scroll-triggered states settle.

**Interpretation:** The illustration makes an abstract product tangible, while the lighter product panels provide contrast and detail. A possible BRIGHT AI adaptation is an original, culturally appropriate governance landscape paired with factual, explicitly synthetic product demonstrations; this is a proposal, not evidence of effectiveness or a mandate to reproduce the artwork.

## Motion Pattern Inventory

Chrome DevTools `document.getAnimations()` sampled active browser animations on the home page: several 480/520ms animations, three 600ms animations with 100/500/900ms delays, infinite 2800ms and 900ms spans, and a 450ms ease-out animation. These are timing samples, not attribution to particular sections, a complete timeline, or proof of the visible easing inside keyframes. A resource named `/decor/hero-pixels.png` was loaded. Scroll linking, parallax, sprites, masks, cursor response and reduced-motion differences were **not measured**. The observed `_next/static/chunks` paths support Next.js asset delivery, not the identity of an animation library. GSAP/Rive/Aseprite use by the reference is **not verified**. GSAP Master generated generic example code and cannot identify the site's implementation.

## Interaction Inventory

| Surface | Evidence | Result / limitation |
|---|---|---|
| Main navigation and CTA | Chrome accessibility tree | Start, Build, Sell, Scale, Resources, Pricing links and app CTA observed; destinations listed, not individually exercised. |
| Launch/Grow/Operate | Accessibility tree | Four buttons per group. Playwright clicked Business positioning; no clear text change was established from the subsequent DOM sample. Do not infer its full behavior. |
| Tools panel | Accessibility tree | Three feature controls, four inner buttons and previous/next campaign controls present; not tested. |
| Copy Setup Prompt | Accessibility tree | Button exists; clipboard result not tested. |
| Guide cards | Accessibility tree | Four chapter links and a PDF link present; not followed. |
| Mobile menu, keyboard/focus, hover, pricing controls and scroll | Not tested | NOT VERIFIED. |

## BRIGHT AI Frontend Baseline

The current `package.json` declares Astro 7.4.13, @astrojs/node 11.1.14, Node 22.23.5, Playwright, and `react-useanimations`; it does not declare GSAP or Rive. Source routes include the home page, products, sectors, knowledge, pricing, demo/governance, auth and app product surfaces; dynamic route files do not by themselves enumerate all generated URLs. CSS is split among `variables.css`, `theme.css`, `site.css`, `pages.css`, `interior-motion.css`, product styles and `design-system.css`. `MotionController.astro`, `InteriorController.astro`, `interior-motion.ts` and `product-showcase.ts` contain IntersectionObserver and/or reduced-motion logic. `public/fonts` contains IBM Plex Arabic font files; public assets include logos and a neural particle binary. This is a targeted source inventory, not a complete audit of every module or trial flow.

The live homepage accessibility snapshot shows Arabic RTL content, a synthetic governance lab CTA, five proposed products, sector links and knowledge links; it explicitly distinguishes synthetic demos and unverified product availability. Captures: [desktop](screenshots/brightai-desktop.png), [tablet](screenshots/brightai-tablet.png), [mobile](screenshots/brightai-mobile.png). No conclusion about release readiness follows from these captures.

## Protected Components Register

The README explicitly identifies `Audit/**` as dated evidence and `/app/secure-chat/` as a confidential surface with no GA4/MonitoringGate and restrictive `script-src`/`connect-src`; it also prohibits duplicate GA4 and CSP relaxation for measurement. The following SHA-256 hashes are research baselines, not a claim that all protected components have been identified:

| File | SHA-256 |
|---|---|
| `src/components/SecureChatDemo.astro` | `725f4e1e10ca3de9d947fa0e9ef335552e55903a65a0651bd711514b54d28395` |
| `src/components/HumanGateDemo.astro` | `0969df349dd8c105c206bfc330475d81655fea06d4547aa7eaff162f0fab7843` |
| `src/pages/app/secure-chat/index.astro` | `ff7a97685d1ad2d24c5f67e6cf39cef8675caf6955723d42726bf0e80559f900` |
| `src/pages/demo/governance.astro` | `683548bdf99b644b60320db1690069feff6c569f17714c90af7fb9b082cdd98b` |
| `src/components/GoogleAnalytics.astro` | `9a9b2eef92e4a38eb1cfa6744f685dec75188a9b8a6172e2bb06a079c1c1fb9d` |
| `src/styles/secure-chat.css` | `476d7b4bd4c03307adf62413a250d3794ca79cdf7d94a814522459f12752fdae` |

## Route Coverage Matrix

| Site / route group | Discovery | Actual inspection |
|---|---|---|
| Cofounder `/` | Firecrawl map and links | Chrome a11y/DOM sample; desktop/tablet/mobile Playwright screenshots; one button click. |
| Cofounder `/pricing`, `/privacy-policy`, `/terms`, `/research`, `/research/sandbox-providers`, `/students`, `/incorporation`, `/resources`, `/support`, `/how-to` and four chapters | Firecrawl map | NOT VISITED. |
| Cofounder `/alternatives/cofounder-vs-{polsia,lovable,replit,flutterflow,bolt,v0,claude-code,cursor,codex,ai-sdr,ai-cmo,base44,locus,naive}` | Firecrawl map | NOT VISITED. |
| Cofounder seven resource articles | Firecrawl map | NOT VISITED. |
| `docs.cofounder.co/pricing` | Firecrawl map | NOT VISITED. |
| BRIGHT AI `/` | Live browser | Playwright snapshot and three viewport captures. |
| Other BRIGHT AI public routes | Local file inventory only | NOT VISITED. |

Map results are indexed candidates, not proof of public accessibility or a complete site inventory. No authentication restrictions were bypassed.

## Creative Opportunity / Transformation Matrix

| Reference and evidence | Observation → proposed adaptation | Assets / motion candidates | Constraints |
|---|---|---|---|
| Home hero; desktop screenshot | Pixel landscape and laptop → original illustration explaining a governed request journey | Aseprite scene layers are optional; possible Rive idle state; possible GSAP entrance, all proposals only | Maintain Arabic readability, responsive crops, reduced-motion fallback, original artwork and truthful claims. |
| Home launch/grow/operate | Alternating text and product panels → show synthetic input, policy decision, human review and evidence | Optional small scene props; Rive `idle/inspect/review` only if justified; possible scroll reveals | Preserve existing synthetic/real distinction and product access logic. |
| Home blue tools panel | High-contrast feature story with product preview → clearly labeled governance demo | No Aseprite/Rive required; optional lightweight entrance | Preserve existing trial flows, accessibility and security controls. |
| Home guide chapters | Repeated chapter cards → Arabic learning journey linking existing knowledge pages | No new animation dependency required | Preserve routes, SEO and readable RTL focus states. |

None of these asset, Rive or GSAP choices has been established as required. Any introduction requires a separate design and engineering decision.

## MCP Usage Evidence

| Capability | Result |
|---|---|
| Chrome DevTools MCP | Opened Cofounder, read accessibility tree and DOM/timing samples. Screenshot path rejected due to configured workspace roots; browser reconnected when sessions overlapped. |
| Playwright MCP | Opened both homepages, captured six full-page viewport screenshots and clicked one button. |
| Firecrawl MCP | Map returned candidate routes for Cofounder; no full crawl performed. |
| GSAP Master MCP | Responded with generic generated GSAP advice; not technical evidence about the reference. |
| Lazyweb MCP | Health returned healthy, dependency status not checked; no research dataset queried. |
| GitHub MCP | Authenticated identity check succeeded; local Git used for exact source baseline. |
| Browser Use / Computer Use | Tools advertised; NOT RUN. |
| Graphify MCP | No Graphify tool found in advertised tool inventory; `graphify-out/graph.json` absent. |

## Phase 02 Handoff and remaining work

Do not begin an implementation from this partial atlas as if research were complete. Visit every candidate route, discover further links and sitemaps, capture section-level beginning/middle/end at three viewports, and record all controls with before/after states. Measure scroll progress, time-based loops, computed keyframes and reduced-motion/mobile behavior in isolated browser sessions. Inspect the actual trial and protected flows without bypassing access controls; compare source against deployed build before asserting parity. Verify missing tools or document concrete failures, complete the protected register and add evidence-linked matrices for every relevant pattern. Review permissions, accessibility, CSP, motion budgets and asset ownership before any Phase 02 change.
