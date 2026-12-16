# Presentation Demo Script — Smart College Bus Tracking
**Team Winter Warriors** · Design Thinking Prototype & Test Phase (5-Minute Live Demo)

---

## Pre-Demo Checklist (30 seconds before presenting)
1. Start the app locally (`npm run dev:local`) or open the deployed Hostinger URL.
2. Open **two browser windows side-by-side** (or a mobile viewport `390×844` on the left and desktop on the right):
   - **Window A**: `/driver` (Driver Console)
   - **Window B**: `/student` (Student View)
3. Keep `/parent` and `/admin` ready in two additional tabs.

---

## Minute 0:00 – 0:45 — The Problem (Survey Evidence)
- Show the landing page (`/`) and briefly highlight the 54-student survey:
  - **53.7%** don't know where the bus is right now.
  - **40.7%** don't know whether the bus has already left.
  - **56%** commute 1+ hour each way, and **41.2%** face major delays multiple times a week.
  - Parents repeatedly call students and drivers; drivers receive ETA calls while driving.
- Point out the **plain-language privacy note** right on the entry screen: bus GPS is tracked *only* during active trips and automatically deleted after 7 days.

---

## Minute 0:45 – 2:00 — Student Experience (`/student`)
- Open **Student View** (already loaded with Demo Student on **Route 1: OMR Express**).
- Point out the design hierarchy:
  - **One status, one ETA** are the largest elements on screen (`tabular-nums` live countdown + amber road progress bar).
  - Scroll to the **Live Map**: custom muted warm-grey map with the rotating yellow bus gliding smoothly along the corridor.
  - Show the **Stop Timeline**: passed stops light up; *"Your stop"* has a bouncing amber pin and exact ETA.
  - Open **Parent Share** and click **"Generate Parent Invite Code"** — show the 6-character code (`WW4829`).

---

## Minute 2:00 – 3:15 — Live Driver-to-Student Realtime Sync (`/driver` → `/student`)
- Switch to **Window A (`/driver`)**:
  - Highlight the **oversized stationary controls** (designed to be used only when stopped — never while driving) and the always-visible **Live GPS Sharing** banner.
  - Click **Start Trip** (watch the engine-start shake and moving road animation) or **Advance Bus 1 Step** — show the bus gliding forward in Window B (`/student`) within seconds!
  - Click **Report Delay → Traffic (15 min) → Confirm**:
    - Immediately point to Window B (`/student`): the amber/orange **Delay Banner** slides down with hazard-light blink and the ETA updates automatically — **zero phone calls to the driver**.
  - Click **End Trip**: show the GPS sharing indicator turn **OFF immediately** (zero background tracking).

---

## Minute 3:15 – 4:00 — Parent Experience (`/parent`)
- Open the `/parent` tab and enter **`WW4829`** (emphasize: **no college email required**).
- Show that the parent sees *only* their child's linked route status, live map, and the dedicated **"Reached college"** alert toggle.

---

## Minute 4:00 – 5:00 — Transport Office Admin (`/admin`) & Ethics
- Open `/admin` and highlight the visible **"Demo Data Active"** badge (transparency — no fabricated numbers).
- Show the **3-bus Live Fleet Dashboard**, **Routes & Stops interactive map editor** (click the map to place a new stop), **Broadcast Notice** to a route, and **On-Time % / Average Delay** reports.
- Close on the **PWA installability** (works offline with our custom bus-on-road loading animation and queued driver GPS updates).
