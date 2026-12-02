---
name: slides
description: Design and build HTML presentations — strategic pitch/data decks with Chart.js and copywriting structure, and distinctive zero-dependency animation-rich decks, including PPT/PPTX conversion. Absorbs the former frontend-slides skill. Use when the user wants a presentation, slide deck, talk or pitch, a one-pager, a PPT/PPTX converted to web, or an existing HTML deck improved.
argument-hint: "[topic] [slide-count]"
metadata:
  origin: ECC
---

# Slides

Two modes, one deliverable: a presentation that runs in a browser and fits the
viewport.

| Mode | Use for | Load |
| --- | --- | --- |
| **Strategic / data deck** | Pitch, marketing, exec update, Chart.js visuals, copywriting-led narrative | `references/layout-patterns.md`, `references/slide-strategies.md`, `references/copywriting-formulas.md`, `references/chartjs-template.md` |
| **Zero-dependency animated deck** | Conference talk, workshop, portfolio, brand-forward visual exploration | `references/style-presets.md`, `references/zero-dependency-template.md`, `references/animation-patterns.md`, `references/viewport-base.css` |

## When to Use

- Marketing presentations and pitch decks
- Data-driven slides with Chart.js
- Strategic slide design with layout patterns and copywriting formulas
- Conference talks, workshops, and internal presentations
- Converting `.ppt` or `.pptx` into an HTML presentation
- Improving an existing HTML presentation's layout, motion, or typography
- Exploring presentation styles with a user who does not know their design preference yet

## Non-Negotiables

1. **Zero dependencies** by default: one self-contained HTML file with inline CSS and JS.
2. **Viewport fit is mandatory**: every slide fits inside one viewport with no internal scrolling.
3. **Show, don't tell**: use visual previews instead of abstract style questionnaires.
4. **Distinctive design**: no generic purple-gradient, Inter-on-white, template-looking decks.
5. **Production quality**: commented, accessible, responsive, and performant.
6. **One idea per slide**: a slide that argues two things argues neither.

## Workflow

### 1. Detect the mode and the input

- **New presentation**: user has a topic, notes, or full draft
- **PPT conversion**: user has `.ppt` or `.pptx`
- **Enhancement**: user already has HTML slides and wants improvements

### 2. Discover content

Ask only the minimum needed:

- purpose: pitch, teaching, conference talk, internal update
- length: short (5–10), medium (10–20), long (20+), or single-slide / one-pager (1)
- content state: finished copy, rough notes, topic only

> [!IMPORTANT]
> **Make the requested slide count explicit:**
> When the user supplies a count (for example, "one slide" or "one-pager"), honor it and
> state the deliverable size before building. Ask one short clarification only when the
> count is ambiguous; "everything about X" alone does not imply one slide.
> State an explicit count in one short line before building:
> *"Confirming deliverable size: 1-slide architecture overview (one-pager). Proceeding
> with container-scaled density grid."*

If the user has content, ask them to paste it before styling.

### 3. Choose the visual direction

If the user already knows the desired style, use it directly. Otherwise show three
single-slide previews in `.ecc-design/slide-previews/` and ask which to keep or mix.
Each preview must be self-contained, show typography/color/motion clearly, and stay
under roughly 100 lines of slide content. Use `references/style-presets.md` to map mood
to style.

For a strategic deck, pick the narrative shape first from
`references/slide-strategies.md` (problem → proof → ask, before/after, demo-first), then
the layout from `references/layout-patterns.md`. Copy follows
`references/copywriting-formulas.md`.

### 4. Build the presentation

Output `presentation.html` or `[presentation-name].html`. Use an `assets/` folder only
when the deck contains extracted or user-supplied images.

Required structure:

- semantic slide sections
- a viewport-safe CSS base from `references/viewport-base.css`
- CSS custom properties for theme values
- a presentation controller class for keyboard, wheel, and touch navigation
- Intersection Observer for reveal animations
- reduced-motion support

For data slides, load Chart.js and follow `references/chartjs-template.md`. For an
animated deck, follow `references/zero-dependency-template.md` and
`references/animation-patterns.md`.

### 5. Enforce viewport fit

This is a hard gate.

- every `.slide` uses `height: 100vh; height: 100dvh; overflow: hidden;`
- all type and spacing scale with `clamp()`
- when content does not fit, split into multiple slides
- never solve overflow by shrinking text below readable sizes
- never allow scrollbars inside a slide

### 6. Validate

Check the finished deck at 1920×1080, 1280×720, 768×1024, 375×667, and 667×375. If
browser automation is available, verify no slide overflows and keyboard navigation works.

### 7. Deliver

- delete temporary preview files unless the user wants to keep them
- open the deck with the platform-appropriate opener when useful
- summarize file path, style used, slide count, and theme customization points

Openers: macOS `open file.html`; Linux `xdg-open file.html`; Windows `start "" file.html`.

## PPT / PPTX Conversion

1. Prefer `python3` with `python-pptx`; `scripts/extract-pptx.py` wraps extraction of
   text, images, and notes.
2. If `python-pptx` is unavailable, ask whether to install it or fall back to a manual
   export workflow.
3. Preserve slide order, speaker notes, and extracted assets.
4. After extraction, run the same mode and style selection workflow as a new deck.

Keep conversion cross-platform; do not rely on macOS-only tools when Python can do it.

## Implementation Requirements

### HTML / CSS

- Inline CSS and JS unless the user explicitly wants a multi-file project.
- Fonts may come from Google Fonts or Fontshare; avoid system fonts unless the deck is
  intentionally editorial.
- Prefer atmospheric backgrounds, strong type hierarchy, and a clear visual direction.
- Use abstract shapes, gradients, grids, noise, and geometry rather than illustrations.

### JavaScript

Include keyboard navigation, touch/swipe navigation, wheel navigation, a progress
indicator or slide index, and reveal-on-enter animation triggers.

### Accessibility

- semantic structure (`main`, `section`, `nav`)
- readable contrast
- keyboard-only navigation
- `prefers-reduced-motion` respected

## Content Density Limits

Use these maxima unless the user explicitly asks for denser slides and readability
still holds:

| Slide type | Limit |
| --- | --- |
| Title | 1 heading + 1 subtitle + optional tagline |
| Content | 1 heading + 4–6 bullets or 2 short paragraphs |
| Feature grid | 6 cards max |
| Code | 8–10 lines max |
| Quote | 1 quote + attribution |
| Image | 1 image constrained by viewport |

## Anti-Patterns

- generic startup gradients with no visual identity
- long bullet walls and slides that read like documents
- code blocks that need scrolling
- fixed-height content boxes that break on short screens
- invalid negated CSS functions like `-clamp(...)`
- animation that competes with the content
- deck-wide claims with no proof slide

## Subcommands

| Subcommand | Description | Reference |
| --- | --- | --- |
| `create` | Create strategic presentation slides from a brief | `references/create.md` |

Routing: parse the subcommand from `$ARGUMENTS` (first word), load the matching
reference when one exists, then run the workflow above with the remaining arguments.

## References

| Topic | File |
| --- | --- |
| Layout patterns | `references/layout-patterns.md` |
| Strategic deck structure | `references/slide-strategies.md` |
| Copywriting formulas | `references/copywriting-formulas.md` |
| Chart.js HTML template | `references/chartjs-template.md` |
| Zero-dependency HTML template | `references/zero-dependency-template.md` |
| Visual style presets and viewport-safe CSS base | `references/style-presets.md` |
| Animation patterns | `references/animation-patterns.md` |
| Viewport base CSS | `references/viewport-base.css` |
| PPTX extraction | `scripts/extract-pptx.py` |
| PDF export | `scripts/export-pdf.sh` |

## Related Skills

- `frontend-patterns` for component and interaction patterns around the deck
- `liquid-glass-design` when a presentation intentionally borrows Apple glass aesthetics
- `e2e-testing` for automated browser verification of the final deck
- `investor-materials` when the deck is part of a fundraising package

## Deliverable Checklist

- presentation runs from a local file in a browser
- every slide fits the viewport without scrolling
- style is distinctive and intentional
- animation is meaningful, not noisy
- reduced motion is respected
- file paths and customization points are explained at handoff
