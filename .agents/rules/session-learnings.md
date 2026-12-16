---
trigger: always_on
description: Persistent engineering learnings and bug-prevention rules captured during the Smart College Bus Tracking build (/learn).
---

# Session Learnings & Guardrails

1. **Map Tiles (No CARTO Watermarks & Zero Blue Hues)**:
   - Never use `basemaps.cartocdn.com` without an API key — it serves `"API KEY REQUIRED"` watermark tiles.
   - Use standard OpenStreetMap tiles (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`) paired with CSS `grayscale(100%) sepia(10%) contrast(96%)` (light) / `grayscale(100%) invert(90%) contrast(92%)` (dark) so the map stays crisp and strictly zero-blue.
2. **Leaflet Accessibility & Zero Dead `href="#"` Anchors**:
   - Disable Leaflet's built-in `zoomControl: false` (which injects `<a href="#">` zoom links) and render semantic `<button>` controls for Zoom In, Zoom Out, and Recenter.
3. **60 fps Motion & Leaflet Performance**:
   - Never increment a React `key` on interactive buttons to replay an animation (causes full DOM remount and drops keyboard focus). Use `useAnimate()` from `motion/react` instead.
   - Keep live GPS covered-route polylines in a dedicated `L.polyline` ref updated via `setLatLngs(...)` so GPS pings never tear down and recreate route/stop markers.
   - Cache the marker's `[data-bus-rotator]` DOM element outside `requestAnimationFrame`, mutate position refs in place, apply `willChange = 'transform'` only during active interpolation, and pass `animate: !reducedMotion` to all Leaflet camera calls.
4. **Accessible Button Naming**:
   - Never put another action's label (e.g., `"End Trip"`) inside the subtitle of a `"Start Trip"` button — screen readers and E2E locators (`getByRole('button', { name: /end trip/i })`) match the concatenated accessible name.
5. **Next.js Transpiled ESM Monorepo Packages**:
   - Configure `webpack.resolve.extensionAlias = { '.js': ['.ts', '.tsx', '.js'] }` in `apps/web/next.config.ts` so Next.js resolves NodeNext `.js` imports inside transpiled workspace TypeScript packages (`@bus-track/shared`).
6. **Firestore Parent Route Isolation**:
   - Lock `routeId` immutable for `role == 'parent'` in `users/{uid}` update rules to prevent route-hopping privilege escalation on the `/users/{uid}.routeId` fallback.
