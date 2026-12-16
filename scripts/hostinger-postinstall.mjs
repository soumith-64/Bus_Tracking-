#!/usr/bin/env node
/**
 * Runs `npm run build:hostinger` automatically during `npm install` on Hostinger Linux servers
 * (where Framework preset "Other" sets Build command to "None").
 * No-op on macOS/Windows local dev and inside GitHub Actions CI.
 */
import { execSync } from 'node:child_process';

const isLinux = process.platform === 'linux';
const isGitHubCI = process.env.GITHUB_ACTIONS === 'true';
const skip = process.env.SKIP_HOSTINGER_POSTINSTALL === '1';

if (!isLinux || isGitHubCI || skip) {
  process.exit(0);
}

console.log('Hostinger environment detected — building Smart College Bus Tracking standalone bundle...');
execSync('npm run build:hostinger', {
  stdio: 'inherit',
  env: { ...process.env, SKIP_HOSTINGER_POSTINSTALL: '1' },
});
