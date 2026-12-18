// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
import { readProviderStream } from './providerStream.ts';
import crypto from 'node:crypto';
import type { LlmProviderId, UsageLedger, UserLlmConfig } from '../src/types/devmind.ts';
import { validateOutboundServiceUrl } from './securityEngine.ts';

export type TaskComplexity = 'fast' | 'deep';

export interface ProviderPreset {
  id: LlmProviderId;
  name: string;
  protocol: 'openai_compatible' | 'anthropic' | 'gemini_native' | 'openai_responses';
  defaultBaseUrl: string;
  defaultModel: string;
  requiresKey: boolean;
  suggestedModels: string[];
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
}

export const LLM_PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    protocol: 'openai_compatible',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    requiresKey: true,
    suggestedModels: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4.1', 'o3-mini'],
    inputPerMillionUsd: 0.15,
    outputPerMillionUsd: 0.6,
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    protocol: 'openai_compatible',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4o-mini',
    requiresKey: true,
    suggestedModels: [
      'openai/gpt-4o-mini',
      'anthropic/claude-3.5-sonnet',
      'deepseek/deepseek-chat',
      'meta-llama/llama-3.3-70b-instruct',
    ],
    inputPerMillionUsd: 0.25,
    outputPerMillionUsd: 0.9,
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    protocol: 'openai_compatible',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
    requiresKey: true,
    suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    inputPerMillionUsd: 0.15,
    outputPerMillionUsd: 0.6,
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    protocol: 'anthropic',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-sonnet-4-20250514',
    requiresKey: true,
    suggestedModels: ['claude-sonnet-4-20250514', 'claude-3-5-haiku-latest'],
    inputPerMillionUsd: 3.0,
    outputPerMillionUsd: 15.0,
  },
  {
    id: 'groq',
    name: 'Groq',
    protocol: 'openai_compatible',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    requiresKey: true,
    suggestedModels: ['llama-3.3-70b-versatile', 'qwen-2.5-coder-32b'],
    inputPerMillionUsd: 0.59,
    outputPerMillionUsd: 0.79,
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    protocol: 'openai_compatible',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    requiresKey: true,
    suggestedModels: ['deepseek-chat', 'deepseek-reasoner'],
    inputPerMillionUsd: 0.27,
    outputPerMillionUsd: 1.1,
  },
  {
    id: 'nvidia',
    name: 'NVIDIA NIM',
    protocol: 'openai_compatible',
    defaultBaseUrl: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'meta/llama-3.1-70b-instruct',
    requiresKey: true,
    suggestedModels: ['meta/llama-3.1-70b-instruct', 'meta/llama-3.1-8b-instruct', 'meta/llama-3.3-70b-instruct'],
    // Hosted trial usage has no local per-token charge estimate; provider billing is authoritative.
    inputPerMillionUsd: 0,
    outputPerMillionUsd: 0,
  },
  {
    id: 'ollama',
    name: 'Ollama (Local)',
    protocol: 'openai_compatible',
    defaultBaseUrl: 'http://localhost:11434/v1',
    defaultModel: 'qwen2.5-coder:7b',
    requiresKey: false,
    suggestedModels: ['qwen2.5-coder:7b', 'llama3.1:8b', 'deepseek-coder-v2'],
    inputPerMillionUsd: 0,
    outputPerMillionUsd: 0,
  },
  { id: 'custom-anthropic', name: 'Custom Anthropic Messages', protocol: 'anthropic', defaultBaseUrl: 'https://api.anthropic.com/v1', defaultModel: 'claude-sonnet-4-20250514', requiresKey: false, suggestedModels: [], inputPerMillionUsd: 0, outputPerMillionUsd: 0 },
  { id: 'custom-gemini', name: 'Custom Gemini Native', protocol: 'gemini_native', defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta', defaultModel: 'gemini-2.5-flash', requiresKey: false, suggestedModels: [], inputPerMillionUsd: 0, outputPerMillionUsd: 0 },
  { id: 'custom-responses', name: 'Custom OpenAI Responses', protocol: 'openai_responses', defaultBaseUrl: 'https://api.openai.com/v1', defaultModel: 'gpt-4.1-mini', requiresKey: false, suggestedModels: [], inputPerMillionUsd: 0, outputPerMillionUsd: 0 },
  {
    id: 'custom',
    name: 'Custom OpenAI-Compatible',
    protocol: 'openai_compatible',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    requiresKey: false,
    suggestedModels: [],
    inputPerMillionUsd: 0.5,
    outputPerMillionUsd: 1.5,
  },
];

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function estimateTaskCostUsd(
  inputChars: number,
  expectedOutputTokens = 1600,
  providerId: LlmProviderId = 'openai'
): number {
  const preset = LLM_PROVIDER_PRESETS.find((p) => p.id === providerId) ?? LLM_PROVIDER_PRESETS[0];
  const estPromptTokens = Math.ceil(inputChars / 4);
  const cost =
    (estPromptTokens / 1_000_000) * preset.inputPerMillionUsd +
    (expectedOutputTokens / 1_000_000) * preset.outputPerMillionUsd;
  return Number(cost.toFixed(6));
}

function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

/** Resolve a saved key only within its original provider and endpoint. */
export function resolveProviderConfig(
  input: Partial<UserLlmConfig>,
  saved?: UserLlmConfig
): UserLlmConfig {
  const preset = LLM_PROVIDER_PRESETS.find((p) => p.id === (input.provider || saved?.provider || 'openai'));
  if (!preset) throw new Error('Select a supported provider or Custom OpenAI-Compatible.');
  const sameProvider = saved?.provider === preset.id;
  const baseUrl = normalizeBaseUrl(String(input.baseUrl || (sameProvider ? saved.baseUrl : '') || preset.defaultBaseUrl));
  const model = String(input.model || (sameProvider ? saved.model : '') || preset.defaultModel).trim();
  const sameDestination = saved?.provider === preset.id && normalizeBaseUrl(saved.baseUrl) === baseUrl;
  const apiKey = String(input.apiKey || '').trim().replace(/^["']+|["']+$/g, '') ||
    (sameDestination ? saved.apiKey : '');
  if (preset.requiresKey && !apiKey) throw new Error(`Enter an API key for ${preset.name}.`);
  return { provider: preset.id, baseUrl, model, apiKey, configured: true };
}

/**
 * Extracts a JSON object safely even when an LLM wraps JSON in markdown code fences.
 */
function extractJsonObject<T>(raw: string, finishReason?: string): T {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error(
      finishReason === 'length' || finishReason === 'max_tokens'
        ? 'Model response was cut off at the token limit before producing output. Try a smaller task or higher-limit model.'
        : 'Model returned an empty response. Check your model name and API key.'
    );
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // Strip ```json ... ``` fences if present
    const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch) {
      try {
        return JSON.parse(fenceMatch[1].trim()) as T;
      } catch {
        // fall through to brace extraction / cutoff check
      }
    }
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        // fall through
      }
    }
    if (finishReason === 'length' || finishReason === 'max_tokens') {
      throw new Error(
        'Model response was cut off at the max_tokens limit before completing JSON output. Try narrowing the task or choosing a model with a higher output limit.'
      );
    }
    throw new Error('Model returned non-JSON output. Check model compatibility or retry.');
  }
}

export interface GatewayCallResult<T> {
  data: T;
  rawText: string;
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  latencyMs: number;
}

export class ModelGateway {
  public ledger: UsageLedger = {
    planName: 'Pro',
    monthlyTokenLimit: 5_000_000,
    tokensUsed: 0,
    monthlyBudgetUsd: 25.0,
    spentUsd: 0,
    alertThreshold80Triggered: false,
    alertThreshold100Triggered: false,
    totalModelCalls: 0,
    secretsRedactedTotal: 0,
    unauthorizedActionsBlocked: 0,
    recentRecords: [],
  };

  public recordSecretsRedacted(count: number): void {
    this.ledger.secretsRedactedTotal += count;
  }

  public recordUnauthorizedBlock(): void {
    this.ledger.unauthorizedActionsBlocked += 1;
  }

  public updateBudget(monthlyBudgetUsd: number, monthlyTokenLimit: number): void {
    this.ledger.monthlyBudgetUsd = Math.max(1, monthlyBudgetUsd);
    this.ledger.monthlyTokenLimit = Math.max(10_000, monthlyTokenLimit);
    this.recomputeAlerts();
  }

  public recomputeAlerts(): void {
    const pctSpend = this.ledger.spentUsd / Math.max(0.01, this.ledger.monthlyBudgetUsd);
    const pctTokens = this.ledger.tokensUsed / Math.max(1, this.ledger.monthlyTokenLimit);
    const maxPct = Math.max(pctSpend, pctTokens);
    this.ledger.alertThreshold80Triggered = maxPct >= 0.8;
    this.ledger.alertThreshold100Triggered = maxPct >= 1.0;
  }

  private recordUsage(
    provider: LlmProviderId,
    model: string,
    operation: string,
    promptTokens: number,
    completionTokens: number,
    latencyMs: number
  ): number {
    const preset = LLM_PROVIDER_PRESETS.find((p) => p.id === provider) ?? LLM_PROVIDER_PRESETS[0];
    const costUsd = Number(
      (
        (promptTokens / 1_000_000) * preset.inputPerMillionUsd +
        (completionTokens / 1_000_000) * preset.outputPerMillionUsd
      ).toFixed(6)
    );
    this.ledger.tokensUsed += promptTokens + completionTokens;
    this.ledger.spentUsd = Number((this.ledger.spentUsd + costUsd).toFixed(6));
    this.ledger.totalModelCalls += 1;
    this.ledger.recentRecords.unshift({
      id: `usg_${crypto.randomBytes(4).toString('hex')}`,
      timestamp: new Date().toISOString(),
      provider,
      model,
      operation,
      promptTokens,
      completionTokens,
      costUsd,
      latencyMs,
    });
    if (this.ledger.recentRecords.length > 40) {
      this.ledger.recentRecords.pop();
    }
    this.recomputeAlerts();
    return costUsd;
  }

  public recordLocalStreamUsage(result: { model: string; promptTokens: number; completionTokens: number; latencyMs: number }) {
    this.recordUsage('ollama', result.model, 'repo_chat_stream', result.promptTokens, result.completionTokens, result.latencyMs);
  }

  private validateProviderUrl(rawUrl: string, provider: LlmProviderId): string {
    const cleaned = normalizeBaseUrl(rawUrl);
    const allowLoopback = provider === 'ollama' || provider.startsWith('custom');
    const requireHttps = !allowLoopback;
    const parsed = validateOutboundServiceUrl(cleaned, {
      allowLoopback,
      requireHttps,
      label: 'LLM API Base URL',
    });

    // Pin official cloud provider presets to their canonical domain so preset API keys cannot be redirected
    if (!allowLoopback) {
      const preset = LLM_PROVIDER_PRESETS.find((p) => p.id === provider);
      if (preset) {
        const expectedHost = new URL(preset.defaultBaseUrl).hostname.toLowerCase();
        const actualHost = parsed.hostname.toLowerCase();
        if (actualHost !== expectedHost && !actualHost.endsWith(`.${expectedHost}`)) {
          throw new Error(
            `${preset.name} API Base URL must use ${expectedHost}. Select "Custom OpenAI-Compatible" for third-party gateways.`
          );
        }
      }
    }
    if (parsed.search || parsed.hash) {
      throw new Error('Enter a provider base URL without query parameters or a fragment.');
    }
    // A pasted provider homepage is not its API prefix. Only normalize known hosts;
    // custom gateways retain their exact route instead of guessing /v1.
    const preset = LLM_PROVIDER_PRESETS.find((p) => p.id === provider);
    if (preset && !provider.startsWith('custom') && (parsed.pathname === '/' || !parsed.pathname)) {
      return `${parsed.origin}${new URL(preset.defaultBaseUrl).pathname}`;
    }
    return cleaned;
  }

  private async invokeProviderHttp(params: {
    config: UserLlmConfig;
    systemInstruction: string;
    prompt: string;
    expectJson: boolean;
    maxTokens?: number;
    disableResponseFormat?: boolean;
    useMaxCompletionTokens?: boolean;
    affordabilityRetriesLeft?: number;
    onText?: (text: string) => void;
    signal?: AbortSignal;
    disableStream?: boolean;
    disableSystemRole?: boolean;
    deadline?: number;
  }): Promise<{ text: string; promptTokens: number; completionTokens: number; finishReason?: string }> {
    const {
      config,
      systemInstruction,
      prompt,
      expectJson,
      maxTokens,
      disableResponseFormat,
      useMaxCompletionTokens,
      affordabilityRetriesLeft = 1,
    } = params;
    const preset = LLM_PROVIDER_PRESETS.find((p) => p.id === config.provider);
    if (!preset) throw new Error('Select a supported provider or Custom OpenAI-Compatible.');
    const rawBaseUrl = config.baseUrl || preset?.defaultBaseUrl || '';
    const model = (config.model || preset?.defaultModel || '').trim();
    const cleanedApiKey = (config.apiKey || '').trim().replace(/^["']+|["']+$/g, '');

    if (!config.configured || !rawBaseUrl.trim() || !model) {
      throw new Error(
        'No LLM API configured for this session. Open Settings or click "Enter API Key" to connect your provider API key and model.'
      );
    }
    if (preset?.requiresKey && !cleanedApiKey) {
      throw new Error(`An API key is required for ${preset.name}. Update your LLM credentials.`);
    }

    const baseUrl = this.validateProviderUrl(rawBaseUrl, config.provider);

    const deadline = params.deadline ?? Date.now() + 90_000;
    params = { ...params, deadline };
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error('LLM API request timed out after 90 seconds.');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remaining);

    const signal = params.signal ? AbortSignal.any([params.signal, controller.signal]) : controller.signal;
    const stream = Boolean(params.onText && !params.disableStream);

    try {
      if (preset.protocol === 'anthropic') {
        const endpoint = baseUrl.endsWith('/messages') ? baseUrl : `${baseUrl}/messages`;
        const res = await fetch(endpoint, {
          redirect: 'error',
          method: 'POST',
          signal,
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': cleanedApiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model,
            ...(stream ? { stream: true } : {}),
            max_tokens: maxTokens ?? 4096,
            system: systemInstruction,
            messages: [{ role: 'user', content: prompt }],
          }),
        });

        if (res.ok && params.onText && res.headers.get('content-type')?.includes('text/event-stream')) {
          return await readProviderStream(res, prompt, params.onText);
        }

        const body = (await res.json().catch(() => ({}))) as {
          error?: { message?: string };
          content?: Array<{ type: string; text?: string }>;
          usage?: { input_tokens?: number; output_tokens?: number };
          stop_reason?: string;
        };

        if (!res.ok) {
          throw new Error(`Anthropic HTTP ${res.status}: ${body?.error?.message || res.statusText}`);
        }

        const text = (body.content ?? [])
          .filter((b) => b.type === 'text' && b.text)
          .map((b) => b.text)
          .join('\n')
          .trim();

        return {
          text,
          promptTokens: body.usage?.input_tokens ?? Math.ceil(prompt.length / 4),
          completionTokens: body.usage?.output_tokens ?? Math.ceil(text.length / 4),
          finishReason: body.stop_reason,
        };
      }

      if (preset.protocol === 'gemini_native' || preset.protocol === 'openai_responses') {
        const gemini = preset.protocol === 'gemini_native';
        const endpoint = gemini
          ? (/:generateContent$/.test(baseUrl) ? baseUrl : `${baseUrl}/models/${encodeURIComponent(model.replace(/^models\//, ''))}:generateContent`)
          : (baseUrl.endsWith('/responses') ? baseUrl : `${baseUrl}/responses`);
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (cleanedApiKey) headers[gemini ? 'x-goog-api-key' : 'Authorization'] = gemini ? cleanedApiKey : `Bearer ${cleanedApiKey}`;
        // Native Gemini uses a full response; Responses supports token streaming.
        const payload = gemini ? {
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { maxOutputTokens: maxTokens ?? 4096,
            ...(expectJson && !disableResponseFormat ? { responseMimeType: 'application/json' } : {}) },
        } : {
          model, instructions: systemInstruction, input: prompt, max_output_tokens: maxTokens ?? 4096,
          store: false, ...(stream ? { stream: true } : {}),
          ...(expectJson && !disableResponseFormat ? { text: { format: { type: 'json_object' } } } : {}),
        };
        const res = await fetch(endpoint, { method: 'POST', redirect: 'error', headers, signal, body: JSON.stringify(payload) });
        if (res.ok && params.onText && res.headers.get('content-type')?.includes('text/event-stream')) {
          return await readProviderStream(res, prompt, params.onText);
        }
        const body = await res.json().catch(() => ({})) as any;
        if (!res.ok) {
          const message = typeof body.error === 'string' ? body.error : body.error?.message || res.statusText;
          if ([400, 422].includes(res.status) && expectJson && !disableResponseFormat && /format|responseMimeType|json/i.test(message)) {
            return this.invokeProviderHttp({ ...params, disableResponseFormat: true });
          }
          if ([400, 422].includes(res.status) && stream && /stream/i.test(message)) {
            return this.invokeProviderHttp({ ...params, disableStream: true });
          }
          throw new Error(`${preset.name} HTTP ${res.status}: ${message}`);
        }
        if (body.error || body.status === 'failed') throw new Error(body.error?.message || 'Provider generation failed.');
        const candidate = body.candidates?.[0];
        if (gemini && (body.promptFeedback?.blockReason || (candidate?.finishReason && !['STOP', 'MAX_TOKENS'].includes(candidate.finishReason)))) {
          throw new Error(`Provider blocked generation: ${body.promptFeedback?.blockReason || candidate.finishReason}`);
        }
        const text = gemini
          ? (candidate?.content?.parts ?? []).filter((p: any) => typeof p.text === 'string' && !p.thought).map((p: any) => p.text).join('')
          : (body.output ?? []).flatMap((item: any) => item.content ?? []).filter((p: any) => p.type === 'output_text').map((p: any) => p.text || '').join('');
        return { text, promptTokens: (gemini ? body.usageMetadata?.promptTokenCount : body.usage?.input_tokens) ?? Math.ceil(prompt.length / 4),
          completionTokens: (gemini ? body.usageMetadata?.candidatesTokenCount : body.usage?.output_tokens) ?? Math.ceil(text.length / 4),
          finishReason: candidate?.finishReason === 'MAX_TOKENS' || body.incomplete_details?.reason === 'max_output_tokens' ? 'length' : 'stop' };
      }

      // Standard OpenAI-Compatible `/chat/completions` protocol (OpenAI, OpenRouter, Groq, DeepSeek, Ollama, Custom)
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (cleanedApiKey) {
        headers['Authorization'] = `Bearer ${cleanedApiKey}`;
      }
      if (config.provider === 'openrouter') {
        headers['HTTP-Referer'] = process.env.APP_URL || 'http://localhost:3000';
        headers['X-Title'] = 'DevMind AI';
      }

      const payload: Record<string, unknown> = {
        model,
        messages: params.disableSystemRole ? [{ role: 'user', content: `${systemInstruction}\n\n${prompt}` }] : [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: prompt },
        ],
      };
      if (stream) payload.stream = true;
      if (maxTokens) {
        if (useMaxCompletionTokens) {
          payload.max_completion_tokens = maxTokens;
        } else {
          payload.max_tokens = maxTokens;
        }
      }
      if (expectJson && !disableResponseFormat && config.provider !== 'ollama') {
        payload.response_format = { type: 'json_object' };
      }

      const cleanBaseUrl = baseUrl.replace(/\/+$/, '');
      const endpoint = cleanBaseUrl.endsWith('/chat/completions')
        ? cleanBaseUrl
        : `${cleanBaseUrl}/chat/completions`;
      if (config.provider === 'gemini' && typeof payload.model === 'string') {
        payload.model = payload.model.replace(/^models\//, '');
      }

      const res = await fetch(endpoint, {
        redirect: 'error',
        method: 'POST',
        signal,
        headers,
        body: JSON.stringify(payload),
      });

      if (res.ok && params.onText && res.headers.get('content-type')?.includes('text/event-stream')) {
        return await readProviderStream(res, prompt, params.onText);
      }

      const body = (await res.json().catch(() => ({}))) as {
        error?: { message?: string } | string;
        detail?: string;
        choices?: Array<{
          message?: { content?: string | Array<{ type: string; text?: string }>; refusal?: string };
          finish_reason?: string;
        }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };

      if (!res.ok) {
        const errMsg =
          typeof body?.error === 'string'
            ? body.error
            : body?.error?.message || body?.detail || `LLM provider error (${res.status})`;

        if (stream && [400, 422].includes(res.status) && /stream/i.test(errMsg)) {
          return this.invokeProviderHttp({ ...params, disableStream: true });
        }

        if ([400, 422].includes(res.status) && !params.disableSystemRole && /system/i.test(errMsg) && /role|support|allow/i.test(errMsg)) {
          return this.invokeProviderHttp({ ...params, disableSystemRole: true });
        }

        // Automatic fallback for OpenAI-compatible models that reject response_format: json_object
        if (
          [400, 422].includes(res.status) &&
          expectJson &&
          !disableResponseFormat &&
          /response_format|json_object|not supported/i.test(errMsg)
        ) {
          clearTimeout(timer);
          return this.invokeProviderHttp({
            ...params,
            disableResponseFormat: true,
          });
        }

        // Automatic fallback for reasoning models requiring max_completion_tokens instead of max_tokens
        if (
          [400, 422].includes(res.status) &&
          maxTokens &&
          !useMaxCompletionTokens &&
          /max_completion_tokens/i.test(errMsg)
        ) {
          clearTimeout(timer);
          return this.invokeProviderHttp({
            ...params,
            useMaxCompletionTokens: true,
          });
        }

        // Automatic fallback for OpenRouter 402/400 credit/token-cap errors ("can only afford N")
        if ((res.status === 402 || res.status === 400) && affordabilityRetriesLeft > 0) {
          const affordMatch = errMsg.match(/can only afford\s+(\d+)/i);
          if (affordMatch) {
            const affordable = parseInt(affordMatch[1], 10);
            if (Number.isFinite(affordable) && affordable >= 64) {
              const clampedMax = Math.max(64, affordable - 32);
              if (!maxTokens || clampedMax < maxTokens) {
                clearTimeout(timer);
                return this.invokeProviderHttp({
                  ...params,
                  maxTokens: clampedMax,
                  affordabilityRetriesLeft: affordabilityRetriesLeft - 1,
                });
              }
            }
          }
        }

        throw new Error(`${preset?.name || 'Provider'} HTTP ${res.status}: ${errMsg}`);
      }

      const firstChoice = body.choices?.[0];
      const content = firstChoice?.message?.content;
      const text = typeof content === 'string' ? content.trim() :
        Array.isArray(content) ? content.filter((part) => part?.type === 'text').map((part) => part.text || '').join('').trim() : '';
      if (!text && firstChoice?.message?.refusal) {
        throw new Error(`Model refused request: ${firstChoice.message.refusal}`);
      }
      return {
        text,
        promptTokens: body.usage?.prompt_tokens ?? Math.ceil(prompt.length / 4),
        completionTokens: body.usage?.completion_tokens ?? Math.ceil(text.length / 4),
        finishReason: firstChoice?.finish_reason,
      };
    } catch (err) {
      if (params.signal?.aborted) throw new Error('Chat cancelled.');
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('LLM API request timed out after 90 seconds.');
      }
      const message = err instanceof Error ? err.message : String(err);
      const safeMessage = cleanedApiKey ? message.split(cleanedApiKey).join('[REDACTED]') : message;
      if (err instanceof TypeError && /fetch failed|network/i.test(message)) {
        throw new Error('Cannot reach the LLM endpoint. Check the Base URL, network connection, and whether your local model server is running.');
      }
      const hint = /HTTP 401|HTTP 403/.test(safeMessage) ? ' Check the API key and provider permissions.'
        : /HTTP 404/.test(safeMessage) ? ' Check the Base URL and exact model ID; confirm the selected API protocol matches your endpoint.'
        : /HTTP 429/.test(safeMessage) ? ' Check provider quota or rate limits, then retry.' : '';
      throw new Error(safeMessage + hint);
    } finally {
      clearTimeout(timer);
    }
  }

  public async streamChat(params: {
    config: UserLlmConfig;
    systemInstruction: string;
    prompt: string;
    onText: (text: string) => void;
    signal?: AbortSignal;
  }) {
    if (this.ledger.alertThreshold100Triggered) throw new Error('Workspace monthly spending/token budget reached.');
    let emitted = false;
    const started = Date.now();
    const out = await this.invokeProviderHttp({
      ...params, expectJson: false, maxTokens: 2048,
      onText: (delta) => { emitted = true; params.onText(delta); },
    });
    if (!out.text.trim()) throw new Error('Provider returned no assistant text.');
    if (!emitted) params.onText(out.text);
    const { provider, model } = params.config;
    const costUsd = this.recordUsage(provider, model, 'repo_chat_stream', out.promptTokens,
      out.completionTokens, Math.max(1, Date.now() - started));
    return { ...out, model, costUsd };
  }

  public async listModels(config: UserLlmConfig): Promise<string[]> {
    const preset = LLM_PROVIDER_PRESETS.find(p => p.id === config.provider);
    if (!preset) throw new Error('Select a supported API protocol.');
    const base = this.validateProviderUrl(config.baseUrl || preset.defaultBaseUrl, config.provider)
      .replace(/\/(?:chat\/completions|messages|responses)$/, '')
      .replace(/\/models\/[^/]+:(?:streamGenerateContent|generateContent)$/, '');
    const key = (config.apiKey || '').trim().replace(/^["']+|["']+$/g, '');
    const headers: Record<string, string> = {};
    if (preset.protocol === 'anthropic') {
      headers['anthropic-version'] = '2023-06-01';
      if (key) headers['x-api-key'] = key;
    } else if (preset.protocol === 'gemini_native') {
      if (key) headers['x-goog-api-key'] = key;
    } else if (key) headers.Authorization = `Bearer ${key}`;
    try {
      const res = await fetch(`${base}/models`, { headers, redirect: 'error', signal: AbortSignal.timeout(15000) });
      const body = await res.json().catch(() => ({})) as any;
      if (!res.ok) throw new Error(`Model discovery HTTP ${res.status}: ${body.error?.message || 'Enter a model ID manually.'}`);
      const rows = Array.isArray(body.data) ? body.data : Array.isArray(body.models) ? body.models : [];
      return [...new Set<string>(rows.filter((row: any) => !row.supportedGenerationMethods || row.supportedGenerationMethods.includes('generateContent'))
        .map((row: any) => String(row.id || row.name || '').replace(/^models\//, '')).filter(Boolean))].sort();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(key ? message.split(key).join('[REDACTED]') : message);
    }
  }

  public async testConnection(config: UserLlmConfig): Promise<{
    ok: boolean;
    latencyMs: number;
    model: string;
    replyPreview: string;
  }> {
    const startedAt = Date.now();
    const out = await this.invokeProviderHttp({
      config: { ...config, configured: true },
      systemInstruction: 'Reply with the single word OK.',
      prompt: 'Health check ping.',
      expectJson: false,
      maxTokens: 256,
    });
    if (!out.text.trim()) {
      throw new Error(out.finishReason === 'length' ? 'The model used the connection test token allowance without returning text. Select a chat model.' :
        'The endpoint returned no assistant text. Check the provider, chat endpoint URL, and model ID.');
    }
    return {
      ok: true,
      latencyMs: Math.max(1, Date.now() - startedAt),
      model: config.model,
      replyPreview: out.text.slice(0, 60),
    };
  }

  private async withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          /401|402|403|invalid api key|incorrect api key|unauthorized|not configured|insufficient|more credits|quota/i.test(
            msg
          )
        ) {
          throw err;
        }
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 400 * attempt));
        }
      }
    }
    throw lastError;
  }

  public async generateJson<T>(params: {
    config: UserLlmConfig;
    operation: string;
    systemInstruction: string;
    prompt: string;
    jsonContractDescription: string;
    complexity?: TaskComplexity;
    fallbackOnNonJson?: (rawText: string) => T;
  }): Promise<GatewayCallResult<T>> {
    if (this.ledger.alertThreshold100Triggered) {
      throw new Error(
        'Workspace monthly spending/token budget reached (100%). Increase limit in Governance & Usage.'
      );
    }

    const startedAt = Date.now();
    const fullSystem = `${params.systemInstruction}\n\nSTRICT OUTPUT FORMAT:\nReturn ONLY a valid JSON object matching this exact schema (no prose before or after JSON):\n${params.jsonContractDescription}`;
    const defaultMaxTokens = params.complexity === 'deep' ? 4096 : 2048;

    const deadline = Date.now() + 90_000;
    const out = await this.withRetry(() =>
      this.invokeProviderHttp({
        config: params.config,
        deadline,
        systemInstruction: fullSystem,
        prompt: params.prompt,
        expectJson: true,
        maxTokens: defaultMaxTokens,
      })
    );

    const latencyMs = Math.max(1, Date.now() - startedAt);
    let parsed: T;
    try {
      parsed = extractJsonObject<T>(out.text, out.finishReason);
    } catch (parseErr) {
      if (params.fallbackOnNonJson && out.text.trim()) {
        parsed = params.fallbackOnNonJson(out.text.trim());
      } else {
        throw parseErr;
      }
    }
    const costUsd = this.recordUsage(
      params.config.provider,
      params.config.model,
      params.operation,
      out.promptTokens,
      out.completionTokens,
      latencyMs
    );

    return {
      data: parsed,
      rawText: out.text,
      provider: params.config.provider,
      model: params.config.model,
      promptTokens: out.promptTokens,
      completionTokens: out.completionTokens,
      costUsd,
      latencyMs,
    };
  }
}
