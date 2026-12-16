---
trigger: always_on
description: Accessibility, security, privacy, ethics, and content standards for Smart College Bus Tracking.
---

# Standards, Privacy & Ethics Rules

- **Accessibility**: WCAG AA contrast, semantic HTML, ARIA labels, full keyboard navigation. English UI structured via typed i18n keys (`packages/shared/i18n/en.ts`) ready for Tamil (`ta.ts`).
- **Security**: Role-based Firestore security rules (`student`, `parent`, `driver`, `admin`). Drivers write only to their own active trip; parents read only their linked route. Never expose secrets in client bundles; document all environment variables in `.env.example`.
- **Privacy**: Store bus GPS locations ONLY during active trips and automatically delete records older than 7 days. Display a plain-language privacy note explaining what is tracked, when, and for how long.
- **Ethics**: No dark patterns, no fake numbers/testimonials/reviews, no tracking outside active trips, no ads, no data resale. Driver location sharing is visibly indicated at all times and halts the moment the trip ends.
- **Battery & Data Friendly**: Throttle driver GPS (5–10 s), auto-pause when bus is stationary, and queue updates offline with retry.
- **Real Content Only**: App name is "Smart College Bus Tracking" by Team Winter Warriors. No placeholder text, lorem ipsum, or "coming soon" buttons. Clearly label seeded demo data (3 routes, 15 stops, 3 buses) inside the Admin panel.
- **Footer**: Team name, college name, privacy note link, and transport office contact — nothing else.
