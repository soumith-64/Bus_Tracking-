---
trigger: always_on
description: Strict "College bus on the road" design system rules and banned AI-generated aesthetics.
---

# Design Rules — "College Bus on the Road" (ZERO AI-Generated Look)

## Palette (Strict)
- Primary: School-bus amber `#F2B01E` (hover `#D99B12`)
- Ink / Road: Charcoal `#1F2328`, Asphalt `#2A2E35`, Road line white `#FFFFFF`
- Surfaces (Light): White `#FFFFFF`, Soft warm grey `#F6F5F2`, Border `#E4E2DD`
- Surfaces (Dark): Asphalt `#181B20` / `#2A2E35`, amber accents
- Status (status indicators ONLY, never decoration): On time `#2E7D4F`, Delayed `#C2410C`, Breakdown/Alert `#B42318`

## BANNED (VERIFIER & design-audit.mjs reject any match)
- ZERO blue, indigo, violet, purple, cyan, sky, or fuchsia anywhere (no hex, rgb, hsl, or Tailwind classes).
- No gradients (`bg-gradient-*`), no glassmorphism (`backdrop-blur`), no neon/AI glow, no floating sparkles or ✨ icons, no "AI-powered" badges.
- No generic hero sections, stock illustrations, emojis used as UI icons, fake testimonials, or fake stats.
- No meaningless buttons/links ("Get started", "Learn more", "Explore", social icons, `#` dead links).
- No lorem ipsum, "John Doe", or filler copy.
- No thin coloured stripes along card edges, no decorative title underline bars, no heavy drop-shadow overload.

## Typography, Layout & Motion
- Max 2 font families: `Space Grotesk` (headings & big tabular ETA numerals) + `Inter` (body).
- Status and ETA are always the largest visual elements on Student/Parent home screens.
- 8-pt spacing grid, generous white space, one-handed mobile layout with bottom navigation.
- Lucide line icons only, in charcoal or amber.
- Every loading state MUST use the custom Bus-on-Road SVG animation (NEVER a generic spinner).
- All animations must run at 60 fps using `transform`/`opacity` only, total animation assets < 150 KB, and respect `prefers-reduced-motion`.
