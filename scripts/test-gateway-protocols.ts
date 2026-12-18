// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
import assert from 'node:assert/strict';
import { ModelGateway, resolveProviderConfig } from '../server/modelGateway.ts';
import type { LlmProviderId } from '../src/types/devmind.ts';
const originalFetch = globalThis.fetch;
const gateway = new ModelGateway();
let calls: any[] = [];
let mode = 'normal';
const expected = 'Response from configured protocol';
globalThis.fetch = async (url, options) => {
  const body = options?.body ? JSON.parse(String(options.body)) : undefined;
  calls.push({ url: String(url), headers: options?.headers, body });
  if (!body) return Response.json({ models: [{name: 'models/generate', supportedGenerationMethods:['generateContent']}, {name:'models/embed',supportedGenerationMethods:['embedContent']}] });
  if (mode === 'system' && body.messages?.[0]?.role === 'system') return Response.json({error:{message:'system role not supported'}}, {status:400});
  if (String(url).endsWith('/messages')) return Response.json({content:[{type:'text', text:expected}], usage:{input_tokens:2,output_tokens:4}});
  if (String(url).endsWith(':generateContent')) return Response.json({candidates:[{content:{parts:[{text:'private thought',thought:true},{text:expected}]},finishReason:'STOP'}],usageMetadata:{promptTokenCount:2,candidatesTokenCount:4}});
  if (String(url).endsWith('/responses')) {
    if (body.stream) return new Response(`data: ${JSON.stringify({type:'response.output_text.delta',delta:expected})}\n\ndata: ${JSON.stringify({type:'response.completed',response:{usage:{input_tokens:2,output_tokens:4}}})}\n\n`, {headers:{'content-type':'text/event-stream'}});
    return Response.json({output:[{type:'message',content:[{type:'output_text',text:expected}]}],usage:{input_tokens:2,output_tokens:4}});
  }
  return Response.json({choices:[{message:{content:expected}}]});
};
try {
  for (const provider of ['custom-anthropic','custom-gemini','custom-responses'] as LlmProviderId[]) {
    const config = resolveProviderConfig({provider,apiKey:'fixture-only',baseUrl:'http://localhost:1234/v1',model:'fixture'});
    assert.equal((await gateway.testConnection(config)).replyPreview,expected);
    const req = calls.at(-1);
    if (provider === 'custom-anthropic') {
      assert.equal(req.headers['x-api-key'],'fixture-only');
      assert.ok(req.body.system);
      assert.match(req.url,/\/messages$/);
    } else if (provider === 'custom-gemini') {
      assert.equal(req.headers['x-goog-api-key'],'fixture-only');
      assert.equal(req.body.contents[0].role,'user');
      assert.match(req.url,/\/models\/fixture:generateContent$/);
      assert.deepEqual(await gateway.listModels(config), ['generate']);
    } else {
      assert.equal(req.headers.Authorization,'Bearer fixture-only');
      assert.equal(req.body.input,'Health check ping.');
      assert.equal(req.body.store,false);
      const chunks:string[]=[];
      const stream = await gateway.streamChat({config,systemInstruction:'test',prompt:'test',onText:text=>chunks.push(text)});
      assert.deepEqual(chunks,[expected]);
      assert.equal(stream.completionTokens,4);
    }
  }
  mode='system';
  const config = resolveProviderConfig({provider:'custom',baseUrl:'http://localhost:1234/v1',model:'fixture'});
  assert.equal((await gateway.testConnection(config)).replyPreview,expected);
  assert.equal(calls.at(-1).body.messages[0].role,'user');
  assert.match(calls.at(-1).body.messages[0].content,/Reply with the single word OK/);
  console.log('PASS: Anthropic, Gemini native, Responses payload/auth/output, Responses SSE, model discovery, unsupported system-role fallback');
} finally { globalThis.fetch = originalFetch; }
