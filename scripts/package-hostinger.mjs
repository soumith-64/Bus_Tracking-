#!/usr/bin/env node
/**
 * Packages the Next.js standalone build into dist-hostinger/ for Hostinger Cloud Startup deployment.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const webDir = path.join(root, 'apps/web');
const standaloneDir = path.join(webDir, '.next/standalone');
const outDir = path.join(root, 'dist-hostinger');

if (!fs.existsSync(standaloneDir)) {
  console.error('Standalone build not found. Run npm run build --workspace=apps/web first.');
  process.exit(1);
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.cpSync(standaloneDir, outDir, { recursive: true });

const staticSrc = path.join(webDir, '.next/static');
const staticDst = path.join(outDir, 'apps/web/.next/static');
if (fs.existsSync(staticSrc)) {
  fs.mkdirSync(path.dirname(staticDst), { recursive: true });
  fs.cpSync(staticSrc, staticDst, { recursive: true });
}

const publicSrc = path.join(webDir, 'public');
const publicDst = path.join(outDir, 'apps/web/public');
if (fs.existsSync(publicSrc)) {
  fs.cpSync(publicSrc, publicDst, { recursive: true });
}

fs.writeFileSync(
  path.join(outDir, 'start-hostinger.sh'),
  '#!/usr/bin/env bash\nset -euo pipefail\nexport PORT=${PORT:-3000}\nexport HOSTNAME=0.0.0.0\nnode apps/web/server.js\n',
  { mode: 0o755 }
);

console.log('✅ Hostinger standalone bundle packaged at dist-hostinger/');
