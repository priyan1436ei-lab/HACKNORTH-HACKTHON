// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Code2,
  Copy,
  Eye,
  EyeOff,
  FileDiff,
  Key,
  Loader2,
  MessageSquare,
  Plug,
  RotateCcw,
  Send,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
  Wifi,
  WifiOff,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_PROVIDER_ENDPOINTS,
  detectProviderFromApiKey,
  devmindApi,
} from '../services/api';
import type {
  AgentTask,
  AiProvenance,
  AiRoutingMode,
  ChatMessage,
  CodeChange,
  CodeCitation,
  LlmProviderId,
  PublicUserSession,
  TaskPriority,
} from '../types/devmind';
import { ChatMarkdown } from './ChatMarkdown';
import { computeDiffStats } from '../utils/diffStats';

interface AiWorkspacePanelProps {
  session: PublicUserSession;
  activeProjectName: string;
  tasks: AgentTask[];
  chatMessages: ChatMessage[];
  streamingReply?: { content: string; provenance: AiProvenance; modelUsed: string } | null;
  tasksTabSignal?: number;
  chatTabSignal?: number;
  onChangeAiRoutingMode?: (mode: AiRoutingMode) => Promise<void>;
  onUpdateSession?: (session: PublicUserSession) => void;
  onCreateTask: (
    title: string,
    description: string,
    executionMode: 'approval' | 'direct',
    priority: TaskPriority
  ) => Promise<AgentTask | void>;
  onDecideApproval: (approvalId: string, decision: 'approve' | 'reject') => Promise<void>;
  onRollbackTask: (taskId: string) => Promise<void>;
  onCancelTask: (taskId: string) => Promise<void>;
  onSendChat: (message: string) => Promise<void>;
  onOpenDiff: (change: CodeChange) => void;
  onOpenCitation: (citation: CodeCitation) => void;
}

const PRIORITY_TONE: Record<TaskPriority, string> = {
  high: 'text-[var(--status-danger)]',
  medium: 'text-[var(--status-warning)]',
  low: 'text-[var(--status-success)]',
};

const PROVENANCE_LABEL: Record<AiProvenance, { text: string; tone: string; icon: React.ReactNode }> = {
  online: { text: 'Cloud AI', tone: 'text-[var(--accent-primary)]', icon: <Wifi className="w-3 h-3" /> },
  'local-ollama': { text: 'Local Ollama', tone: 'text-[var(--status-success)]', icon: <Plug className="w-3 h-3" /> },
  'local-rules': { text: 'AST Engine', tone: 'text-[var(--ink-muted)]', icon: <Code2 className="w-3 h-3" /> },
};

/** Derives a readable AI status from the session's llm config */
function getAiStatus(session: PublicUserSession) {
  const llm = session.llm;
  if (!llm) return { label: 'No AI Config', tone: 'text-[var(--ink-muted)]', ready: false };
  if (llm.configured && llm.model) {
    return { label: `${llm.model}`, tone: 'text-[var(--status-success)]', ready: true };
  }
  if (session.aiRoutingMode === 'online') {
    return { label: 'API Key Needed', tone: 'text-[var(--status-warning)]', ready: false };
  }
  if (session.aiRoutingMode === 'local' || session.localAi?.enabled) {
    return { label: 'Local AST', tone: 'text-[var(--status-success)]', ready: true };
  }
  return { label: 'API Key Required', tone: 'text-[var(--status-warning)]', ready: false };
}

export const AiWorkspacePanel: React.FC<AiWorkspacePanelProps> = ({
  session,
  activeProjectName,
  tasks,
  chatMessages,
  streamingReply = null,
  tasksTabSignal = 0,
  chatTabSignal = 0,
  onChangeAiRoutingMode,
  onUpdateSession,
  onCreateTask,
  onDecideApproval,
  onRollbackTask,
  onCancelTask,
  onSendChat,
  onOpenDiff,
  onOpenCitation,
}) => {
  const [activeTab, setActiveTab] = useState<'tasks' | 'chat'>('chat');
  const [taskPrompt, setTaskPrompt] = useState('');
  const [executionMode, setExecutionMode] = useState<'approval' | 'direct'>('approval');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all');
  const [chatInput, setChatInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [routingChanging, setRoutingChanging] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [providerSelect, setProviderSelect] = useState<LlmProviderId>(session.llm?.provider || 'openai');
  const [modelInput, setModelInput] = useState(session.llm?.model || 'gpt-4o-mini');
  const [baseUrlInput, setBaseUrlInput] = useState(session.llm?.baseUrl || 'https://api.openai.com/v1');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configSuccess, setConfigSuccess] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (session.llm?.provider) setProviderSelect(session.llm.provider);
    if (session.llm?.model) setModelInput(session.llm.model);
    if (session.llm?.baseUrl) setBaseUrlInput(session.llm.baseUrl);
  }, [session.llm?.provider, session.llm?.model, session.llm?.baseUrl]);

  useEffect(() => {
    if (tasksTabSignal > 0) {
      setActiveTab('tasks');
    }
  }, [tasksTabSignal]);

  useEffect(() => {
    if (chatTabSignal > 0) {
      setActiveTab('chat');
    }
  }, [chatTabSignal]);

  const safeTasks = Array.isArray(tasks) ? tasks : [];
  const safeChat = Array.isArray(chatMessages) ? chatMessages : [];

  useEffect(() => {
    if (activeTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeTab, safeChat.length, streamingReply?.content]);
  const aiStatus = getAiStatus(session as Parameters<typeof getAiStatus>[0]);

  const QUICK_PROMPTS = [
    { icon: '💡', text: 'Explain Architecture', prompt: 'Explain the high-level architecture, main files, and entry flow of this repository.' },
    { icon: '🛡️', text: 'Audit Security Flaws', prompt: 'Audit this project for security risks, secret leaks, and sanitization issues.' },
    { icon: '🧪', text: 'Generate Unit Tests', prompt: 'Generate unit tests for the primary routes and utility services in this project.' },
    { icon: '⚡', text: 'Performance Review', prompt: 'Review performance and suggest memory, latency, and code optimizations.' },
  ];

  const canReuseKey = session.llm?.hasApiKey && session.llm.provider === providerSelect &&
    session.llm.baseUrl.replace(/\/+$/, '') === baseUrlInput.trim().replace(/\/+$/, '');

  const handleSaveApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const key = apiKeyInput.trim();
    if (!key && providerSelect !== 'ollama' && providerSelect !== 'custom' && !canReuseKey) {
      setError('Please enter a valid API key.');
      return;
    }
    setSavingConfig(true);
    setError(null);
    setConfigSuccess(null);
    try {
      const defaults = DEFAULT_PROVIDER_ENDPOINTS[providerSelect] ?? DEFAULT_PROVIDER_ENDPOINTS.openai;
      const resolvedBase = baseUrlInput.trim() || defaults.baseUrl;
      const resolvedModel = modelInput.trim() || defaults.model;

      const res = await devmindApi.updateLlmConfig({
        provider: providerSelect,
        baseUrl: resolvedBase,
        model: resolvedModel,
        apiKey: key,
      });
      if (onUpdateSession) onUpdateSession(res.session);
      setApiKeyInput('');
      setConfigSuccess(`Connected to ${res.session.llm.model}!`);
      setTimeout(() => {
        setConfigOpen(false);
        setConfigSuccess(null);
      }, 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect API key.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleClearApiKey = async () => {
    setSavingConfig(true);
    setError(null);
    setConfigSuccess(null);
    try {
      const res = await devmindApi.updateLlmConfig({
        provider: 'openai',
        baseUrl: DEFAULT_PROVIDER_ENDPOINTS.openai.baseUrl,
        model: DEFAULT_PROVIDER_ENDPOINTS.openai.model,
        apiKey: '',
        clearKey: true,
      });
      if (onUpdateSession) onUpdateSession(res.session);
      setApiKeyInput('');
      setConfigOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disconnect API key.');
    } finally {
      setSavingConfig(false);
    }
  };

  const filteredTasks = useMemo(() => {
    if (priorityFilter === 'all') return safeTasks;
    return safeTasks.filter((t) => (t.priority || 'medium') === priorityFilter);
  }, [safeTasks, priorityFilter]);

  const handleRoutingChange = async (mode: AiRoutingMode) => {
    if (!onChangeAiRoutingMode) return;
    setError(null);
    setRoutingChanging(true);
    try {
      await onChangeAiRoutingMode(mode);
      if (mode === 'online' && !session.llm?.configured) {
        setConfigOpen(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change AI routing.');
    } finally {
      setRoutingChanging(false);
    }
  };

  const handleTaskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = taskPrompt.trim();
    if (!trimmed || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const title = trimmed.length > 70 ? `${trimmed.slice(0, 67)}...` : trimmed;
      const created = await onCreateTask(title, trimmed, executionMode, priority);
      if (created && created.status === 'failed' && created.errorMessage) {
        setError(created.errorMessage);
      } else {
        setTaskPrompt('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to execute engineering task.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await onSendChat(trimmed);
      setChatInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send repository query.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproval = async (approvalId: string, decision: 'approve' | 'reject') => {
    setActionBusyId(approvalId);
    setError(null);
    try {
      await onDecideApproval(approvalId, decision);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval action failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <aside className="h-full flex flex-col bg-[var(--surface-sidebar)] border-l border-[var(--border-hairline)] overflow-hidden">
      {/* Glassmorphic AI Header */}
      <div className="shrink-0 px-3 pt-3 pb-2 border-b border-[var(--border-hairline)] apple-vibrancy space-y-2">
        {/* Title row */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <div className="w-6 h-6 rounded-lg liquid-hero flex items-center justify-center shrink-0">
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
            </div>
            <span className="text-xs font-semibold text-[var(--ink-primary)] text-heading whitespace-nowrap">
              AI Copilot
            </span>
          </div>
          {/* Actions & AI status chip */}
          <div className="flex items-center gap-1.5 shrink-0 min-w-0">
            <button
              type="button"
              onClick={() => setConfigOpen((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:border-[var(--accent-primary)] transition-all whitespace-nowrap shrink-0"
              title="Configure Model & API Key"
            >
              <Key className="w-2.5 h-2.5 text-[var(--accent-primary)] shrink-0" />
              <span>{session.llm?.configured ? 'API Connected' : 'Enter API Key'}</span>
            </button>
            <div
              title={aiStatus.label}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium liquid-chip whitespace-nowrap max-w-[115px] ${aiStatus.tone}`}
            >
              {aiStatus.ready ? <Zap className="w-2.5 h-2.5 shrink-0" /> : <WifiOff className="w-2.5 h-2.5 shrink-0" />}
              <span className="truncate">{aiStatus.ready ? aiStatus.label : 'Setup needed'}</span>
            </div>
          </div>
        </div>

        {/* Quick Inline API Key Setup Drawer */}
        {configOpen && (
          <form onSubmit={handleSaveApiKey} className="p-3 rounded-xl border border-[var(--accent-primary)]/30 bg-[var(--surface-elevated)] space-y-2.5 shadow-md">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
                <Sparkles className="w-3 h-3 text-[var(--accent-primary)]" />
                Connect Model & API Key
              </span>
              <button
                type="button"
                onClick={() => setConfigOpen(false)}
                className="w-5 h-5 rounded flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              >
                <X className="w-3 h-3" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-medium text-[var(--ink-muted)] block mb-1">Provider</label>
                <select
                  value={providerSelect}
                  onChange={(e) => {
                    const p = e.target.value as LlmProviderId;
                    setProviderSelect(p);
                    const def = DEFAULT_PROVIDER_ENDPOINTS[p];
                    if (def) {
                      setModelInput(def.model);
                      setBaseUrlInput(def.baseUrl);
                    }
                  }}
                  className="w-full h-7 px-2 text-xs rounded bg-[var(--surface-canvas)] border border-[var(--border-hairline)] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                >
                  <option value="openai">OpenAI</option>
                  <option value="openrouter">OpenRouter</option>
                  <option value="gemini">Google Gemini</option>
                  <option value="groq">Groq (Ultra-Fast)</option>
                  <option value="deepseek">DeepSeek</option>
                  <option value="anthropic">Anthropic Claude</option>
                  <option value="ollama">Ollama (Local)</option>
                  <option value="custom">Custom OpenAI-Compatible</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-medium text-[var(--ink-muted)] block mb-1">Model Name</label>
                <input
                  type="text"
                  value={modelInput}
                  onChange={(e) => setModelInput(e.target.value)}
                  placeholder="gpt-4o-mini"
                  className="w-full h-7 px-2 text-xs font-mono rounded bg-[var(--surface-canvas)] border border-[var(--border-hairline)] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
            </div>

            <div>
              <label className="text-[10px] font-medium text-[var(--ink-muted)] block mb-1">
                {providerSelect === 'ollama'
                  ? 'API key (optional)'
                  : `${providerSelect.toUpperCase()} API Key${canReuseKey ? ` (Saved: ${session.llm.maskedKey})` : ''}`}
              </label>
              <div className="relative">
                <input
                  type={showApiKey ? 'text' : 'password'}
                  value={apiKeyInput}
                  onChange={(e) => {
                    const nextKey = e.target.value;
                    setApiKeyInput(nextKey);
                    const detected = detectProviderFromApiKey(nextKey);
                    if (detected && detected !== providerSelect && providerSelect !== 'custom') {
                      setProviderSelect(detected);
                      const def = DEFAULT_PROVIDER_ENDPOINTS[detected];
                      if (def) {
                        setModelInput(def.model);
                        setBaseUrlInput(def.baseUrl);
                      }
                    }
                  }}
                  placeholder={
                    providerSelect === 'ollama'
                      ? 'Leave blank for local Ollama'
                      : canReuseKey
                      ? 'Leave blank to keep saved key, or paste new key'
                      : 'sk-... / sk-or-... / AIza...'
                  }
                  className="w-full h-7 pl-2 pr-7 text-xs font-mono rounded bg-[var(--surface-canvas)] border border-[var(--border-hairline)] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                >
                  {showApiKey ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                </button>
              </div>
            </div>

            {(providerSelect === 'custom' || providerSelect === 'ollama') && (
              <div>
                <label className="text-[10px] font-medium text-[var(--ink-muted)] block mb-1">Base URL</label>
                <input
                  type="url"
                  value={baseUrlInput}
                  onChange={(e) => setBaseUrlInput(e.target.value)}
                  placeholder="https://api.openai.com/v1"
                  className="w-full h-7 px-2 text-xs font-mono rounded bg-[var(--surface-canvas)] border border-[var(--border-hairline)] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
            )}

            {configSuccess && (
              <div className="text-[11px] text-[var(--status-success)] flex items-center gap-1 font-medium">
                <Check className="w-3 h-3" />
                {configSuccess}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <div>
                {(session.llm?.configured || session.llm?.hasApiKey) && (
                  <button
                    type="button"
                    disabled={savingConfig}
                    onClick={() => void handleClearApiKey()}
                    className="h-6 px-2 text-[11px] rounded text-[var(--status-danger)] hover:bg-[var(--status-danger)]/10 disabled:opacity-40"
                  >
                    Disconnect Key
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfigOpen(false)}
                  className="h-6 px-2.5 text-[11px] rounded text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="h-6 px-3 text-[11px] font-semibold rounded bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-40 inline-flex items-center gap-1"
                >
                  {savingConfig && <Loader2 className="w-3 h-3 animate-spin" />}
                  Verify &amp; Save
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Model info banner when not configured */}
        {!aiStatus.ready && !configOpen && (
          <div
            onClick={() => setConfigOpen(true)}
            className="px-3 py-2 rounded-lg liquid-hero text-[10px] text-[var(--status-warning)] flex items-center justify-between gap-2 cursor-pointer hover:border-[var(--accent-primary)] transition-all"
          >
            <div className="flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Choose a provider and verify a model to use AI Chat.</span>
            </div>
            <span className="underline shrink-0 font-semibold text-[var(--accent-primary)]">Connect</span>
          </div>
        )}
        {/* Routing mode selector */}
        {onChangeAiRoutingMode && (
          <div className="flex items-center gap-1.5">
            {(['auto', 'online', 'local'] as AiRoutingMode[]).map((mode) => {
              const labels: Record<AiRoutingMode, string> = { auto: 'Auto', online: 'Cloud', local: 'Local' };
              const isActive = (session.aiRoutingMode || 'auto') === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  disabled={routingChanging}
                  onClick={() => void handleRoutingChange(mode)}
                  className={`flex-1 h-6 rounded-md text-[10px] font-medium transition-all border ${
                    isActive
                      ? 'bg-[var(--accent-primary)] text-white border-transparent'
                      : 'liquid-chip text-[var(--ink-secondary)] border-transparent'
                  }`}
                >
                  {routingChanging && isActive ? '...' : labels[mode]}
                </button>
              );
            })}
          </div>
        )}
        {/* Tab switcher */}
        <div className="apple-segmented w-full">
          <button
            type="button"
            data-active={activeTab === 'tasks'}
            onClick={() => setActiveTab('tasks')}
            className="apple-segmented-item flex-1 flex items-center justify-center gap-1.5 h-7 text-xs font-medium text-[var(--ink-secondary)] data-[active=true]:text-[var(--ink-primary)]"
          >
            <TerminalSquare className="w-3.5 h-3.5" />
            Tasks
            {safeTasks.length > 0 && (
              <span className="text-[9px] px-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)] font-semibold">
                {safeTasks.length}
              </span>
            )}
          </button>
          <button
            type="button"
            data-active={activeTab === 'chat'}
            onClick={() => setActiveTab('chat')}
            className="apple-segmented-item flex-1 flex items-center justify-center gap-1.5 h-7 text-xs font-medium text-[var(--ink-secondary)] data-[active=true]:text-[var(--ink-primary)]"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Chat
            {safeChat.length > 0 && (
              <span className="text-[9px] px-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)] font-semibold">
                {safeChat.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="mx-3 mt-2.5 px-3 py-2 rounded-xl border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 text-xs text-[var(--status-danger)] space-y-2 shrink-0">
          <div className="flex items-start justify-between gap-2">
            <span className="break-words leading-relaxed">{error}</span>
            <button type="button" onClick={() => setError(null)} className="text-[11px] underline shrink-0 mt-0.5">
              Close
            </button>
          </div>
          {(error.toLowerCase().includes('api') || error.toLowerCase().includes('key')) && (
            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  setConfigOpen(true);
                  setError(null);
                }}
                className="px-2 py-0.5 rounded-md bg-[var(--accent-primary)] text-white text-[11px] font-semibold"
              >
                Enter API Key
              </button>
              {onChangeAiRoutingMode && (
                <button
                  type="button"
                  onClick={() => void handleRoutingChange('auto')}
                  className="px-2 py-0.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-primary)] text-[11px] font-medium"
                >
                  Switch to Auto / Local
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === 'tasks' ? (
        <>
          {/* Task Priority Filter Strip */}
          <div className="px-3 py-2 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0">
            <span className="text-[11px] text-[var(--ink-muted)] truncate">
              Repo: <span className="text-[var(--ink-primary)] font-medium">{activeProjectName}</span>
            </span>
            <select
              aria-label="Filter tasks by priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'all' | TaskPriority)}
              className="h-6 px-2 text-[11px] rounded-md bg-[var(--surface-canvas)] border border-[var(--border-hairline)] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
            >
              <option value="all">All Priorities</option>
              <option value="high">High Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="low">Low Priority</option>
            </select>
          </div>

          {/* Task Stream */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {filteredTasks.length === 0 ? (
              <div className="py-8 px-3 text-center text-xs text-[var(--ink-muted)] border border-dashed border-[var(--border-hairline)] rounded-xl">
                Describe a code change, refactor, or security remediation below to generate reviewed patches.
              </div>
            ) : (
              filteredTasks.map((task) => {
                const pendingApproval = task.approvals.find((a) => a.status === 'pending');
                const taskPriority = task.priority || 'medium';

                return (
                  <div
                    key={task.id}
                    className="apple-card overflow-hidden"
                  >
                    <div className="px-3.5 py-2.5 border-b border-[var(--border-hairline)]">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-xs font-semibold text-[var(--ink-primary)] leading-snug">
                          {task.title}
                        </div>
                        <span
                          className={`text-[10px] font-mono font-semibold uppercase shrink-0 ${PRIORITY_TONE[taskPriority]}`}
                        >
                          {taskPriority}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] font-mono text-[var(--ink-muted)]">
                        <span>{task.status.replace('_', ' ')}</span>
                        <span>·</span>
                        <span
                          title={
                            task.executionMode === 'direct' && task.status === 'awaiting_approval'
                              ? 'Workspace permission policy requires approval before applying multi-file edits'
                              : undefined
                          }
                        >
                          {task.executionMode === 'approval'
                            ? 'Approval Gate'
                            : task.status === 'awaiting_approval'
                            ? 'Direct (Policy Gate)'
                            : 'Direct Apply'}
                        </span>
                        <span>·</span>
                        <span className="tabular-nums">${task.actualCostUsd.toFixed(4)}</span>
                      </div>
                    </div>

                    {/* Steps Summary */}
                    {task.steps.length > 0 && (
                      <div className="px-3 py-2 space-y-1 border-b border-[var(--border-hairline)] bg-[var(--surface-canvas)]">
                        {task.steps.map((step) => (
                          <div key={step.id} className="flex items-center justify-between gap-2 text-[11px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {step.status === 'completed' ? (
                                <CheckCircle2 className="w-3 h-3 text-[var(--status-success)] shrink-0" />
                              ) : step.status === 'failed' ? (
                                <XCircle className="w-3 h-3 text-[var(--status-danger)] shrink-0" />
                              ) : (
                                <Clock className="w-3 h-3 text-[var(--status-warning)] shrink-0" />
                              )}
                              <span className="text-[var(--ink-secondary)] truncate">{step.action}</span>
                            </div>
                            <span className="font-mono text-[10px] text-[var(--ink-muted)] shrink-0">
                              {step.agentType}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Proposed / Applied File Patches */}
                    {task.changes.length > 0 && (
                      <div className="px-3 py-2 space-y-1 border-b border-[var(--border-hairline)]">
                        {task.changes.map((chg) => {
                          const stats = computeDiffStats(chg.diffText || '');
                          return (
                            <button
                              key={chg.id}
                              type="button"
                              onClick={() => onOpenDiff(chg)}
                              className="w-full px-2 py-1 rounded-[3px] bg-[var(--surface-canvas)] hover:bg-[var(--surface-hover)] border border-[var(--border-hairline)] flex items-center justify-between gap-2 text-[11px] transition-colors"
                            >
                              <span className="inline-flex items-center gap-1.5 font-mono text-[var(--ink-primary)] truncate">
                                <FileDiff className="w-3 h-3 text-[var(--accent-primary)] shrink-0" />
                                {chg.filePath}
                              </span>
                              <span className="inline-flex items-center gap-1.5 text-[10px] font-mono shrink-0">
                                {(stats.added > 0 || stats.removed > 0) && (
                                  <span className="inline-flex items-center gap-1">
                                    <span className="text-[var(--status-success)]">+{stats.added}</span>
                                    <span className="text-[var(--status-danger)]">-{stats.removed}</span>
                                  </span>
                                )}
                                <span className="text-[var(--ink-muted)]">{chg.status}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Approval Checkpoint */}
                    {pendingApproval && (
                      <div className="px-3 py-2.5 bg-[var(--surface-subtle)] border-b border-[var(--border-hairline)] space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                          <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                          {pendingApproval.title}
                        </div>
                        <p className="text-[11px] text-[var(--ink-secondary)] leading-relaxed">
                          {pendingApproval.summary}
                        </p>
                        <div className="flex items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            disabled={actionBusyId !== null}
                            onClick={() => handleApproval(pendingApproval.id, 'approve')}
                            className="flex-1 h-7 px-2.5 text-xs font-medium rounded-[3px] bg-[var(--accent-primary)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-40"
                          >
                            {actionBusyId === pendingApproval.id ? 'Applying...' : 'Approve & Apply'}
                          </button>
                          <button
                            type="button"
                            disabled={actionBusyId !== null}
                            onClick={() => handleApproval(pendingApproval.id, 'reject')}
                            className="h-7 px-2.5 text-xs font-medium rounded-[3px] border border-[var(--border-strong)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Final Report / Error Details / Rollback Actions */}
                    {task.status === 'failed' && task.errorMessage && (
                      <div className="px-3 py-2 border-b border-[var(--border-hairline)] bg-[var(--status-danger)]/10 text-[11px] text-[var(--status-danger)] break-words leading-relaxed">
                        {task.errorMessage}
                      </div>
                    )}
                    {task.status === 'completed' && task.changes.length === 0 && task.finalReport && (
                      <div className="px-3 py-2 border-b border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-[11px] text-[var(--ink-secondary)] space-y-1">
                        <div className="font-medium text-[var(--ink-primary)] break-words">
                          {task.finalReport.summary}
                        </div>
                        {task.finalReport.rootCauses.length > 0 && (
                          <ul className="list-disc pl-4 space-y-0.5">
                            {task.finalReport.rootCauses.slice(0, 4).map((rc, i) => (
                              <li key={i} className="break-words">{rc}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                    <div className="px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-[var(--ink-secondary)] truncate">
                        {task.finalReport?.summary || (task.status === 'failed' ? 'Failed' : 'Ready')}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {task.rollbackSnapshot && !task.rollbackSnapshot.restored && (
                          <button
                            type="button"
                            disabled={actionBusyId !== null}
                            onClick={async () => {
                              setActionBusyId(task.id);
                              try {
                                await onRollbackTask(task.id);
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'Rollback failed.');
                              } finally {
                                setActionBusyId(null);
                              }
                            }}
                            className="h-6 px-2 rounded-[3px] border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Rollback
                          </button>
                        )}
                        {['planning', 'running', 'awaiting_approval'].includes(task.status) && (
                          <button
                            type="button"
                            disabled={actionBusyId !== null}
                            onClick={async () => {
                              setActionBusyId(task.id);
                              setError(null);
                              try {
                                await onCancelTask(task.id);
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'Unable to cancel task.');
                              } finally {
                                setActionBusyId(null);
                              }
                            }}
                            className="h-6 px-2 rounded-[3px] border border-[var(--border-hairline)] text-[var(--ink-muted)] hover:text-[var(--status-danger)]"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Task Composer */}
          <form
            onSubmit={handleTaskSubmit}
            className="p-3 border-t border-[var(--border-hairline)] bg-[var(--surface-elevated)] space-y-2 shrink-0"
          >
            <textarea
              value={taskPrompt}
              onChange={(e) => setTaskPrompt(e.target.value)}
              rows={3}
              placeholder="Describe a code patch, bug fix, or security hardening task..."
              className="w-full p-2.5 text-xs rounded-[4px] bg-[var(--surface-canvas)] border border-[var(--border-hairline)] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] resize-none focus:outline-none focus:border-[var(--accent-primary)]"
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Task priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className="h-7 px-2 text-[11px] rounded-[3px] bg-[var(--surface-canvas)] border border-[var(--border-hairline)] text-[var(--ink-primary)] focus:outline-none"
                >
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
                <select
                  aria-label="Execution policy"
                  value={executionMode}
                  onChange={(e) => setExecutionMode(e.target.value as 'approval' | 'direct')}
                  className="h-7 px-2 text-[11px] rounded-[3px] bg-[var(--surface-canvas)] border border-[var(--border-hairline)] text-[var(--ink-primary)] focus:outline-none"
                >
                  <option value="approval">Approval Gate</option>
                  <option value="direct">Direct Apply</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={submitting || !taskPrompt.trim()}
                className="h-7 px-3 text-xs font-medium rounded-[3px] bg-[var(--accent-primary)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-40 inline-flex items-center gap-1.5"
              >
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3 h-3" />}
                Run Task
              </button>
            </div>
          </form>
        </>
      ) : (
        <>
          {/* Ask Repo Chat Thread */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {safeChat.length === 0 ? (
              <div className="py-6 px-3 space-y-3">
                <div className="text-center space-y-1">
                  <div className="w-8 h-8 mx-auto rounded-xl liquid-hero flex items-center justify-center">
                    <Sparkles className="w-4 h-4 text-[var(--accent-primary)]" />
                  </div>
                  <div className="text-xs font-semibold text-[var(--ink-primary)]">
                    DevMind AI Copilot
                  </div>
                  <p className="text-[11px] text-[var(--ink-muted)] max-w-xs mx-auto">
                    Ask questions about {activeProjectName}, refactor code, find vulnerabilities, or generate tests.
                  </p>
                </div>

                <div className="space-y-1.5 pt-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)] block">
                    Quick Suggestions
                  </span>
                  <div className="grid grid-cols-1 gap-1.5">
                    {QUICK_PROMPTS.map((qp, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setChatInput(qp.prompt);
                        }}
                        className="w-full text-left p-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)] hover:border-[var(--accent-primary)] text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-all flex items-center gap-2 group"
                      >
                        <span className="text-sm shrink-0">{qp.icon}</span>
                        <span className="flex-1 font-medium truncate">{qp.text}</span>
                        <Send className="w-3 h-3 text-[var(--ink-muted)] group-hover:text-[var(--accent-primary)] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <>
                {safeChat.map((msg) => {
                  const provMeta = msg.provenance ? PROVENANCE_LABEL[msg.provenance] : null;
                  return (
                    <div
                      key={msg.id}
                      className={`p-3 rounded-[4px] border text-xs leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)]/30 text-[var(--ink-primary)] ml-4'
                          : 'bg-[var(--surface-elevated)] border-[var(--border-hairline)] text-[var(--ink-primary)] mr-2'
                      }`}
                    >
                      <div className="text-[10px] font-mono uppercase text-[var(--ink-muted)] mb-1 flex items-center justify-between gap-2">
                        <span className="truncate">
                          {msg.role === 'user' ? session.displayName : msg.modelUsed || 'Workspace Assistant'}
                        </span>
                        <span className="inline-flex items-center gap-2 shrink-0">
                          {msg.role === 'assistant' && provMeta && (
                            <span className={`font-semibold ${provMeta.tone}`}>
                              {provMeta.text}
                            </span>
                          )}
                          {msg.tokensUsed ? <span className="tabular-nums">{msg.tokensUsed} tok</span> : null}
                          {msg.role === 'assistant' && (
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(msg.content);
                                  setCopiedMsgId(msg.id);
                                  window.setTimeout(() => setCopiedMsgId(null), 1400);
                                } catch {
                                  // ignore clipboard failure
                                }
                              }}
                              title="Copy response"
                              className="p-0.5 rounded text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                            >
                              {copiedMsgId === msg.id ? (
                                <Check className="w-3 h-3 text-[var(--status-success)]" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          )}
                        </span>
                      </div>
                      {msg.role === 'assistant' ? (
                        <ChatMarkdown content={msg.content} />
                      ) : (
                        <div className="whitespace-pre-wrap">{msg.content}</div>
                      )}
                      {msg.citations && msg.citations.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-[var(--border-hairline)] flex flex-wrap gap-1.5">
                          {msg.citations.map((cit, i) => (
                            <button
                              key={`${cit.filePath}:${cit.startLine}:${i}`}
                              type="button"
                              onClick={() => onOpenCitation(cit)}
                              className="px-2 py-0.5 text-[11px] font-mono rounded-[3px] border border-[var(--border-hairline)] bg-[var(--surface-canvas)] text-[var(--accent-primary)] hover:border-[var(--accent-primary)]"
                            >
                              {cit.filePath}:{cit.startLine}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                {streamingReply && (
                  <div className="p-3 rounded-[4px] border bg-[var(--surface-elevated)] border-[var(--accent-primary)]/35 text-[var(--ink-primary)] mr-2 text-xs leading-relaxed">
                    <div className="text-[10px] font-mono uppercase text-[var(--ink-muted)] mb-1 flex items-center justify-between gap-2">
                      <span className="truncate">{streamingReply.modelUsed}</span>
                      <span className={`font-semibold ${PROVENANCE_LABEL[streamingReply.provenance].tone}`}>
                        {PROVENANCE_LABEL[streamingReply.provenance].text} · Streaming
                      </span>
                    </div>
                    <ChatMarkdown content={streamingReply.content || '...'} />
                  </div>
                )}
                <div ref={chatEndRef} />
              </>
            )}
          </div>

          <form
            onSubmit={handleChatSubmit}
            className="p-3 border-t border-[var(--border-hairline)] bg-[var(--surface-elevated)] flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask about this repository..."
              className="flex-1 h-8 px-2.5 text-xs rounded-[4px] bg-[var(--surface-canvas)] border border-[var(--border-hairline)] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
            <button
              type="submit"
              disabled={submitting || !chatInput.trim()}
              className="h-8 px-3 text-xs font-medium rounded-[4px] bg-[var(--accent-primary)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-40 inline-flex items-center gap-1"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            </button>
          </form>
        </>
      )}
    </aside>
  );
};
