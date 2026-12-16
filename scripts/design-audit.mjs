#!/usr/bin/env node
/**
 * Automated Quality & Content Audit (WOwBus / PSGiTech Figma Design System)
 * Ensures zero placeholder copy, zero AI-slop badges/sparkles, and zero dead CTA text.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SCAN_DIRS = ['apps/web', 'packages/ui', 'packages/shared'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.css', '.scss']);
const IGNORE_DIRS = new Set(['node_modules', '.next', 'dist', 'coverage', 'public']);

const BANNED_PATTERNS = [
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

console.log('✅ DESIGN AUDIT PASSED — WOwBus / PSGiTech Figma design checks clean.');
