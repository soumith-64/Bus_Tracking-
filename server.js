/**
 * Root Node.js entrypoint for Hostinger Cloud Startup (LiteSpeed / Phusion Passenger).
 * Loads the packaged Next.js standalone server bound to 0.0.0.0:$PORT.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');

process.env.HOSTNAME = process.env.HOSTNAME || '0.0.0.0';
process.env.PORT = process.env.PORT || '3000';
process.env.NODE_ENV = process.env.NODE_ENV || 'production';

const candidates = [
  path.join(__dirname, 'dist-hostinger', 'apps', 'web', 'server.js'),
  path.join(__dirname, 'apps', 'web', '.next', 'standalone', 'apps', 'web', 'server.js'),
];

let target = candidates.find((p) => fs.existsSync(p));
if (!target) {
  console.log('Standalone build not found on boot — running build:hostinger...');
  execSync('npm run build:hostinger', { cwd: __dirname, stdio: 'inherit' });
  target = candidates.find((p) => fs.existsSync(p));
}

if (!target) {
  console.error('Next.js standalone server could not be built. Checked:\n' + candidates.join('\n'));
  process.exit(1);
}

process.chdir(path.dirname(target));
require(target);
