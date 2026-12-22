#!/usr/bin/env node
/**
 * Runs `npm run build:hostinger` automatically during `npm install` on Hostinger Linux servers
 * (where Framework preset "Other" sets Build command to "None").
 * Ensures build devDependencies (typescript, tailwindcss, postcss) are installed even when
 * Hostinger sets NODE_ENV=production during npm install.
 * No-op on macOS/Windows local dev and inside GitHub Actions CI.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const isLinux = process.platform === 'linux';
const isGitHubCI = process.env.GITHUB_ACTIONS === 'true';
const skip = process.env.SKIP_HOSTINGER_POSTINSTALL === '1';

if (!isLinux || isGitHubCI || skip) {
  process.exit(0);
}

const root = process.cwd();
const tscBin = path.join(root, 'node_modules', '.bin', 'tsc');

if (!fs.existsSync(tscBin)) {
  console.log('Hostinger NODE_ENV=production omitted devDependencies — installing build toolchain...');
  execSync('npm install --include=dev --ignore-scripts --no-audit --no-fund', {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'development',
      npm_config_omit: '',
      SKIP_HOSTINGER_POSTINSTALL: '1',
    },
  });
}

console.log('Hostinger environment detected — building Smart College Bus Tracking standalone bundle...');
execSync('npm run build:hostinger', {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'production',
    SKIP_HOSTINGER_POSTINSTALL: '1',
  },
});
