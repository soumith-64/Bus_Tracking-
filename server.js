/**
 * Root Node.js entrypoint for Hostinger Cloud Startup (LiteSpeed / Phusion Passenger).
 * Loads the packaged Next.js standalone server bound to 0.0.0.0:$PORT.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

process.env.HOSTNAME = process.env.HOSTNAME || '0.0.0.0';
process.env.PORT = process.env.PORT || '3000';
process.env.NODE_ENV = process.env.NODE_ENV || 'production';

const candidates = [
  path.join(__dirname, 'dist-hostinger', 'apps', 'web', 'server.js'),
  path.join(__dirname, 'apps', 'web', '.next', 'standalone', 'apps', 'web', 'server.js'),
];

const target = candidates.find((p) => fs.existsSync(p));
if (!target) {
  console.error(
    'Next.js standalone server not found. Run `npm run build` first. Checked:\n' +
      candidates.join('\n')
  );
  process.exit(1);
}

process.chdir(path.dirname(target));
require(target);
