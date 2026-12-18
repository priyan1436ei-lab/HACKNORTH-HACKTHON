// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Bug,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  FileCode2,
  HardDrive,
  Info,
  Laptop,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Terminal,
  Wand2,
  Wrench,
} from 'lucide-react';
import { matchDebugGuides } from '../services/runtimeDebugGuides';
import { devmindApi } from '../services/api';
import {
  BUG_KNOWLEDGE_DATASET,
  BugKnowledgeEntry,
  CodeBugRecommendation,
  analyzeProjectBugs,
} from '../services/bugRecommendationEngine';
import type {
  AgentTask,
  CodeCitation,
  DebugAnalysis,
  ExtensionDiagnostic,
  LaptopHardwareProfile,
  Project,
  ProjectBugAuditReport,
  PublicUserSession,
  SecurityFinding,
} from '../types/devmind';

interface DebuggingCenterViewProps {
  project?: Project | null;
  tasks: AgentTask[];
  analyses: DebugAnalysis[];
  diagnostics: ExtensionDiagnostic[];
  securityFindings: SecurityFinding[];
  onAnalyzeError: (errorLog: string) => Promise<void>;
  onFixWithAgent: (prompt: string) => Promise<void>;
  onOpenCitation: (citation: CodeCitation) => void;
  onOpenFile?: (path: string, line?: number) => void;
  onSessionUpdated?: (session: PublicUserSession) => void;
  onRunPullInTerminal?: (command: string) => void;
}

const SAMPLE_STACK_TRACE = `TypeError: Cannot read properties of null (reading 'role')
    at verifySessionToken (src/services/authService.ts:44:21)
    at requireAuthenticatedUser (src/routes/sessionRoute.ts:18:16)
    at Layer.handle [as handle_request] (node_modules/express/lib/router/layer.js:95:5)`;

export const DebuggingCenterView: React.FC<DebuggingCenterViewProps> = ({
  project,
  tasks,
  analyses,
  diagnostics,
  securityFindings,
  onAnalyzeError,
  onFixWithAgent,
  onOpenCitation,
  onOpenFile,
  onSessionUpdated,
  onRunPullInTerminal,
}) => {
  const [activeTab, setActiveTab] = useState<'laptop' | 'recommendations' | 'analyzer' | 'dataset'>('recommendations');
  const [errorLog, setErrorLog] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [datasetSearch, setDatasetSearch] = useState('');
  const [selectedBugEntry, setSelectedBugEntry] = useState<BugKnowledgeEntry>(BUG_KNOWLEDGE_DATASET[0]);
  const [laptopProfile, setLaptopProfile] = useState<LaptopHardwareProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [activatingModelId, setActivatingModelId] = useState<string | null>(null);
  const [auditReport, setAuditReport] = useState<ProjectBugAuditReport | null>(null);
  const [runningAudit, setRunningAudit] = useState(false);
  const auditReportRef = useRef<HTMLDivElement>(null);

  const loadLaptopProfile = useCallback(async () => {
    setLoadingProfile(true);
    try {
      const res = await devmindApi.getLaptopProfile();
      setLaptopProfile(res.profile);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to probe laptop LLM profile.');
    } finally {
      setLoadingProfile(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'laptop') void loadLaptopProfile();
  }, [activeTab, loadLaptopProfile]);

  useEffect(() => {
    setAuditReport(null);
  }, [project?.id]);

  const handleActivateModel = async (modelId: string) => {
    setActivatingModelId(modelId);
    setErrorMessage(null);
    try {
      const res = await devmindApi.activateLaptopModel(modelId, laptopProfile?.ollamaHost);
      setLaptopProfile(res.profile);
      onSessionUpdated?.(res.session);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to activate local laptop model.');
    } finally {
      setActivatingModelId(null);
    }
  };

  const handleRunFullBugAudit = async () => {
    if (!project || runningAudit) return;
    setRunningAudit(true);
    setErrorMessage(null);
    try {
      const res = await devmindApi.runProjectBugAudit(project.id);
      setAuditReport(res.report);
      window.setTimeout(() => {
        auditReportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Project bug audit failed.');
    } finally {
      setRunningAudit(false);
    }
  };

  const handleExportAuditMarkdown = () => {
    if (!auditReport) return;
    const lines = [
      `# DevMind Studio — Laptop AI Bug & Fix Report`,
      `Workspace: ${project?.name || auditReport.projectId}`,
      `Engine: ${auditReport.modelUsed} (${auditReport.provenance})`,
      `Generated: ${auditReport.createdAt}`,
      ``,
      `## Summary`,
      auditReport.summary,
      ``,
      `## Detected Bugs & Step-by-Step Fixes (${auditReport.totalBugs})`,
      ...auditReport.bugs.flatMap((bug, idx) => [
        ``,
        `### ${idx + 1}. [${bug.severity.toUpperCase()}] ${bug.title}`,
        `- **Location**: \`${bug.filePath}:${bug.line}\``,
        `- **Category**: ${bug.category}`,
        `- **Why It Happens**: ${bug.whyItHappens}`,
        `- **How to Fix**:`,
        ...bug.howToFixSteps.map((step, sIdx) => `  ${sIdx + 1}. ${step}`),
        ...(bug.fixedCodeSnippet
          ? [``, `\`\`\`ts`, bug.fixedCodeSnippet, `\`\`\``]
          : []),
      ]),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(project?.name || 'workspace').replace(/[^a-z0-9_-]/gi, '_')}-bug-fix-report.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openFindings = securityFindings.filter((f) => f.status === 'open');

  // Live scan workspace files against our bug recommendation dataset
  const liveRecommendations = useMemo(() => {
    if (!project?.files || project.files.length === 0) return [];
    return analyzeProjectBugs(project.files);
  }, [project?.files]);

  const filteredDataset = useMemo(() => {
    const q = datasetSearch.trim().toLowerCase();
    if (!q) return BUG_KNOWLEDGE_DATASET;
    return BUG_KNOWLEDGE_DATASET.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.tag.toLowerCase().includes(q) ||
        b.description.toLowerCase().includes(q) ||
        (b.cwe && b.cwe.toLowerCase().includes(q))
    );
  }, [datasetSearch]);

  const suggestedChecks = useMemo(() => {
    const seen = new Set<string>();
    const signals = [
      ...tasks.filter(task => task.projectId === project?.id && task.status === 'failed' && task.errorMessage)
        .slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(task => ({ source: task.title, message: task.errorMessage! })),
      ...diagnostics.filter(item => item.severity !== 'info')
        .map(item => ({ source: `${item.filePath}:${item.line}`, message: item.message })),
    ];
    return signals.flatMap(signal => matchDebugGuides(signal.message)
      .filter(guide => {
        if (seen.has(guide.id)) return false;
        seen.add(guide.id);
        return true;
      }).map(guide => ({ guide, source: signal.source, message: signal.message })));
  }, [tasks, diagnostics, project?.id]);

  const handleLoadActiveProblems = () => {
    const lines: string[] = tasks.filter(task => task.projectId === project?.id && task.status === 'failed' && task.errorMessage).slice(-4).map(task => `[Failed task: ${task.title}] ${task.errorMessage}`);
    for (const f of openFindings.slice(0, 4)) {
      lines.push(`[Security ${f.cwe}] ${f.title} at ${f.filePath}:${f.line} — ${f.description}`);
    }
    for (const d of diagnostics.slice(0, 4)) {
      lines.push(`[${d.source} ${d.code}] ${d.message} at ${d.filePath}:${d.line}`);
    }
    if (lines.length === 0) {
      return;
    } else {
      setErrorLog(lines.join('\n'));
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!errorLog.trim() || analyzing) return;
    setErrorMessage(null);
    setAnalyzing(true);
    try {
      await onAnalyzeError(errorLog.trim());
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Diagnostics analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleDispatchFix = async (analysis: DebugAnalysis) => {
    setDispatchingId(analysis.id);
    setErrorMessage(null);
    try {
      await onFixWithAgent(analysis.proposedPatchPrompt);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to create patch task.');
    } finally {
      setDispatchingId(null);
    }
  };

  const handleFixRecommendation = async (rec: CodeBugRecommendation) => {
    const prompt = `Fix ${rec.title} (${rec.ruleId}) in ${rec.filePath} line ${rec.line}.\n\nFlawed line:\n\`\`\`\n${rec.snippet}\n\`\`\`\n\nExplanation:\n${rec.explanation}\n\nResolution guide:\n${rec.resolutionGuide}\n\nPlease apply the recommended safe pattern cleanly.`;
    setDispatchingId(rec.id);
    setErrorMessage(null);
    try {
      await onFixWithAgent(prompt);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to dispatch recommendation fix to AI agent.');
    } finally {
      setDispatchingId(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--surface-canvas)] p-6 space-y-6 select-text">
      {/* View Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold text-[var(--ink-primary)] tracking-tight">
              Debugging & Bug Recommendation Center
            </h1>
          </div>
          <p className="text-xs text-[var(--ink-secondary)] mt-0.5">
            Review failed tasks, investigate error logs, and open the source behind a finding.
          </p>
        </div>

        {/* Tab Controls */}
        <div className="flex flex-wrap items-center p-0.5 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-xs font-medium">
          <button
            type="button"
            onClick={() => setActiveTab('laptop')}
            className={`px-3 py-1.5 rounded-[6px] transition-colors flex items-center gap-1.5 ${
              activeTab === 'laptop'
                ? 'bg-[var(--surface-elevated)] text-[var(--accent-primary)] font-semibold shadow-xs'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Laptop className="w-3.5 h-3.5" />
            <span>Laptop AI Auditor</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('recommendations')}
            className={`px-3 py-1.5 rounded-[6px] transition-colors flex items-center gap-1.5 ${
              activeTab === 'recommendations'
                ? 'bg-[var(--surface-elevated)] text-[var(--accent-primary)] font-semibold shadow-xs'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Debug suggestions ({liveRecommendations.length + suggestedChecks.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('analyzer')}
            className={`px-3 py-1.5 rounded-[6px] transition-colors flex items-center gap-1.5 ${
              activeTab === 'analyzer'
                ? 'bg-[var(--surface-elevated)] text-[var(--accent-primary)] font-semibold shadow-xs'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Bug className="w-3.5 h-3.5" />
            <span>Stack Trace Analyzer</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('dataset')}
            className={`px-3 py-1.5 rounded-[6px] transition-colors flex items-center gap-1.5 ${
              activeTab === 'dataset'
                ? 'bg-[var(--surface-elevated)] text-[var(--accent-primary)] font-semibold shadow-xs'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Bug Knowledge Dataset ({BUG_KNOWLEDGE_DATASET.length})</span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="p-3 rounded-lg border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 text-xs text-[var(--status-danger)] flex items-center justify-between gap-2">
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="underline font-semibold shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Tab 0: Laptop LLM Setup & Full Project Bug Auditor */}
      {activeTab === 'laptop' && (
        <div className="space-y-6">
          {/* Laptop Hardware & Local LLM Status Card */}
          <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <Cpu className="w-4 h-4 text-[var(--accent-primary)]" />
                  <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                    Laptop Local LLM & Offline Bug Auditor
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10.5px] font-mono font-semibold ${
                      laptopProfile?.ollamaAvailable
                        ? 'bg-[var(--status-success)]/15 text-[var(--status-success)]'
                        : 'bg-[var(--status-warning)]/15 text-[var(--status-warning)]'
                    }`}
                  >
                    {laptopProfile?.ollamaAvailable
                      ? `Local Ollama Active (${laptopProfile.activeLocalModel})`
                      : 'Built-in Laptop AST Engine Ready (Ollama Optional)'}
                  </span>
                </div>
                <p className="text-xs text-[var(--ink-secondary)] max-w-2xl">
                  Automatically adapts to your laptop&apos;s RAM & CPU so you can run a compact local LLM cleanly or scan supported code patterns offline without needing cloud keys.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadLaptopProfile()}
                  disabled={loadingProfile}
                  className="h-8 px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-canvas)] text-xs font-medium text-[var(--ink-primary)] inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingProfile ? 'animate-spin' : ''}`} />
                  <span>Refresh Hardware</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleRunFullBugAudit()}
                  disabled={!project || runningAudit}
                  className="h-8 px-3.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs"
                >
                  {runningAudit ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>{runningAudit ? 'Auditing Workspace...' : 'Run Full Bug & Fix Report'}</span>
                </button>
              </div>
            </div>

            {laptopProfile && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)]">
                    <div className="text-[var(--ink-muted)] text-[10.5px] uppercase tracking-wider font-semibold">
                      Laptop RAM
                    </div>
                    <div className="text-[var(--ink-primary)] font-mono font-semibold mt-0.5 flex items-center gap-1.5">
                      <HardDrive className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                      <span>{laptopProfile.totalMemoryGb} GB ({laptopProfile.freeMemoryGb} GB free)</span>
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)]">
                    <div className="text-[var(--ink-muted)] text-[10.5px] uppercase tracking-wider font-semibold">
                      CPU & Arch
                    </div>
                    <div className="text-[var(--ink-primary)] font-mono font-semibold mt-0.5">
                      {laptopProfile.cpuCores} cores · {laptopProfile.platform}/{laptopProfile.arch}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)]">
                    <div className="text-[var(--ink-muted)] text-[10.5px] uppercase tracking-wider font-semibold">
                      Hardware Tier
                    </div>
                    <div className="text-[var(--ink-primary)] font-medium mt-0.5">
                      {laptopProfile.tierLabel}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)]">
                    <div className="text-[var(--ink-muted)] text-[10.5px] uppercase tracking-wider font-semibold">
                      Ollama Endpoint
                    </div>
                    <div className="text-[var(--ink-primary)] font-mono text-[11px] truncate mt-0.5">
                      {laptopProfile.ollamaHost}
                    </div>
                  </div>
                </div>

                {/* Lightweight Laptop Models */}
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    Recommended Lightweight Laptop Models (Ollama)
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {laptopProfile.recommendations.map((rec) => {
                      const isActive = laptopProfile.activeLocalModel === rec.id;
                      return (
                        <div
                          key={rec.id}
                          className={`p-3.5 rounded-lg border transition-colors flex flex-col justify-between gap-3 ${
                            rec.recommendedForHost
                              ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-soft)]/30'
                              : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)]'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="font-semibold text-xs text-[var(--ink-primary)]">
                                {rec.label}
                              </span>
                              <div className="flex items-center gap-1.5">
                                {rec.recommendedForHost && (
                                  <span className="px-1.5 py-0.5 rounded bg-[var(--accent-primary)] text-white text-[9.5px] font-semibold">
                                    Best Fit
                                  </span>
                                )}
                                {rec.installed && (
                                  <span className="px-1.5 py-0.5 rounded bg-[var(--status-success)]/15 text-[var(--status-success)] text-[9.5px] font-semibold">
                                    Installed
                                  </span>
                                )}
                                <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                                  {rec.sizeLabel} · {rec.ramRequiredGb} GB+ RAM
                                </span>
                              </div>
                            </div>
                            <p className="text-[11.5px] text-[var(--ink-secondary)]">
                              {rec.bestFor}
                            </p>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-hairline)]/60">
                            <code className="text-[10.5px] font-mono text-[var(--ink-muted)] truncate">
                              {rec.pullCommand}
                            </code>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {onRunPullInTerminal && (
                                <button
                                  type="button"
                                  onClick={() => onRunPullInTerminal(rec.pullCommand)}
                                  className="h-7 px-2.5 rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] hover:border-[var(--accent-primary)] text-[11px] font-medium text-[var(--ink-primary)] inline-flex items-center gap-1"
                                  title="Open VS Code Terminal with pull command"
                                >
                                  <Terminal className="w-3 h-3" />
                                  <span>Pull</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={activatingModelId !== null || isActive}
                                onClick={() => void handleActivateModel(rec.id)}
                                className={`h-7 px-2.5 rounded text-[11px] font-semibold inline-flex items-center gap-1 ${
                                  isActive
                                    ? 'bg-[var(--status-success)]/15 text-[var(--status-success)] cursor-default'
                                    : 'bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50'
                                }`}
                              >
                                {activatingModelId === rec.id && (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                )}
                                <span>{isActive ? 'Active' : 'Use Model'}</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Generated Bug & Fix Report */}
          {auditReport ? (
            <div ref={auditReportRef} className="space-y-4">
              <div className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                      Bug &amp; Fix Report ({auditReport.totalBugs} issue{auditReport.totalBugs === 1 ? '' : 's'})
                    </h3>
                    <span className="px-2 py-0.5 rounded bg-[var(--surface-subtle)] border border-[var(--border-hairline)] font-mono text-[10.5px] text-[var(--ink-secondary)]">
                      {auditReport.modelUsed} · {auditReport.provenance}
                    </span>
                    {auditReport.tokensUsed > 0 && (
                      <span className="font-mono text-[10.5px] text-[var(--ink-muted)]">
                        {auditReport.tokensUsed} tokens
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)]">{auditReport.summary}</p>
                  <div className="flex items-center gap-2 pt-1 text-[10.5px] font-mono">
                    <span className="px-1.5 py-0.5 rounded bg-[var(--status-danger)]/15 text-[var(--status-danger)]">
                      Critical: {auditReport.countsBySeverity.critical}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[var(--status-warning)]/15 text-[var(--status-warning)]">
                      High: {auditReport.countsBySeverity.high}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                      Medium: {auditReport.countsBySeverity.medium}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] text-[var(--ink-muted)]">
                      Low: {auditReport.countsBySeverity.low}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleExportAuditMarkdown}
                  className="h-8 px-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] hover:bg-[var(--surface-canvas)] text-xs font-medium text-[var(--ink-primary)] inline-flex items-center gap-1.5 shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Report (.md)</span>
                </button>
              </div>

              {auditReport.bugs.length === 0 ? (
                <div className="p-8 text-center border border-dashed border-[var(--border-hairline)] rounded-xl bg-[var(--surface-subtle)] space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-[var(--status-success)] mx-auto" />
                  <p className="text-sm font-semibold text-[var(--ink-primary)]">
                    No Confirmed Bugs Reported
                  </p>
                  <p className="text-xs text-[var(--ink-secondary)] max-w-md mx-auto">
                    This audit found no matching issues. Run your project tests and reproduce the failing workflow to check behavior that static rules cannot verify.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {auditReport.bugs.map((bug) => (
                    <div
                      key={bug.id}
                      className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] overflow-hidden shadow-xs"
                    >
                      <div className="p-4 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] flex items-start justify-between gap-4">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                                bug.severity === 'critical'
                                  ? 'bg-[var(--status-danger)]/15 text-[var(--status-danger)]'
                                  : bug.severity === 'high'
                                  ? 'bg-[var(--status-warning)]/15 text-[var(--status-warning)]'
                                  : 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                              }`}
                            >
                              {bug.severity}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-[var(--surface-canvas)] border border-[var(--border-hairline)] text-[10.5px] font-mono text-[var(--ink-muted)]">
                              {bug.category}
                            </span>
                            <h4 className="text-sm font-semibold text-[var(--ink-primary)]">
                              {bug.title}
                            </h4>
                          </div>
                          {onOpenFile ? (
                            <button
                              type="button"
                              onClick={() => onOpenFile(bug.filePath, bug.line)}
                              className="text-xs font-mono text-[var(--accent-primary)] hover:underline inline-flex items-center gap-1"
                            >
                              <FileCode2 className="w-3.5 h-3.5" />
                              <span>{bug.filePath}:{bug.line}</span>
                            </button>
                          ) : (
                            <span className="text-xs font-mono text-[var(--accent-primary)]">
                              {bug.filePath}:{bug.line}
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={dispatchingId !== null}
                          onClick={async () => {
                            setDispatchingId(bug.id);
                            setErrorMessage(null);
                            try {
                              await onFixWithAgent(bug.fixPrompt);
                            } catch (err) {
                              setErrorMessage(
                                err instanceof Error ? err.message : 'Failed to dispatch fix to AI agent.'
                              );
                            } finally {
                              setDispatchingId(null);
                            }
                          }}
                          className="h-8 px-3.5 text-xs font-semibold rounded-lg bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-40 inline-flex items-center gap-1.5 shrink-0 transition-colors shadow-xs"
                        >
                          {dispatchingId === bug.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Wand2 className="w-3.5 h-3.5" />
                          )}
                          <span>Fix with Agent</span>
                        </button>
                      </div>

                      <div className="p-4 space-y-3 text-xs">
                        <div>
                          <div className="font-semibold text-[var(--ink-secondary)] mb-1">
                            Why It Happens
                          </div>
                          <p className="text-[var(--ink-primary)] leading-relaxed">
                            {bug.whyItHappens}
                          </p>
                        </div>

                        <div>
                          <div className="font-semibold text-[var(--status-success)] mb-1">
                            How to Fix (Step-by-Step)
                          </div>
                          <ol className="list-decimal list-inside space-y-1 text-[var(--ink-primary)]">
                            {bug.howToFixSteps.map((step, sIdx) => (
                              <li key={sIdx} className="leading-relaxed">
                                {step}
                              </li>
                            ))}
                          </ol>
                        </div>

                        {(bug.beforeSnippet || bug.fixedCodeSnippet) && (
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-1">
                            {bug.beforeSnippet && (
                              <div>
                                <span className="text-[10.5px] font-semibold text-[var(--status-danger)] block mb-1">
                                  Problematic Code
                                </span>
                                <pre className="p-2.5 rounded-lg bg-[var(--surface-canvas)] border border-[var(--status-danger)]/30 font-mono text-[11px] text-[var(--status-danger)] overflow-x-auto">
                                  {bug.beforeSnippet}
                                </pre>
                              </div>
                            )}
                            {bug.fixedCodeSnippet && (
                              <div>
                                <span className="text-[10.5px] font-semibold text-[var(--status-success)] block mb-1">
                                  Suggested Fix Code
                                </span>
                                <pre className="p-2.5 rounded-lg bg-[var(--surface-canvas)] border border-[var(--status-success)]/30 font-mono text-[11px] text-[var(--status-success)] overflow-x-auto">
                                  {bug.fixedCodeSnippet}
                                </pre>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="p-8 text-center border border-dashed border-[var(--border-hairline)] rounded-xl bg-[var(--surface-subtle)] space-y-2">
              <Laptop className="w-8 h-8 text-[var(--accent-primary)] mx-auto" />
              <p className="text-sm font-semibold text-[var(--ink-primary)]">
                Ready to Audit {project?.name || 'Active Workspace'}
              </p>
              <p className="text-xs text-[var(--ink-secondary)] max-w-lg mx-auto">
                Click <strong>Run Full Bug &amp; Fix Report</strong> above to scan all repository files with your active Laptop LLM (or built-in offline engine) and generate step-by-step fix instructions.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Tab 1: Live Code Recommendations */}
      {activeTab === 'recommendations' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Suggested checks ({liveRecommendations.length + suggestedChecks.length})
            </span>
            <span className="text-xs text-[var(--ink-secondary)] font-mono">
              Workspace: {project?.name || 'Active Project'}
            </span>
          </div>

          <p className="text-xs text-[var(--ink-secondary)]">Suggestions combine observed failures and source-pattern checks. Pattern matches are candidates to review, not confirmed defects.</p>
          {suggestedChecks.map(({ guide, source, message }) => (
            <section key={guide.id} className="p-4 space-y-1 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)]">
              <p className="text-xs text-[var(--ink-muted)]">Observed in: {source}</p>
              <pre className="text-xs whitespace-pre-wrap break-words max-h-24 overflow-auto rounded bg-[var(--surface-canvas)] p-2">{message}</pre>
              <h3 className="text-sm font-semibold">{guide.title}</h3>
              <p className="text-xs text-[var(--ink-secondary)]">{guide.action}</p>
              <p className="text-xs text-[var(--ink-secondary)]"><strong>Verify</strong> · {guide.verify}</p>
              <button type="button" onClick={() => { setErrorLog(message); setActiveTab('analyzer'); }} className="mt-2 px-3 py-1.5 rounded border border-[var(--border-strong)] text-xs text-[var(--accent-primary)]">Investigate this error</button>
            </section>
          ))}
          {liveRecommendations.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-[var(--border-hairline)] rounded-xl bg-[var(--surface-subtle)] space-y-2">
              <CheckCircle2 className="w-8 h-8 text-[var(--status-success)] mx-auto" />
              <p className="text-sm font-semibold text-[var(--ink-primary)]">No source-pattern matches</p>
              <p className="text-xs text-[var(--ink-secondary)] max-w-md mx-auto">
                Paste a runtime error in the Stack Trace Analyzer to see matching checks.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {liveRecommendations.map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] overflow-hidden shadow-xs"
                >
                  <div className="p-4 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                            rec.severity === 'critical'
                              ? 'bg-[var(--status-danger)]/15 text-[var(--status-danger)]'
                              : rec.severity === 'high'
                              ? 'bg-[var(--status-warning)]/15 text-[var(--status-warning)]'
                              : 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                          }`}
                        >
                          {rec.severity}
                        </span>
                        <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                          {rec.title}
                        </h3>
                        <span className="font-mono text-xs text-[var(--ink-muted)]">
                          {rec.ruleId}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-xs font-mono text-[var(--accent-primary)]">
                        {onOpenFile ? (
                          <button type="button" className="underline" onClick={() => onOpenFile(rec.filePath, rec.line)}>
                            {rec.filePath}:{rec.line}
                          </button>
                        ) : <span>{rec.filePath}:{rec.line}</span>}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={dispatchingId !== null}
                      onClick={() => handleFixRecommendation(rec)}
                      className="h-8 px-3.5 text-xs font-semibold rounded-lg bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-40 inline-flex items-center gap-1.5 shrink-0 transition-colors shadow-xs"
                    >
                      {dispatchingId === rec.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5" />
                      )}
                      <span>Fix with AI Agent</span>
                    </button>
                  </div>

                  <div className="p-4 space-y-3.5 text-xs">
                    {/* Flawed Snippet */}
                    <div>
                      <span className="text-[10.5px] uppercase font-semibold text-[var(--ink-muted)] block mb-1">
                        Detected Flawed Line:
                      </span>
                      <pre className="p-2.5 rounded-lg bg-[var(--surface-canvas)] border border-[var(--border-hairline)] font-mono text-[11px] text-[var(--status-danger)] overflow-x-auto">
                        {rec.snippet}
                      </pre>
                    </div>

                    {/* Why is it bad */}
                    <div className="p-3 rounded-lg border border-[var(--status-danger)]/20 bg-[var(--status-danger)]/5">
                      <div className="font-semibold text-[var(--status-danger)] mb-1 flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>Why this pattern deserves review:</span>
                      </div>
                      <p className="text-[var(--ink-primary)] leading-relaxed">
                        {rec.explanation}
                      </p>
                    </div>

                    {/* How to resolve */}
                    <div className="p-3 rounded-lg border border-[var(--status-success)]/20 bg-[var(--status-success)]/5">
                      <div className="font-semibold text-[var(--status-success)] mb-1 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Recommended Resolution:</span>
                      </div>
                      <p className="text-[var(--ink-primary)] leading-relaxed">
                        {rec.resolutionGuide}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Runtime Exception & Stack Trace Analyzer */}
      {activeTab === 'analyzer' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Stack Trace & Error Log Parser
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!openFindings.length && !diagnostics.length && !tasks.some(task => task.projectId === project?.id && task.status === 'failed' && task.errorMessage)}
                onClick={handleLoadActiveProblems}
                className="h-7 px-2.5 text-xs font-medium rounded border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <AlertTriangle className="w-3 h-3 text-[var(--status-warning)] shrink-0" />
                Active Diagnostics ({openFindings.length + diagnostics.length})
              </button>
              <button
                type="button"
                onClick={() => setErrorLog(SAMPLE_STACK_TRACE)}
                className="h-7 px-2.5 text-xs font-medium rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] whitespace-nowrap shrink-0"
              >
                Sample Stack Trace
              </button>
            </div>
          </div>

          <form
            onSubmit={handleAnalyze}
            className="border border-[var(--border-hairline)] rounded-xl bg-[var(--surface-elevated)] p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <label htmlFor="debug-trace-input" className="text-xs font-semibold text-[var(--ink-primary)]">
                Paste Error Trace or Diagnostic Output
              </label>
              <span className="text-[11px] font-mono text-[var(--ink-muted)]">
                Remove credentials before submitting
              </span>
            </div>

            <textarea
              id="debug-trace-input"
              value={errorLog}
              onChange={(e) => setErrorLog(e.target.value)}
              rows={5}
              placeholder="Paste a Node.js/TypeScript stack trace, HTTP 500 error log, or diagnostic output..."
              className="w-full p-3 text-xs font-mono rounded-lg bg-[var(--surface-canvas)] border border-[var(--border-hairline)] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] resize-y"
            />

            {errorMessage && (
              <div
                role="alert"
                className="flex items-start justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 text-xs text-[var(--status-danger)]"
              >
                <span className="leading-relaxed break-words">{errorMessage}</span>
                <button
                  type="button"
                  onClick={() => setErrorMessage(null)}
                  className="shrink-0 text-[11px] font-medium underline hover:opacity-80"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div className="flex items-center justify-end">
              <button
                type="submit"
                disabled={analyzing || !errorLog.trim()}
                className="h-8 px-4 text-xs font-semibold rounded-lg bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-40 inline-flex items-center gap-1.5"
              >
                {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                Analyze Root Cause
              </button>
            </div>
          </form>

          {matchDebugGuides(errorLog).map(guide => (
            <section key={guide.id} className="rounded-xl border border-[var(--border-hairline)] p-4 space-y-1">
              <h3 className="text-sm font-semibold">{guide.title}</h3>
              <p className="text-xs">{guide.action}</p>
              <p className="text-xs text-[var(--ink-secondary)]"><strong>Verify</strong> · {guide.verify}</p>
            </section>
          ))}

          {/* Historical analyses */}
          <div className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Analysis History ({analyses.length})
            </h2>

            {analyses.length === 0 ? (
              <div className="p-8 text-center border border-dashed border-[var(--border-hairline)] rounded-xl text-xs text-[var(--ink-muted)]">
                No diagnostic analyses recorded for this repository yet.
              </div>
            ) : (
              <div className="space-y-3">
                {analyses.map((analysis) => (
                  <div
                    key={analysis.id}
                    className="border border-[var(--border-hairline)] rounded-xl bg-[var(--surface-elevated)] overflow-hidden"
                  >
                    <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Bug className="w-4 h-4 text-[var(--status-danger)] shrink-0" />
                          <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                            {analysis.rootCause}
                          </h3>
                        </div>
                        <div className="mt-1 text-[11px] font-mono text-[var(--ink-muted)]">
                          Confidence: {analysis.confidence.toUpperCase()} · Model: {analysis.modelUsed}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={dispatchingId !== null}
                        onClick={() => handleDispatchFix(analysis)}
                        className="h-8 px-3 text-xs font-medium rounded-lg bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-40 inline-flex items-center gap-1.5 shrink-0"
                      >
                        {dispatchingId === analysis.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Wrench className="w-3.5 h-3.5" />
                        )}
                        <span>Dispatch Fix</span>
                      </button>
                    </div>

                    <div className="p-4 space-y-3 text-xs">
                      <div>
                        <span className="font-semibold text-[var(--ink-secondary)] block mb-1">
                          Reasoning & Mechanism:
                        </span>
                        <p className="text-[var(--ink-primary)] leading-relaxed">
                          {analysis.explanation}
                        </p>
                      </div>

                      {analysis.affectedFiles && analysis.affectedFiles.length > 0 && (
                        <div>
                          <span className="font-semibold text-[var(--ink-secondary)] block mb-1">
                            Source Citations:
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {analysis.affectedFiles.map((cite: CodeCitation, i: number) => (
                              <button
                                key={i}
                                type="button"
                                onClick={() => onOpenCitation(cite)}
                                className="px-2 py-1 rounded bg-[var(--surface-subtle)] border border-[var(--border-hairline)] hover:border-[var(--accent-primary)] font-mono text-[11px] text-[var(--accent-primary)] flex items-center gap-1"
                              >
                                <FileCode2 className="w-3 h-3" />
                                <span>{cite.filePath}:{cite.startLine}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Bug Knowledge Dataset */}
      {activeTab === 'dataset' && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 min-h-[500px]">
          {/* Left: List of Dataset Entries */}
          <div className="md:col-span-4 border border-[var(--border-hairline)] rounded-xl bg-[var(--surface-elevated)] flex flex-col overflow-hidden">
            <div className="p-3 border-b border-[var(--border-hairline)]">
              <input
                type="text"
                value={datasetSearch}
                onChange={(e) => setDatasetSearch(e.target.value)}
                placeholder="Search bug rules, CWEs, patterns..."
                className="w-full h-8 px-2.5 text-xs rounded-lg bg-[var(--surface-canvas)] border border-[var(--border-hairline)] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)]">
              {filteredDataset.map((entry) => {
                const isSelected = selectedBugEntry.id === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setSelectedBugEntry(entry)}
                    className={`w-full text-left p-3 transition-colors ${
                      isSelected
                        ? 'bg-[var(--accent-soft)] border-l-2 border-l-[var(--accent-primary)]'
                        : 'hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 mb-1">
                      <span className="font-mono text-[10px] font-bold uppercase text-[var(--accent-primary)]">
                        {entry.cwe || entry.id}
                      </span>
                      <span
                        className={`text-[9px] uppercase px-1.5 py-0.5 rounded font-mono font-semibold ${
                          entry.severity === 'critical'
                            ? 'bg-[var(--status-danger)]/15 text-[var(--status-danger)]'
                            : 'bg-[var(--status-warning)]/15 text-[var(--status-warning)]'
                        }`}
                      >
                        {entry.severity}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-[var(--ink-primary)] line-clamp-1">
                      {entry.title}
                    </div>
                    <p className="text-[11px] text-[var(--ink-secondary)] line-clamp-2 mt-0.5">
                      {entry.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Detailed Guide & Code Comparison */}
          <div className="md:col-span-8 border border-[var(--border-hairline)] rounded-xl bg-[var(--surface-elevated)] p-5 space-y-4 overflow-y-auto">
            <div className="flex items-center justify-between gap-4 border-b border-[var(--border-hairline)] pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[var(--accent-primary)]">
                    {selectedBugEntry.cwe} · {selectedBugEntry.id}
                  </span>
                  <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-[var(--status-danger)]/15 text-[var(--status-danger)] font-mono font-semibold">
                    {selectedBugEntry.severity}
                  </span>
                </div>
                <h2 className="text-base font-bold text-[var(--ink-primary)] mt-1">
                  {selectedBugEntry.title}
                </h2>
              </div>
            </div>

            {/* Explanation & Detection */}
            <div className="space-y-3 text-xs leading-relaxed">
              <div>
                <span className="font-semibold uppercase tracking-wider text-[var(--ink-muted)] text-[10.5px] block mb-1">
                  Why is this coding pattern bad?
                </span>
                <p className="text-[var(--ink-primary)] p-3 rounded-lg bg-[var(--surface-subtle)] border border-[var(--border-hairline)]">
                  {selectedBugEntry.whyIsItBad}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)]">
                  <span className="font-semibold text-[var(--ink-secondary)] block mb-1">
                    🔍 How to Find this Bug:
                  </span>
                  <p className="text-[var(--ink-primary)]">{selectedBugEntry.howToFind}</p>
                </div>
                <div className="p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)]">
                  <span className="font-semibold text-[var(--status-success)] block mb-1">
                    🛠️ How to Clear & Prevent:
                  </span>
                  <p className="text-[var(--ink-primary)]">{selectedBugEntry.howToClear}</p>
                </div>
              </div>

              {/* Code Examples */}
              <div className="space-y-3 pt-2">
                <div>
                  <span className="text-[11px] font-semibold text-[var(--status-danger)] block mb-1">
                    ❌ Flawed / Vulnerable Implementation:
                  </span>
                  <pre className="p-3 rounded-lg bg-[var(--surface-canvas)] border border-[var(--status-danger)]/30 font-mono text-[11px] text-[var(--status-danger)] overflow-x-auto">
                    {selectedBugEntry.badCodeExample}
                  </pre>
                </div>

                <div>
                  <span className="text-[11px] font-semibold text-[var(--status-success)] block mb-1">
                    ✅ Recommended Safe Implementation:
                  </span>
                  <pre className="p-3 rounded-lg bg-[var(--surface-canvas)] border border-[var(--status-success)]/30 font-mono text-[11px] text-[var(--status-success)] overflow-x-auto">
                    {selectedBugEntry.goodCodeExample}
                  </pre>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
