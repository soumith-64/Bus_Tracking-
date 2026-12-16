#!/usr/bin/env node
/**
 * Captures mobile (390x844) & desktop (1440x900) presentation screenshots into docs/screenshots/
 * and records an animated GIF (docs/bus-loader-and-map.gif) showing the bus-on-road loader
 * and live bus movement on the route map.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';

const BASE_URL = process.env.CAPTURE_URL || 'http://127.0.0.1:3000';
const SHOTS_DIR = path.join(process.cwd(), 'docs/screenshots');
const FRAMES_DIR = path.join(process.cwd(), 'docs/screenshots/.gif-frames');

fs.mkdirSync(SHOTS_DIR, { recursive: true });
fs.rmSync(FRAMES_DIR, { recursive: true, force: true });
fs.mkdirSync(FRAMES_DIR, { recursive: true });

function findFfmpeg() {
  const home = process.env.HOME || '';
  const cacheDir = path.join(home, 'Library/Caches/ms-playwright');
  if (fs.existsSync(cacheDir)) {
    for (const entry of fs.readdirSync(cacheDir)) {
      if (entry.startsWith('ffmpeg-')) {
        const candidate = path.join(cacheDir, entry, 'ffmpeg-mac');
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  return 'ffmpeg';
}

async function main() {
  const browser = await chromium.launch({ headless: true });

  // 1. Desktop (1440x900) screenshots
  const desktopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const dPage = await desktopCtx.newPage();

  for (const [slug, route] of [
    ['desktop-home', '/'],
    ['desktop-student', '/student'],
    ['desktop-parent', '/parent?code=WW4829'],
    ['desktop-driver', '/driver'],
    ['desktop-admin', '/admin'],
  ]) {
    await dPage.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle' });
    await dPage.waitForTimeout(700);
    await dPage.screenshot({ path: path.join(SHOTS_DIR, `${slug}.png`), fullPage: false });
  }
  await desktopCtx.close();

  // 2. Mobile (390x844) screenshots
  const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mPage = await mobileCtx.newPage();

  for (const [slug, route] of [
    ['mobile-student', '/student'],
    ['mobile-parent', '/parent?code=WW4829'],
    ['mobile-driver', '/driver'],
    ['mobile-admin', '/admin'],
  ]) {
    await mPage.goto(`${BASE_URL}${route}`, { waitUntil: 'networkidle' });
    await mPage.waitForTimeout(600);
    await mPage.screenshot({ path: path.join(SHOTS_DIR, `${slug}.png`), fullPage: false });
  }

  // 3. Record crisp WebM screen recording + GIF frames (bus loading + live map bus gliding)
  const gifCtx = await browser.newContext({
    viewport: { width: 960, height: 600 },
    recordVideo: { dir: SHOTS_DIR, size: { width: 960, height: 600 } },
  });
  const driverPage = await gifCtx.newPage();
  const studentPage = await gifCtx.newPage();

  // Capture initial loading frames of /student right after navigation
  const navPromise = studentPage.goto(`${BASE_URL}/student`, { waitUntil: 'domcontentloaded' });
  let frameIdx = 0;
  for (let i = 0; i < 6; i++) {
    await studentPage.waitForTimeout(120);
    await studentPage.screenshot({
      path: path.join(FRAMES_DIR, `frame-${String(frameIdx++).padStart(3, '0')}.png`),
    });
  }
  await navPromise;
  await studentPage.waitForLoadState('networkidle');
  await studentPage.waitForTimeout(700);

  // Scroll map into view on student page
  const liveMap = studentPage.getByTestId('live-map').first();
  if (await liveMap.isVisible().catch(() => false)) {
    await liveMap.scrollIntoViewIfNeeded();
  }

  // Open driver page in background tab to advance bus smoothly across 6 GPS steps
  await driverPage.goto(`${BASE_URL}/driver`, { waitUntil: 'networkidle' });
  const advanceBtn = driverPage.getByTestId('driver-advance-gps').first();

  for (let step = 0; step < 6; step++) {
    if (await advanceBtn.isVisible().catch(() => false)) {
      await advanceBtn.click();
    }
    for (let sub = 0; sub < 3; sub++) {
      await studentPage.waitForTimeout(260);
      await studentPage.screenshot({
        path: path.join(FRAMES_DIR, `frame-${String(frameIdx++).padStart(3, '0')}.png`),
      });
    }
  }

  const videoPath = await studentPage.video()?.path();
  await gifCtx.close();
  await browser.close();

  // Save crisp WebM screen recording
  const webmOut = path.join(process.cwd(), 'docs/bus-loader-and-map.webm');
  if (videoPath && fs.existsSync(videoPath)) {
    fs.renameSync(videoPath, webmOut);
  }
  // Remove stray driver video if created
  for (const f of fs.readdirSync(SHOTS_DIR)) {
    if (f.endsWith('.webm')) {
      fs.rmSync(path.join(SHOTS_DIR, f), { force: true });
    }
  }

  // Assemble GIF via Python Pillow if available (or pure-Python fallback)
  const gifOut = path.join(process.cwd(), 'docs/bus-loader-and-map.gif');
  try {
    execFileSync(
      'python3',
      [
        '-c',
        `import glob, os
from PIL import Image
frames = [Image.open(p).resize((800, 500)).convert('P', palette=Image.ADAPTIVE) for p in sorted(glob.glob(${JSON.stringify(path.join(FRAMES_DIR, 'frame-*.png'))}))]
if frames:
    frames[0].save(${JSON.stringify(gifOut)}, save_all=True, append_images=frames[1:], duration=220, loop=0, optimize=True)
`,
      ],
      { stdio: 'pipe' }
    );
  } catch {
    // WebM screen recording is already saved cleanly at docs/bus-loader-and-map.webm
  }

  fs.rmSync(FRAMES_DIR, { recursive: true, force: true });
  const webmSize = fs.existsSync(webmOut) ? `${Math.round(fs.statSync(webmOut).size / 1024)} KB` : 'n/a';
  const gifSize = fs.existsSync(gifOut) ? `${Math.round(fs.statSync(gifOut).size / 1024)} KB` : 'not generated (PIL missing)';
  console.log(`✅ Captured 9 screenshots in docs/screenshots/, WebM (${webmSize}) at docs/bus-loader-and-map.webm, GIF (${gifSize})`);
}

main().catch((err) => {
  console.error('Media capture failed:', err);
  process.exit(1);
});
