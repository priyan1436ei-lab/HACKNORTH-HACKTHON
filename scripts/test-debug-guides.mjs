// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = await mkdtemp(join(tmpdir(), 'devmind-debug-'));
try {
  const output = join(dir, 'guides.mjs');
  await build({ entryPoints: ['src/services/runtimeDebugGuides.ts'], outfile: output, bundle: true, platform: 'node', format: 'esm' });
  const { matchDebugGuides, runtimeDebugGuides } = await import(pathToFileURL(output).href);
  const ids = text => matchDebugGuides(text).map(guide => guide.id);
  assert.deepEqual(ids('HTTP 429 insufficient_quota'), ['quota'], 'Billing exhaustion must not suggest repeated rate-limit retries');
  assert.deepEqual(ids('HTTP 429 too many requests'), ['rate']);
  assert.ok(ids('401 authentication_error').includes('auth'));
  assert.ok(ids('stream disconnected before completion').includes('stream'));
  assert.ok(ids('Unexpected token < in JSON at position 0').includes('json'));
  assert.ok(ids('CERT_HAS_EXPIRED').includes('tls'));
  assert.ok(ids('SQLITE_BUSY: database is locked').includes('database'));
  assert.ok(ids('JavaScript heap out of memory').includes('memory'));
  assert.ok(ids('HTTP 400 unsupported parameter temperature').includes('payload'));
  assert.deepEqual(ids('Request completed successfully'), []);
  assert.deepEqual(ids('fetch failed'), ids('fetch failed'), 'Matching must be stable across renders');
  assert.equal(new Set(runtimeDebugGuides.map(guide => guide.id)).size, runtimeDebugGuides.length);
  assert.ok(runtimeDebugGuides.every(guide => guide.action && guide.verify));
  console.log(`Debug guide checks passed (${runtimeDebugGuides.length} actionable guides).`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
