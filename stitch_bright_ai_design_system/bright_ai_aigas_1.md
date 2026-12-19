---
name: "BRIGHT AI AIGAS — نظام التصميم المؤسسي"
description: "Foundational visual identity and enterprise design system for BRIGHT AI AIGAS, a Saudi Arabic-first AI governance and security platform."
---

## Overview

BRIGHT AI AIGAS is a Saudi Arabic-first enterprise AI governance, compliance, and security platform. Its visual identity pairs **understated luxury** with **enterprise engineering**: warm ivory paper surfaces, deep charcoal typography, restrained teal accents, crisp 1px borders, and high information density without visual clutter.

Every layout is composed natively for **Arabic RTL (`dir="rtl"`, `lang="ar"`)** using **IBM Plex Sans Arabic** as the primary typeface and **IBM Plex Mono** for technical identifiers, policy codes, cryptographic hashes, and design token names.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Modal** → `@components/modal.html` — `modal-standard`, `modal-alert`, `modal-drawer`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`

## Do's and Don'ts

- **Do** use native Arabic RTL (`dir="rtl"`) across all layouts, navigation, tables, forms, charts, and drawers.
- **Do** use warm ivory and neutral tonal surfaces (`#FAF8F4`, `#F5F2EB`, `#FFFFFF`) paired with crisp `1px` `outline-variant` borders.
- **Do** keep corners sharp and disciplined (`2px` to `6px` max; `4px` default for controls and cards).
- **Do** reserve semantic colors (`success`, `warning`, `danger`, `info`, `restricted`) strictly for risk, compliance, and system states, always paired with an Arabic label or icon.
- **Do** use `tabular-nums` for all metrics, risk scores, timestamps, and table columns.
- **Don't** use purple AI gradients, neon glows, glassmorphism (`backdrop-blur`), heavy drop shadows, or excessive rounded corners (`> 8px` on cards/panels).
- **Don't** use decorative AI illustrations, generic icon-card grids, or repetitive admin templates.
- **Don't** mix English UI labels into Arabic controls except necessary technical identifiers (`AIGAS-POL-014`, `PDPL`, `SDAIA`, `ISO-42001`, `SHA-256`).

## Colors

The palette is anchored in warm ivory surfaces (`surface: #FAF8F4`, `surface-container-low: #F5F2EB`, `surface-container-lowest: #FFFFFF`), deep charcoal ink (`on-surface: #1A1B1D`), and a restrained deep teal primary (`#0E5A54`) for primary actions, active states, and governance focus. A muted warm bronze (`#7A5C38`) serves as a secondary editorial/audit accent.

```yaml
colors:
  success: "#166534"
  on-success: "#FFFFFF"
  success-container: "#DCFCE7"
  on-success-container: "#14532D"
  warning: "#9A3412"
  on-warning: "#FFFFFF"
  warning-container: "#FEF3C7"
  on-warning-container: "#78350F"
  danger: "#991B1B"
  on-danger: "#FFFFFF"
  danger-container: "#FEE2E2"
  on-danger-container: "#7F1D1D"
  info: "#0E5A54"
  on-info: "#FFFFFF"
  info-container: "#E5F1EF"
  on-info-container: "#0A3F3B"
  restricted: "#4B5563"
  on-restricted: "#FFFFFF"
  restricted-container: "#EFECE4"
  on-restricted-container: "#374151"
  light:
    primary: "#0E5A54"
    on-primary: "#FFFFFF"
    primary-container: "#E5F1EF"
    on-primary-container: "#0A3F3B"
    secondary: "#4A5D5B"
    on-secondary: "#FFFFFF"
    secondary-container: "#E8ECEA"
    on-secondary-container: "#2B3635"
    tertiary: "#7A5C38"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#F5EFE6"
    on-tertiary-container: "#4A361E"
    error: "#991B1B"
    on-error: "#FFFFFF"
    error-container: "#FEE2E2"
    on-error-container: "#7F1D1D"
    background: "#FAF8F4"
    on-background: "#1A1B1D"
    surface: "#FAF8F4"
    surface-dim: "#EAE6DD"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F5F2EB"
    surface-container: "#EFECE4"
    surface-container-high: "#E7E3D9"
    surface-container-highest: "#DFDBD0"
    on-surface: "#1A1B1D"
    surface-variant: "#EAE6DD"
    on-surface-variant: "#4C4E52"
    outline: "#6E7075"
    outline-variant: "#D8D3C8"
    inverse-surface: "#1A1B1D"
    inverse-on-surface: "#FAF8F4"
    inverse-primary: "#7AC4BC"
  dark:
    primary: "#7AC4BC"
    on-primary: "#003734"
    primary-container: "#135D58"
    on-primary-container: "#E5F1EF"
    secondary: "#B2CCC8"
    on-secondary: "#1D3432"
    secondary-container: "#364D4B"
    on-secondary-container: "#E8ECEA"
    tertiary: "#D6B892"
    on-tertiary: "#3D2B16"
    tertiary-container: "#594125"
    on-tertiary-container: "#F5EFE6"
    error: "#FCA5A5"
    on-error: "#7F1D1D"
    error-container: "#991B1B"
    on-error-container: "#FEE2E2"
    background: "#141615"
    on-background: "#F2EFE9"
    surface: "#141615"
    surface-dim: "#0E100F"
    surface-bright: "#2A2D2B"
    surface-container-lowest: "#0E100F"
    surface-container-low: "#1A1C1B"
    surface-container: "#212423"
    surface-container-high: "#2B2E2D"
    surface-container-highest: "#353937"
    on-surface: "#F2EFE9"
    surface-variant: "#2B2E2D"
    on-surface-variant: "#C4C1B8"
    outline: "#8E9190"
    outline-variant: "#3A3D3B"
    inverse-surface: "#F2EFE9"
    inverse-on-surface: "#1A1B1D"
    inverse-primary: "#0E5A54"
```

## Typography

**IBM Plex Sans Arabic** handles all Arabic display, headline, title, body, and label roles with crisp geometric clarity and balanced diacritic/baseline proportions. **IBM Plex Mono** is reserved for technical identifiers, policy codes, timestamps, and design token references.

```yaml
typography:
  display-lg:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 36px
    fontWeight: 600
    lineHeight: 46px
    letterSpacing: 0px
  display-lg-mobile:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 36px
    letterSpacing: 0px
  headline-lg:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: 0px
  headline-md:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: 0px
  title-lg:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 17px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-sm:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  label-md:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
  label-sm:
    fontFamily: "IBM Plex Sans Arabic"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0px
  mono-md:
    fontFamily: "IBM Plex Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "IBM Plex Mono"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop-first enterprise architecture built on a 12-column fluid grid inside a `1440px` max container with a sticky right-hand RTL index rail (`260px`) and a `1px` hairline-ruled top bar. A strict `4px` / `8px` spacing scale maintains visual discipline across high-density governance tables, evidence panels, and form matrices.

```yaml
spacing:
  gutter-2xs: 2px
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  gutter-2xl: 32px
  section: 40px
  page-margin: 32px
```

## Elevation & Depth

Hierarchy is expressed through **tonal surface steps** and **1px hairline borders** (`outline-variant`), never heavy shadows or blur. Base canvas sits on warm ivory (`surface: #FAF8F4`), elevated inspection panels and cards sit on crisp white (`surface-container-lowest: #FFFFFF`), and recessed code/filter wells sit on `surface-container-low: #F5F2EB`. Modals and contextual drawers use a crisp `1px` border with a minimal, barely perceptible hairline separation.

## Shapes

Sharp, architectural enterprise geometry. Controls, inputs, buttons, and evidence chips use `4px` (`sm` / `DEFAULT`), panels and dialogs use `6px` (`md`), and structural dividers or data tables use `0px` (`none`) or `4px`. Pill shapes (`full`) are restricted exclusively to tiny 6px–8px status indicator dots.

```yaml
rounded:
  none: 0px
  xs: 2px
  sm: 4px
  DEFAULT: 4px
  md: 6px
  lg: 8px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp, immediate, and restrained. Interactive state transitions (hover, focus ring, tab switch) complete in `120ms`. Contextual panels and dialogs enter in `180ms` with a clean deceleration curve. Nothing loops or bounces.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 120ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Authoritative, calm, precise Modern Standard Arabic tailored to Saudi regulatory and enterprise AI security contexts (PDPL, SDAIA, NCA ECC).
- **Actions:** Verb-first Arabic labels naming the exact outcome (e.g., `اعتماد السياسة`, `تصدير سجل التدقيق`, `طلب مراجعة أمنية`), never generic placeholders.
- **States:** Every empty, loading, error, and restricted state provides clear factual context and a direct next action or permission reference.
