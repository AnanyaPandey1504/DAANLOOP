import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
const require = createRequire(import.meta.url);
const manifest = JSON.parse(await readFile(new URL('../../infrastructure/api-routes.json', import.meta.url), 'utf8'));
assert.equal(new Set(manifest.routes.map((row) => row.method + ' ' + row.path)).size, manifest.routes.length);
for (const route of [...manifest.routes, ...manifest.eventConsumers]) {
  const split = route.handler.lastIndexOf('.');
  const module = require('../dist/' + route.handler.slice(0, split));
  assert.equal(typeof module[route.handler.slice(split + 1)], 'function', route.handler);
}
console.log('Verified ' + manifest.routes.length + ' compiled API routes and ' + manifest.eventConsumers.length + ' event consumers.');
