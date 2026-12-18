// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileCode2,
  FolderOpen,
  FolderPlus,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

interface ImportRepoModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (body: {
    name: string;
    description: string;
    localPath: string;
    isLocalWorkspace: boolean;
    files: Array<{ path: string; content: string }>;
  }) => Promise<void>;
}

const DEFAULT_TEMPLATE_FILES = [
  {
    path: 'src/index.ts',
    content: `import { createOrderService } from './services/orderService';\n\nconst orders = createOrderService();\nconsole.log('Service initialized:', orders.getStatus());\n`,
  },
  {
    path: 'src/services/orderService.ts',
    content: `export interface OrderRecord {\n  id: string;\n  totalCents: number;\n  currency: string;\n}\n\nexport function createOrderService() {\n  const records: OrderRecord[] = [];\n\n  return {\n    add(order: OrderRecord) {\n      records.push(order);\n      return order;\n    },\n    getStatus() {\n      return { count: records.length, healthy: true };\n    },\n  };\n}\n`,
  },
  {
    path: 'package.json',
    content: `{\n  "name": "order-service",\n  "version": "1.0.0",\n  "type": "module"\n}\n`,
  },
];

const IGNORED_DIRECTORY_NAMES = new Set([
  'node_modules',
  '.git',
  '.venv',
  'venv',
  'env',
  'env3',
  'virtualenv',
  '__pycache__',
  'site-packages',
  '.pytest_cache',
  '.mypy_cache',
  '.ruff_cache',
  '.tox',
  '.nox',
  '.idea',
  '.vscode',
  'dist',
  'build',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.output',
  '.cache',
  '.turbo',
  'coverage',
  '.nyc_output',
  'vendor',
  'target',
  'bin',
  'obj',
  '.bundle',
  '.gradle',
  '.cargo',
]);

const IGNORED_PATH_SEGMENTS = [
  /(^|\/)(node_modules|\.git|\.venv|venv|env|__pycache__|site-packages|\.pytest_cache|\.mypy_cache|\.ruff_cache|\.idea|\.vscode|dist|build|\.next|\.nuxt|\.svelte-kit|\.output|\.cache|\.turbo|coverage|vendor|target)(\/|$)/i,
];

const IGNORED_EXTENSIONS = /\.(png|jpe?g|gif|webp|ico|svg|bmp|tiff?|psd|zip|tar|gz|bz2|7z|rar|xz|exe|dll|so|dylib|bin|iso|dmg|msi|sys|asi|rpf|ybn|ydr|yft|ytd|ymap|ytyp|bik|bk2|pak|dat|mp3|wav|ogg|flac|mp4|webm|mov|avi|mkv|pdf|woff2?|ttf|eot|otf|pyc|pyo|pyd|whl|class|jar|war|db|sqlite|sqlite3|parquet|onnx|pt|pth|pkl|pickle|weights|lockb|map)$/i;

const MAX_SINGLE_FILE_BYTES = 1_000_000;
const MAX_STAGED_TOTAL_BYTES = 30 * 1024 * 1024;
const MAX_STAGED_FILES = 500;

function isProbablyBinaryText(sample: string): boolean {
  const head = sample.slice(0, 4096);
  return head.includes('\u0000');
}

function formatBytesLabel(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function shouldIgnorePath(fullPath: string): boolean {
  const normalized = fullPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (IGNORED_PATH_SEGMENTS.some((pattern) => pattern.test(normalized))) {
    return true;
  }
  return IGNORED_EXTENSIONS.test(normalized);
}

function isTextFile(name: string): boolean {
  return !IGNORED_EXTENSIONS.test(name) && !shouldIgnorePath(name);
}

function normalizePath(rawPath: string): string {
  let cleaned = rawPath.replace(/\\/g, '/').trim();
  // Strip Windows drive letter (e.g. C:/ or D:\)
  cleaned = cleaned.replace(/^[a-zA-Z]:\/?/, '');
  // Strip leading slashes
  cleaned = cleaned.replace(/^\/+/, '');
  const segments = cleaned.split('/').filter((s) => s && s !== '.' && s !== '..');
  return segments.join('/');
}

export const ImportRepoModal: React.FC<ImportRepoModalProps> = ({ open, onClose, onImport }) => {
  const [name, setName] = useState('my-local-project');
  const [description, setDescription] = useState('Imported local workspace');
  const [localPath, setLocalPath] = useState('');
  const [isLocalWorkspace, setIsLocalWorkspace] = useState(false);
  const [files, setFiles] = useState<Array<{ path: string; content: string }>>(DEFAULT_TEMPLATE_FILES);
  const [loadingFolder, setLoadingFolder] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [skippedNotice, setSkippedNotice] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [githubUrl, setGithubUrl] = useState('');
  const [loadingGithub, setLoadingGithub] = useState(false);

  if (!open) return null;

  const totalStagedBytes = files.reduce((sum, f) => sum + f.content.length, 0);

  const handleTrimLargestToFit = (targetBytes = 10 * 1024 * 1024) => {
    const sortedSmallFirst = [...files].sort((a, b) => a.content.length - b.content.length);
    const kept: Array<{ path: string; content: string }> = [];
    let running = 0;
    for (const f of sortedSmallFirst) {
      if (f.content.length > 250_000 && kept.length > 0) continue;
      if (running + f.content.length > targetBytes && kept.length > 0) continue;
      kept.push(f);
      running += f.content.length;
    }
    const removed = files.length - kept.length;
    setFiles(kept);
    setError(null);
    setSkippedNotice(
      removed > 0
        ? `Trimmed ${removed} large data file(s); ${kept.length} files (${formatBytesLabel(running)}) ready.`
        : null
    );
  };

  // Modern File System Access API (Opens Windows Explorer Folder Picker)
  const handleOpenLocalDirectory = async () => {
    setError(null);
    setSkippedNotice(null);
    setLoadingFolder(true);
    try {
      const desktopWorkspace = await window.devmindDesktop?.openLocalWorkspaceDirectory?.();
      if (window.devmindDesktop?.openLocalWorkspaceDirectory) {
        if (!desktopWorkspace) return;
        setName(desktopWorkspace.name);
        setLocalPath(desktopWorkspace.directoryPath);
        setIsLocalWorkspace(true);
        setFiles(desktopWorkspace.files);
        if (desktopWorkspace.files.length === 0) {
          setError('No text source files found in the chosen directory.');
        } else if (desktopWorkspace.skippedCount > 0) {
          setSkippedNotice(
            `Skipped ${desktopWorkspace.skippedCount} binary/oversized file(s) to fit workspace import limit.`
          );
        }
        return;
      }

      if ('showDirectoryPicker' in window) {
        // @ts-expect-error - showDirectoryPicker is standard in modern Chromium
        const dirHandle = await window.showDirectoryPicker({ mode: 'read' });
        if (!dirHandle) return;

        setFiles([]);
        const folderName = dirHandle.name;
        setName(folderName);
        setLocalPath('');
        setIsLocalWorkspace(false);

        const loadedFiles: Array<{ path: string; content: string }> = [];
        let totalBytes = 0;
        let skipped = 0;

        async function walk(
          handle: FileSystemDirectoryHandle,
          currentPath = ''
        ): Promise<void> {
          if (loadedFiles.length >= MAX_STAGED_FILES || totalBytes >= MAX_STAGED_TOTAL_BYTES) return;

          // @ts-ignore
          for await (const entry of (handle as any).values()) {
            if (loadedFiles.length >= MAX_STAGED_FILES || totalBytes >= MAX_STAGED_TOTAL_BYTES) break;
            const entryPath = currentPath ? `${currentPath}/${entry.name}` : entry.name;

            if (entry.kind === 'directory') {
              const lower = entry.name.toLowerCase();
              if (IGNORED_DIRECTORY_NAMES.has(lower) || (entry.name.startsWith('.') && entry.name !== '.github')) {
                continue;
              }
              await walk(entry as FileSystemDirectoryHandle, entryPath);
            } else if (entry.kind === 'file') {
              if (shouldIgnorePath(entryPath) || !isTextFile(entry.name)) {
                skipped++;
                continue;
              }
              try {
                const fileHandle = entry as FileSystemFileHandle;
                const fileObj = await fileHandle.getFile();
                if (fileObj.size > MAX_SINGLE_FILE_BYTES || totalBytes + fileObj.size > MAX_STAGED_TOTAL_BYTES) {
                  skipped++;
                  continue;
                }
                const text = await fileObj.text();
                if (isProbablyBinaryText(text)) {
                  skipped++;
                  continue;
                }
                const safe = normalizePath(entryPath);
                if (safe) {
                  loadedFiles.push({ path: safe, content: text });
                  totalBytes += text.length;
                }
              } catch {
                // Skip OneDrive placeholders, locked files, or permission-restricted entries
                skipped++;
                continue;
              }
            }
          }
        }

        await walk(dirHandle, '');

        if (loadedFiles.length === 0) {
          setError('No text source files found in the chosen directory.');
        } else {
          setFiles(loadedFiles);
          if (skipped > 0) {
            setSkippedNotice(`Skipped ${skipped} binary/oversized file(s) to fit workspace import limit.`);
          }
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Directory selection failed.');
    } finally {
      setLoadingFolder(false);
    }

    if (!window.devmindDesktop?.openLocalWorkspaceDirectory && !('showDirectoryPicker' in window)) {
      // Fallback: trigger file input click
      const input = document.getElementById('devmind-folder-input') as HTMLInputElement | null;
      input?.click();
    }
  };

  const handleFolderInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setSkippedNotice(null);
    setFiles([]);
    setLocalPath('');
    setLoadingFolder(true);

    try {
      const loaded: Array<{ path: string; content: string }> = [];
      let totalBytes = 0;
      let skipped = 0;
      const firstPath = fileList[0]?.webkitRelativePath || '';
      const rootDir = firstPath.split('/')[0];
      if (rootDir) {
        setName(rootDir);
      }
      setIsLocalWorkspace(false);

      for (let i = 0; i < fileList.length; i++) {
        if (loaded.length >= MAX_STAGED_FILES || totalBytes >= MAX_STAGED_TOTAL_BYTES) {
          skipped += fileList.length - i;
          break;
        }
        const f = fileList[i];
        const rel = f.webkitRelativePath || f.name;
        if (
          shouldIgnorePath(rel) ||
          !isTextFile(f.name) ||
          f.size > MAX_SINGLE_FILE_BYTES ||
          totalBytes + f.size > MAX_STAGED_TOTAL_BYTES
        ) {
          skipped++;
          continue;
        }
        const text = await f.text();
        if (isProbablyBinaryText(text)) {
          skipped++;
          continue;
        }
        // Strip top-level directory prefix if uniform
        let clean = rel.replace(/\\/g, '/');
        if (rootDir && clean.startsWith(`${rootDir}/`)) {
          clean = clean.slice(rootDir.length + 1);
        }
        const safe = normalizePath(clean);
        if (safe) {
          loaded.push({ path: safe, content: text });
          totalBytes += text.length;
        }
      }

      if (loaded.length > 0) {
        setFiles(loaded);
        if (skipped > 0) {
          setSkippedNotice(`Skipped ${skipped} binary/oversized file(s) to fit workspace import limit.`);
        }
      } else {
        setError('No valid source files found in the selected folder.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read selected files.');
    } finally {
      setLoadingFolder(false);
    }
  };

  const handleMultipleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setIsLocalWorkspace(false);
    setLocalPath('');
    const loaded: Array<{ path: string; content: string }> = [];
    let totalBytes = totalStagedBytes;
    let skipped = 0;
    for (let i = 0; i < Math.min(fileList.length, MAX_STAGED_FILES); i++) {
      const f = fileList[i];
      if (
        f.size > MAX_SINGLE_FILE_BYTES ||
        totalBytes + f.size > MAX_STAGED_TOTAL_BYTES ||
        shouldIgnorePath(f.name) ||
        !isTextFile(f.name)
      ) {
        skipped++;
        continue;
      }
      const content = await f.text();
      if (isProbablyBinaryText(content)) {
        skipped++;
        continue;
      }
      const safe = normalizePath(f.name);
      if (safe) {
        loaded.push({ path: safe, content });
        totalBytes += content.length;
      }
    }
    if (loaded.length > 0) {
      setFiles((prev) => {
        const existingPaths = new Set(loaded.map((l) => l.path));
        return [...prev.filter((p) => !existingPaths.has(p.path)), ...loaded];
      });
      if (!name.trim()) {
        const base = loaded[0].path.split('/').pop()?.replace(/\.[^/.]+$/, '') || 'local-workspace';
        setName(base);
        setLocalPath('');
      }
    }
    if (skipped > 0) {
      setSkippedNotice(`Skipped ${skipped} binary/oversized file(s) to fit workspace import limit.`);
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    setError(null);
    setSkippedNotice(null);
    const dt = e.dataTransfer;
    if (!dt.files || dt.files.length === 0) return;

    setFiles([]);
    setIsLocalWorkspace(false);
    setLocalPath('');
    const loaded: Array<{ path: string; content: string }> = [];
    let totalBytes = 0;
    let skipped = 0;
    const firstPath = dt.files[0]?.webkitRelativePath || '';
    const rootDir = firstPath.split('/')[0];
    if (rootDir) {
      setName(rootDir);
      setLocalPath('');
    }
    for (let i = 0; i < Math.min(dt.files.length, MAX_STAGED_FILES); i++) {
      const f = dt.files[i];
      const relativePath = f.webkitRelativePath || f.name;
      if (
        f.size > MAX_SINGLE_FILE_BYTES ||
        totalBytes + f.size > MAX_STAGED_TOTAL_BYTES ||
        shouldIgnorePath(relativePath) ||
        !isTextFile(f.name)
      ) {
        skipped++;
        continue;
      }
      const text = await f.text();
      if (isProbablyBinaryText(text)) {
        skipped++;
        continue;
      }
      let clean = relativePath.replace(/\\/g, '/');
      if (rootDir && clean.startsWith(`${rootDir}/`)) {
        clean = clean.slice(rootDir.length + 1);
      }
      const safe = normalizePath(clean);
      if (safe) {
        loaded.push({ path: safe, content: text });
        totalBytes += text.length;
      }
    }
    if (loaded.length > 0) {
      setFiles(loaded);
      if (skipped > 0) {
        setSkippedNotice(`Skipped ${skipped} binary/oversized file(s) to fit workspace import limit.`);
      }
    } else {
      setError('No valid source files found in the selected folder.');
    }
  };

  const handleFetchGithub = async () => {
    const trimmed = githubUrl.trim();
    if (!trimmed) {
      setError('Please enter a GitHub repository URL (e.g. https://github.com/owner/repo).');
      return;
    }
    setError(null);
    setLoadingGithub(true);
    try {
      const res = await fetch('/api/v1/github/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repoUrl: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `GitHub import failed (${res.status})`);
      }
      setName(data.name || 'github-repo');
      setDescription(data.description || `Imported from ${trimmed}`);
      setLocalPath(data.localPath || trimmed);
      setIsLocalWorkspace(false);
      setFiles(Array.isArray(data.files) ? data.files : []);
      if (data.githubMeta) {
        try {
          localStorage.setItem(`devmind_github_meta_${data.name}`, JSON.stringify(data.githubMeta));
        } catch {
          // ignore storage quota errors
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch GitHub repository.');
    } finally {
      setLoadingGithub(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const filteredFiles = files.filter((f) => !shouldIgnorePath(f.path));
    if (!name.trim() || filteredFiles.length === 0) {
      setError('Please provide a repository name and at least one valid source file (.venv, build output, and node_modules are excluded).');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onImport({
        name: name.trim(),
        description: description.trim() || 'Imported workspace',
        localPath: localPath.trim(),
        isLocalWorkspace,
        files: filteredFiles,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to import repository.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-xl rounded-2xl border bg-[var(--surface-elevated)] shadow-2xl overflow-hidden apple-sheet flex flex-col max-h-[90vh] ${
          dragOver ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/30' : 'border-[var(--border-strong)]'
        }`}
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
      >
        {/* Apple macOS Sheet Header */}
        <div className="px-5 h-12 border-b border-[var(--border-hairline)] bg-[var(--surface-chrome)] apple-vibrancy flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-primary)] flex items-center justify-center">
              <FolderPlus className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-xs font-semibold text-[var(--ink-primary)]">Open / Import Local Workspace</h2>
              <p className="text-[10px] text-[var(--ink-muted)]">Select local folder or files from your computer</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 rounded-md hover:bg-[var(--surface-hover)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
            {/* Main Action: Open Local Folder Button */}
            <div className="p-4 rounded-xl border-2 border-dashed border-[var(--accent-primary)]/40 bg-[var(--accent-soft)]/20 text-center space-y-2.5">
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={loadingFolder}
                  onClick={handleOpenLocalDirectory}
                  className="h-10 px-5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] font-medium text-xs flex items-center gap-2 shadow-sm transition-all"
                >
                  {loadingFolder ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FolderOpen className="w-4 h-4" />
                  )}
                  <span>📂 Choose Folder from Windows Explorer</span>
                </button>

                <label className="h-10 px-4 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-canvas)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] font-medium text-xs flex items-center gap-2 cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                  <span>Upload Files</span>
                  <input type="file" multiple onChange={handleMultipleFiles} className="hidden" />
                </label>

                {/* Hidden directory input fallback */}
                <input
                  id="devmind-folder-input"
                  type="file"
                  // @ts-expect-error - webkitdirectory standard
                  webkitdirectory=""
                  directory=""
                  multiple
                  onChange={handleFolderInput}
                  className="hidden"
                />
              </div>
              <p className="text-[11px] text-[var(--ink-secondary)]">
                Or drag & drop your project folder directly into this window. Automatically skips .venv, node_modules, build caches, and binaries.
              </p>

              {/* GitHub Repository Link Import */}
              <div className="pt-2 border-t border-[var(--border-hairline)] flex items-center gap-2">
                <input
                  type="url"
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  placeholder="https://github.com/owner/repo"
                  className="flex-1 h-8 px-3 text-xs rounded-lg bg-[var(--surface-canvas)] border border-[var(--border-hairline)] text-[var(--ink-primary)] focus:border-[var(--accent-primary)]"
                />
                <button
                  type="button"
                  disabled={loadingGithub}
                  onClick={handleFetchGithub}
                  className="h-8 px-3 rounded-lg bg-[var(--surface-canvas)] border border-[var(--border-strong)] hover:bg-[var(--surface-hover)] text-xs font-medium text-[var(--ink-primary)] flex items-center gap-1.5 shrink-0"
                >
                  {loadingGithub ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                  <span>Import GitHub Repo</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-medium text-[var(--ink-secondary)] mb-1">Project Name *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setLocalPath(`C:\\Workspaces\\${e.target.value.trim() || 'workspace'}`);
                  }}
                  required
                  className="w-full h-8 px-3 text-xs rounded-lg bg-[var(--surface-canvas)] border border-[var(--border-hairline)] text-[var(--ink-primary)] focus:border-[var(--accent-primary)]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--ink-secondary)] mb-1">Local Directory Path</label>
                <input
                  type="text"
                  value={localPath}
                  onChange={(e) => setLocalPath(e.target.value)}
                  className="w-full h-8 px-3 text-xs font-mono rounded-lg bg-[var(--surface-canvas)] border border-[var(--border-hairline)] text-[var(--ink-primary)] focus:border-[var(--accent-primary)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[var(--ink-secondary)] mb-1">Description (Optional)</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Next.js fullstack application"
                className="w-full h-8 px-3 text-xs rounded-lg bg-[var(--surface-canvas)] border border-[var(--border-hairline)] text-[var(--ink-primary)] focus:border-[var(--accent-primary)]"
              />
            </div>

            {/* Staged Files Preview */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
                  <FileCode2 className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                  <span>
                    Staged Files ({files.length} · {formatBytesLabel(totalStagedBytes)})
                  </span>
                </span>
                <div className="flex items-center gap-2.5 shrink-0">
                  {totalStagedBytes > 5 * 1024 * 1024 && (
                    <button
                      type="button"
                      onClick={() => handleTrimLargestToFit()}
                      className="text-[10px] text-[var(--accent-primary)] hover:underline font-medium"
                      title="Remove oversized text dumps (>250 KB) to speed up indexing"
                    >
                      Trim large files
                    </button>
                  )}
                  {files.some((f) => shouldIgnorePath(f.path)) && (
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((f) => !shouldIgnorePath(f.path)))}
                      className="text-[10px] text-[var(--accent-primary)] hover:underline flex items-center gap-1 font-medium"
                      title="Remove virtualenv, build artifacts, and caches"
                    >
                      Filter .venv / cache ({files.filter((f) => shouldIgnorePath(f.path)).length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setFiles([]);
                      setSkippedNotice(null);
                      setError(null);
                    }}
                    className="text-[10px] text-[var(--status-danger)] hover:underline flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    Clear
                  </button>
                </div>
              </div>

              {skippedNotice && (
                <div className="px-2.5 py-1.5 rounded-lg bg-[var(--accent-soft)]/50 border border-[var(--accent-primary)]/30 text-[11px] text-[var(--ink-secondary)]">
                  {skippedNotice}
                </div>
              )}

              <div className="max-h-40 overflow-y-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] divide-y divide-[var(--border-hairline)] text-xs font-mono">
                {files.slice(0, 80).map((file, idx) => (
                  <div key={idx} className="px-3 py-1 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[var(--ink-primary)] truncate">{file.path}</span>
                    <span className="text-[10px] text-[var(--ink-muted)] shrink-0">
                      {(file.content.length / 1024).toFixed(1)} KB
                    </span>
                  </div>
                ))}
                {files.length > 80 && (
                  <div className="px-3 py-1 text-[11px] text-[var(--ink-muted)] text-center">
                    + {files.length - 80} more files
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Pinned Modal Footer (Always Visible) */}
          <div className="px-5 py-3.5 border-t border-[var(--border-hairline)] bg-[var(--surface-elevated)] shrink-0 space-y-2.5">
            {error && (
              <div className="p-2.5 rounded-xl border border-[var(--status-danger)]/40 bg-[var(--status-danger)]/10 text-xs text-[var(--status-danger)] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span className="break-words">{error}</span>
                </div>
                {(error.toLowerCase().includes('large') || error.toLowerCase().includes('limit')) && files.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleTrimLargestToFit()}
                    className="px-2.5 py-1 rounded-lg bg-[var(--accent-primary)] text-white text-[11px] font-semibold shrink-0"
                  >
                    Auto-Trim Largest Files
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-3">
              <span className="text-[11px] text-[var(--ink-muted)] flex items-center gap-1 min-w-0 truncate">
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--status-success)] shrink-0" />
                <span className="truncate">Ready to index and launch workspace</span>
              </span>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-8 px-3.5 text-xs rounded-lg border border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || files.length === 0}
                  className="h-8 px-4 text-xs font-semibold rounded-lg bg-[var(--accent-primary)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-40 flex items-center gap-1.5 shadow-sm transition-colors"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Import & Open Workspace
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
