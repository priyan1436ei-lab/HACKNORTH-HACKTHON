// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
import assert from 'node:assert/strict';
import { isSensitiveFilePath } from '../electron/sensitiveFilePaths.cjs';
import { ModelGateway, resolveProviderConfig } from '../server/modelGateway.ts';
import { readProviderStream } from '../server/providerStream.ts';
import { redactSecrets, wrapUntrustedRepoData } from '../server/securityEngine.ts';

for (const sensitivePath of [
  '.env',
  '.env.production',
  'config/credentials.json',
  'config/credentials-prod.json',
  '.aws/credentials',
  '.config/gcloud/application_default_credentials.json',
  'certs/release-key.p12',
  'keys/id_ed25519',
  'service-account-prod.json',
]) {
  assert.equal(isSensitiveFilePath(sensitivePath), true, `${sensitivePath} should be excluded`);
}
assert.equal(isSensitiveFilePath('src/components/TokenEditor.tsx'), false);

const credentialFixture = [
  'SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.signaturesecret',
  'SUPABASE_SERVICE_ROLE_KEY=fixture-service-role-secret-value',
  'DATABASE_URL=postgres://service:password1234@db.example.test:5432/app',
  'client_secret="client-secret-fixture-value"',
  '{"password": "json-password-fixture-value"}',
].join('\n');
const redacted = redactSecrets(credentialFixture);
for (const secret of [
  'eyJhbGciOiJIUzI1NiJ9',
  'fixture-service-role-secret-value',
  'password1234',
  'client-secret-fixture-value',
  'json-password-fixture-value',
]) {
  assert.equal(redacted.redactedText.includes(secret), false, `${secret} should be redacted`);
}
assert.equal(redacted.redactedCount, 5);
assert.equal(wrapUntrustedRepoData('.env.production', credentialFixture).wrapped, '[SENSITIVE_FILE_OMITTED]');
console.log('PASS: sensitive credential paths excluded and common credential values redacted');

const config = { provider: 'custom' as const, baseUrl: 'http://localhost:1234/v1', model: 'my-model', apiKey: 'fixture-secret', configured: true };
assert.deepEqual(resolveProviderConfig({}, config), config);
assert.equal(resolveProviderConfig({ model: 'new-model' }, config).apiKey, config.apiKey);
assert.equal(resolveProviderConfig({ baseUrl: 'http://localhost:1235/v1' }, config).apiKey, '');
const originalFetch = globalThis.fetch;
const requests: Array<{ url: string; body: any }> = [];
let mode = 'ok';
globalThis.fetch = async (url, options) => {
  const body = JSON.parse(String(options?.body));
  requests.push({ url: String(url), body });
  if (mode === 'auth') return Response.json({ error: { message: 'Invalid key ' + config.apiKey } }, { status: 401 });
  if (mode === 'network') throw new TypeError('fetch failed');
  if (mode === 'format' && body.response_format) return Response.json({ error: { message: 'response_format unsupported' } }, { status: 422 });
  if (mode === 'tokens' && body.max_tokens) return Response.json({ error: { message: 'Use max_completion_tokens' } }, { status: 422 });
  return Response.json({ choices: [{ message: { content: mode === 'format' ? '{"ok":true}' : 'OK' }, finish_reason: 'stop' }] });
};
try {
  const gateway = new ModelGateway();
  await gateway.testConnection({ ...config, provider: 'openai', baseUrl: 'https://api.openai.com/' });
  assert.equal(requests.at(-1)?.url, 'https://api.openai.com/v1/chat/completions');
  await gateway.testConnection({ ...config, baseUrl: 'http://localhost:1234/v1/chat/completions/' });
  assert.equal(requests.at(-1)?.url, 'http://localhost:1234/v1/chat/completions');
  const nvidia = resolveProviderConfig({ provider: 'nvidia', apiKey: 'nvapi-fixture-only' });
  assert.equal(nvidia.model, 'meta/llama-3.1-70b-instruct');
  await gateway.testConnection({ ...nvidia, baseUrl: 'https://integrate.api.nvidia.com' });
  assert.equal(requests.at(-1)?.url, 'https://integrate.api.nvidia.com/v1/chat/completions');
  await assert.rejects(gateway.testConnection({ ...nvidia, baseUrl: 'https://example.com/v1' }), /must use integrate.api.nvidia.com/);
  assert.throws(() => resolveProviderConfig({ provider: 'nvidia' }), /API key/);
  mode = 'format';
  const json = await gateway.generateJson<{ok: boolean}>({ config, operation: 'test', prompt: 'test', systemInstruction: 'test', jsonContractDescription: '{"ok":boolean}' });
  assert.equal(json.data.ok, true);
  assert.equal(requests.at(-1)?.body.response_format, undefined);
  mode = 'tokens';
  await gateway.testConnection(config);
  assert.equal(requests.at(-1)?.body.max_completion_tokens, 256);
  mode = 'auth';
  await assert.rejects(gateway.testConnection(config), error => error instanceof Error && !error.message.includes(config.apiKey) && /permissions/.test(error.message));
  mode = 'network';
  await assert.rejects(gateway.testConnection(config), /Cannot reach the LLM endpoint/);
  console.log('PASS: saved configuration, endpoint normalization, 422 fallbacks, redacted actionable errors');
} finally { globalThis.fetch = originalFetch; }

let cancelled = false;
const stream = new ReadableStream({
  start(controller) {
    controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"hello"},"finish_reason":"stop"}]}\n\ndata: {"usage":{"prompt_tokens":7,"completion_tokens":2}}\n\ndata: [DONE]\n\n'));
    // Deliberately do not close: [DONE] is sufficient, even with a proxy keeping the socket open.
  }, cancel() { cancelled = true; }
});
const chunks: string[] = [];
const out = await readProviderStream(new Response(stream), '', text => chunks.push(text));
assert.equal(out.text, 'hello');
assert.equal(out.promptTokens, 7);
assert.equal(out.finishReason, 'stop');
assert.deepEqual(chunks, ['hello']);
assert.equal(cancelled, true);
await assert.rejects(readProviderStream(new Response('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n'), '', () => {}), /interrupted/);
console.log('PASS: terminal SSE completes without socket close, trailing usage retained, interrupted stream rejected');
