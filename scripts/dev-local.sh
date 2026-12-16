#!/usr/bin/env bash
set -euo pipefail

echo "Starting Smart College Bus Tracking local dev environment..."
if [ ! -f .env.local ]; then
  cp .env.example .env.local
  echo "Created .env.local from .env.example (demo mode enabled)."
fi

node infra/seed.mjs --dry-run
npm run dev --workspace=apps/web
