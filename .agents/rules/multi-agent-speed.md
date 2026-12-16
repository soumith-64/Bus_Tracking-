---
trigger: always_on
description: Multi-agent speed rules, folder ownership, parallel execution, and quality gates for Smart College Bus Tracking.
---

# Multi-Agent Speed & Ownership Rules

## Folder Ownership
Each agent edits only the folders it owns:
- `packages/shared/`: CONTRACTS only
- `packages/ui/`: DESIGN SYSTEM only
- `functions/`: BACKEND only
- `apps/web/student/` & `apps/web/parent/`: STUDENT-PARENT UI only
- `apps/web/driver/`: DRIVER UI only
- `apps/web/admin/`: ADMIN UI only
- `e2e/`: QA only
- `.github/`, `infra/`, `scripts/`, root configs: DEVOPS only

Never directly edit another owner's shared folder — coordinate contract changes through LEAD.

## Parallel Execution & Speed
- Default to parallel execution; run sequentially only when Task B depends on Task A's output.
- UI builders work against `packages/shared/mocks` and `packages/ui` without waiting for backend completion.
- Time-box tasks; split or escalate blockers immediately.
- Run targeted package tests during development; run the full pipeline in CI and verification.

## Mandatory Quality Gates
- Every milestone must pass: `lint`, `typecheck`, `design-audit`, `unit tests`, and VERIFIER design check.
- Any change to `infra/firestore.rules` requires passing Firestore rules tests.
- After builders complete: full Playwright E2E suite, mobile (390×844) + desktop (1440×900) browser checks, Lighthouse (PWA installable, Perf ≥ 85, A11y ≥ 90), and zero console errors.
