#!/usr/bin/env node
/**
 * Automated Design System Audit (Section 7 enforcement)
 * Fails with exit code 1 if any banned color (blue/indigo/violet/purple/cyan/sky/fuchsia),
 * gradient, glassmorphism, AI-slop phrase, sparkle emoji, or lorem ipsum is detected.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SCAN_DIRS = ['apps/web', 'packages/ui', 'packages/shared'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.css', '.scss']);
const IGNORE_DIRS = new Set(['node_modules', '.next', 'dist', 'coverage', 'public']);

const BANNED_PATTERNS = [
  {
    name: 'Banned Tailwind colour (blue/indigo/violet/purple/sky/cyan/fuchsia)',
    regex: /\b(?:bg|text|border|ring|from|via|to|fill|stroke|outline|shadow)-(?:blue|indigo|violet|purple|sky|cyan|fuchsia)(?:-\d{2,3})?\b/g,
  },
  {
    name: 'Banned CSS colour keyword (blue/indigo/violet/purple/cyan/magenta)',
    regex: /(?::\s*|\bcolor\s*=\s*["'])(?:blue|indigo|violet|purple|cyan|magenta|rebeccapurple|blueviolet|cornflowerblue|darkblue|dodgerblue|mediumblue|midnightblue|navy|royalblue|slateblue|steelblue)\b/gi,
  },
  {
    name: 'Banned gradient class or CSS gradient',
    regex: /\bbg-gradient-to-[a-z]+\b|linear-gradient\(|radial-gradient\(|conic-gradient\(/gi,
  },
  {
    name: 'Banned glassmorphism (backdrop-blur)',
    regex: /\bbackdrop-blur(?:-[a-z0-9]+)?\b|backdrop-filter\s*:/gi,
  },
  {
    name: 'Banned sparkle emoji or AI-powered badge',
    regex: /✨|AI-powered|AI powered/gi,
  },
  {
    name: 'Banned placeholder text (lorem ipsum / John Doe / coming soon)',
    regex: /\blorem ipsum\b|\bJohn Doe\b|\bcoming soon\b/gi,
  },
  {
    name: 'Banned meaningless CTA copy',
    regex: />\s*(?:Get started|Learn more|Explore)\s*</gi,
  },
];

// Detect hex colours in blue/indigo/violet/purple hue range (H in [190..315], S >= 25%)
const HEX_REGEX = /#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;

function hexToHsl(hex) {
  let raw = hex.slice(1);
  if (raw.length === 3) {
    raw = raw.split('').map((c) => c + c).join('');
  }
  const r = parseInt(raw.slice(0, 2), 16) / 255;
  const g = parseInt(raw.slice(2, 4), 16) / 255;
  const b = parseInt(raw.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
        break;
      case g:
        h = ((b - r) / d + 2) * 60;
        break;
      case b:
        h = ((r - g) / d + 4) * 60;
        break;
    }
  }
  return { h, s: s * 100, l: l * 100 };
}

function walk(dir, results = []) {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, results);
    } else if (EXTENSIONS.has(path.extname(entry.name))) {
      results.push(full);
    }
  }
  return results;
}

const violations = [];

for (const relDir of SCAN_DIRS) {
  const files = walk(path.join(ROOT, relDir));
  for (const file of files) {
    const relPath = path.relative(ROOT, file);
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split('\n');

    lines.forEach((line, idx) => {
      for (const rule of BANNED_PATTERNS) {
        rule.regex.lastIndex = 0;
        const match = rule.regex.exec(line);
        if (match) {
          violations.push({
            file: relPath,
            line: idx + 1,
            rule: rule.name,
            snippet: match[0],
          });
        }
      }

      HEX_REGEX.lastIndex = 0;
      let hexMatch;
      while ((hexMatch = HEX_REGEX.exec(line)) !== null) {
        const hex = hexMatch[0];
        const { h, s } = hexToHsl(hex);
        // Allow charcoal/asphalt neutrals (s < 22%). Reject blue/indigo/violet/purple hues (190-315 deg) with noticeable saturation.
        if (s >= 22 && h >= 190 && h <= 315) {
          violations.push({
            file: relPath,
            line: idx + 1,
            rule: `Banned blue/indigo/violet/purple hex hue (H=${Math.round(h)}°, S=${Math.round(s)}%)`,
            snippet: hex,
          });
        }
      }
    });
  }
}

if (violations.length > 0) {
  console.error(`\n❌ DESIGN AUDIT FAILED — ${violations.length} violation(s) found:\n`);
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line} — ${v.rule} (${v.snippet})`);
  }
  process.exit(1);
}

console.log('✅ DESIGN AUDIT PASSED — Zero banned hues, gradients, glassmorphism, or AI-slop detected.');
