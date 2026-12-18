// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Code2,
  File,
  FileCode,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ExtensionDiagnostic, Project, RepoFile, SecurityFinding } from '../types/devmind';

interface ProjectFileExplorerProps {
  project: Project | null;
  activeFilePath: string | null;
  pendingSyncFiles?: Set<string>;
  pulsingFiles?: Set<string>;
  securityFindings?: SecurityFinding[];
  extensionDiagnostics?: ExtensionDiagnostic[];
  onSelectFile: (path: string, line?: number) => void;
  onCreateFile: (path: string, content?: string) => Promise<void>;
  onDeleteFile: (path: string) => Promise<void>;
  onReindex: () => void;
  onOpenImport: () => void;
  textSearchSignal?: number;
}

interface TreeNode {
  name: string;
  path: string;
  isFolder: boolean;
  children: Map<string, TreeNode>;
  file?: RepoFile;
}

function getFileIcon(fileName: string) {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.ts') || lower.endsWith('.tsx') || lower.endsWith('.js') || lower.endsWith('.jsx')) {
    return <FileCode className="w-4 h-4 text-[#3178C6] shrink-0" />;
  }
  if (lower.endsWith('.py')) {
    return <Code2 className="w-4 h-4 text-[#3776AB] shrink-0" />;
  }
  if (lower.endsWith('.json')) {
    return <FileCode className="w-4 h-4 text-[#FBC02D] shrink-0" />;
  }
  if (lower.endsWith('.css') || lower.endsWith('.scss')) {
    return <FileCode className="w-4 h-4 text-[#42A5F5] shrink-0" />;
  }
  if (lower.endsWith('.md')) {
    return <FileText className="w-4 h-4 text-[#AB47BC] shrink-0" />;
  }
  if (lower.endsWith('.html')) {
    return <FileCode className="w-4 h-4 text-[#E65100] shrink-0" />;
  }
  if (lower.startsWith('.env')) {
    return <Lock className="w-4 h-4 text-[#E57373] shrink-0" />;
  }
  return <File className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />;
}

export const ProjectFileExplorer: React.FC<ProjectFileExplorerProps> = ({
  project,
  activeFilePath,
  pendingSyncFiles = new Set(),
  pulsingFiles = new Set(),
  securityFindings = [],
  extensionDiagnostics = [],
  onSelectFile,
  onCreateFile,
  onDeleteFile,
  onReindex,
  onOpenImport,
  textSearchSignal = 0,
}) => {
  const [searchFilter, setSearchFilter] = useState('');
  const [searchMode, setSearchMode] = useState<'files' | 'text'>('files');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (textSearchSignal > 0) {
      setSearchMode('text');
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [textSearchSignal]);

  const textSearchResults = useMemo(() => {
    const query = searchFilter.trim();
    if (searchMode !== 'text' || !query || !project) return [];
    const needle = caseSensitive ? query : query.toLowerCase();
    const groups: Array<{
      filePath: string;
      matches: Array<{ line: number; preview: string }>;
    }> = [];
    let totalCount = 0;

    for (const f of project.files) {
      const lines = f.content.split('\n');
      const fileMatches: Array<{ line: number; preview: string }> = [];
      for (let i = 0; i < lines.length; i++) {
        const lineText = lines[i];
        const hay = caseSensitive ? lineText : lineText.toLowerCase();
        if (hay.includes(needle)) {
          fileMatches.push({
            line: i + 1,
            preview: lineText.trim().slice(0, 120),
          });
          totalCount += 1;
          if (totalCount >= 120) break;
        }
      }
      if (fileMatches.length > 0) {
        groups.push({ filePath: f.path, matches: fileMatches });
      }
      if (totalCount >= 120) break;
    }
    return groups;
  }, [project, searchFilter, searchMode, caseSensitive]);
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());
  const [creatingType, setCreatingType] = useState<'file' | 'folder' | null>(null);
  const [newItemPath, setNewItemPath] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [deleteConfirmPath, setDeleteConfirmPath] = useState<string | null>(null);

  // Build recursive directory tree
  const tree = useMemo(() => {
    const root: TreeNode = {
      name: '',
      path: '',
      isFolder: true,
      children: new Map(),
    };

    if (!project?.files) return root;

    for (const f of project.files) {
      if (searchFilter && !f.path.toLowerCase().includes(searchFilter.toLowerCase())) {
        continue;
      }
      const parts = f.path.split('/');
      let current = root;
      let curPath = '';

      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        curPath = curPath ? `${curPath}/${part}` : part;
        const isLast = i === parts.length - 1;

        if (!current.children.has(part)) {
          current.children.set(part, {
            name: part,
            path: curPath,
            isFolder: !isLast,
            children: new Map(),
            file: isLast ? f : undefined,
          });
        }
        current = current.children.get(part)!;
      }
    }

    return root;
  }, [project?.files, searchFilter]);

  const toggleFolder = (folderPath: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) {
        next.delete(folderPath);
      } else {
        next.add(folderPath);
      }
      return next;
    });
  };

  const handleCollapseAll = () => {
    const allFolders = new Set<string>();
    function collect(node: TreeNode) {
      for (const child of node.children.values()) {
        if (child.isFolder) {
          allFolders.add(child.path);
          collect(child);
        }
      }
    }
    collect(tree);
    setCollapsedFolders(allFolders);
  };

  const handleExpandAll = () => {
    setCollapsedFolders(new Set());
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = newItemPath.trim().replace(/^[\/\\]+/, '');
    if (!raw) {
      setCreatingType(null);
      return;
    }

    setBusyAction(true);
    setCreateError(null);
    try {
      if (creatingType === 'folder') {
        const placeholderPath = `${raw}/.gitkeep`;
        await onCreateFile(placeholderPath, '# Directory initialized\n');
      } else {
        await onCreateFile(raw, `// ${raw}\n\nexport {};\n`);
      }
      setCreatingType(null);
      setNewItemPath('');
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : 'Unable to create this item.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDelete = async (filePath: string) => {
    setBusyAction(true);
    try {
      await onDeleteFile(filePath);
      setDeleteConfirmPath(null);
    } finally {
      setBusyAction(false);
    }
  };

  const renderTree = (node: TreeNode, depth = 0): React.ReactNode => {
    const entries = Array.from(node.children.values()).sort((a, b) => {
      if (a.isFolder === b.isFolder) return a.name.localeCompare(b.name);
      return a.isFolder ? -1 : 1;
    });

    return entries.map((item) => {
      if (item.isFolder) {
        const isCollapsed = collapsedFolders.has(item.path);
        return (
          <div key={item.path} className="select-none">
            <button
              type="button"
              onClick={() => toggleFolder(item.path)}
              style={{ paddingLeft: `${depth * 14 + 10}px` }}
              className="w-full h-7 pr-2 rounded-[4px] flex items-center justify-between text-xs text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] transition-colors group"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {isCollapsed ? (
                  <ChevronRight className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
                )}
                {isCollapsed ? (
                  <Folder className="w-4 h-4 text-[#FBC02D] shrink-0" />
                ) : (
                  <FolderOpen className="w-4 h-4 text-[#FBC02D] shrink-0" />
                )}
                <span className="font-sans font-medium text-[12px] truncate">{item.name}</span>
              </div>
              <span className="text-[10px] text-[var(--ink-muted)] font-mono opacity-0 group-hover:opacity-100">
                {item.children.size}
              </span>
            </button>
            {!isCollapsed && <div>{renderTree(item, depth + 1)}</div>}
          </div>
        );
      }

      // File entry
      const isSelected = activeFilePath === item.path;
      const isPending =
        Boolean(project && pendingSyncFiles.has(`${project.id}:${item.path}`)) ||
        item.file?.syncStatus === 'pending-sync';
      const isPulsing = pulsingFiles.has(item.path);

      const fileIssueCount =
        securityFindings.filter((s) => s.filePath === item.path && s.status === 'open').length +
        extensionDiagnostics.filter((d) => d.filePath === item.path).length;

      return (
        <div
          key={item.path}
          style={{ paddingLeft: `${depth * 14 + 10}px` }}
          className={`h-7 pr-2 rounded-[4px] flex items-center justify-between text-xs cursor-pointer group transition-colors ${
            isSelected
              ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] font-semibold'
              : 'text-[var(--ink-primary)] hover:bg-[var(--surface-hover)]'
          } ${isPulsing ? 'animate-pulse' : ''}`}
          onClick={() => onSelectFile(item.path)}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {getFileIcon(item.name)}
            <span className="truncate font-mono text-[12px]">{item.name}</span>
          </div>

          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
            {isPending && (
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-warning)]" title="Unsynced changes" />
            )}
            {fileIssueCount > 0 && (
              <span className="px-1 py-0.2 rounded bg-[var(--status-danger)]/15 text-[var(--status-danger)] text-[9.5px] font-mono font-semibold flex items-center gap-0.5">
                <AlertTriangle className="w-2.5 h-2.5" />
                {fileIssueCount}
              </span>
            )}
            {deleteConfirmPath === item.path ? (
              <div className="flex items-center gap-1 bg-[var(--surface-elevated)] p-0.5 rounded border border-[var(--border-strong)]">
                <button
                  type="button"
                  onClick={() => handleDelete(item.path)}
                  disabled={busyAction}
                  className="px-1.5 py-0.5 text-[10px] rounded bg-[var(--status-danger)] text-white font-medium"
                >
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteConfirmPath(null)}
                  className="p-0.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setDeleteConfirmPath(item.path)}
                title="Delete file"
                className="opacity-0 group-hover:opacity-100 p-1 text-[var(--ink-muted)] hover:text-[var(--status-danger)] rounded transition-opacity"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      );
    });
  };

  return (
    <div className="h-full flex flex-col bg-[var(--surface-sidebar)] border-r border-[var(--border-hairline)] overflow-hidden select-none">
      {/* Workspace Explorer Header */}
      <div className="px-3 py-2 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] flex items-center justify-between gap-1 shrink-0">
        <div className="min-w-0">
          <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)] block">
            Explorer
          </span>
          <span className="text-xs font-semibold text-[var(--ink-primary)] truncate block">
            {project?.name || 'Workspace'}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setCreatingType('file');
              setNewItemPath('');
              setCreateError(null);
            }}
            title="New File..."
            className="w-6 h-6 rounded flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] transition-colors"
          >
            <FilePlus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setCreatingType('folder');
              setNewItemPath('');
              setCreateError(null);
            }}
            title="New Folder..."
            className="w-6 h-6 rounded flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] transition-colors"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onReindex}
            title="Refresh & Reindex AST"
            className="w-6 h-6 rounded flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={collapsedFolders.size > 0 ? handleExpandAll : handleCollapseAll}
            title={collapsedFolders.size > 0 ? 'Expand All' : 'Collapse All'}
            className="w-6 h-6 rounded flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] transition-colors"
          >
            <Folder className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Filter & Global Text Search */}
      <div className="p-2 border-b border-[var(--border-hairline)] space-y-1.5 shrink-0">
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center rounded border border-[var(--border-hairline)] bg-[var(--surface-canvas)] p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => setSearchMode('files')}
              className={`px-2 py-0.5 rounded transition-colors ${
                searchMode === 'files'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] font-semibold'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              Files
            </button>
            <button
              type="button"
              onClick={() => setSearchMode('text')}
              title="Search text across all files (Ctrl+Shift+F)"
              className={`px-2 py-0.5 rounded transition-colors ${
                searchMode === 'text'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)] font-semibold'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              Find Text
            </button>
          </div>
          {searchMode === 'text' && (
            <button
              type="button"
              onClick={() => setCaseSensitive((v) => !v)}
              title="Match Case"
              className={`h-5 px-1.5 rounded text-[10px] font-mono border transition-colors ${
                caseSensitive
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                  : 'border-[var(--border-hairline)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              Aa
            </button>
          )}
        </div>
        <div className="relative">
          <Search className="w-3 h-3 text-[var(--ink-muted)] absolute left-2 top-2" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder={searchMode === 'text' ? 'Find in all files...' : 'Filter files...'}
            className="w-full h-7 pl-6 pr-6 text-xs rounded bg-[var(--surface-canvas)] border border-[var(--border-hairline)] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-primary)] font-mono"
          />
          {searchFilter && (
            <button
              type="button"
              onClick={() => setSearchFilter('')}
              aria-label="Clear search"
              className="absolute right-1.5 top-1.5 p-0.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Inline Create Row */}
      {creatingType && (
        <form
          onSubmit={handleCreateSubmit}
          className="mx-2 my-2 p-3 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-[var(--shadow-apple-sm)] flex flex-col gap-3 shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-lg flex items-center justify-center bg-[var(--accent-soft)] shrink-0">
              {creatingType === 'folder' ? (
                <FolderPlus className="w-4 h-4 text-[#FBC02D]" />
              ) : (
                <FilePlus className="w-4 h-4 text-[var(--accent-primary)]" />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--ink-primary)]">
                New {creatingType}
              </p>
              <p className="text-[10px] text-[var(--ink-muted)]">
                Create in this workspace
              </p>
            </div>
          </div>
          <div className="space-y-1.5">
            <input
              type="text"
              value={newItemPath}
              onChange={(e) => setNewItemPath(e.target.value)}
              autoFocus
              disabled={busyAction}
              aria-label={creatingType === 'folder' ? 'Folder path' : 'File path'}
              aria-invalid={Boolean(createError)}
              aria-describedby={createError ? 'file-explorer-create-error' : undefined}
              placeholder={creatingType === 'folder' ? 'Folder path (e.g. src/utils)' : 'File path (e.g. src/auth/token.ts)'}
              className="w-full min-w-0 h-9 px-3 text-xs font-mono rounded-lg bg-[var(--surface-canvas)] border border-[var(--border-strong)] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)] focus:border-[var(--accent-primary)] transition-colors"
            />
            <p className="text-[10px] text-[var(--ink-muted)]">
              Use a path relative to the workspace root.
            </p>
            {createError && (
              <p id="file-explorer-create-error" role="alert" className="text-[11px] text-[var(--status-danger)] break-words">
                {createError}
              </p>
            )}
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setCreatingType(null);
                setCreateError(null);
              }}
              className="h-8 px-3 text-xs font-medium rounded-lg border border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busyAction || !newItemPath.trim()}
              className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-40 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Create {creatingType}
            </button>
          </div>
        </form>
      )}

      {/* File Tree List or Multi-File Text Search Matches */}
      <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
        {searchMode === 'text' ? (
          !searchFilter.trim() ? (
            <div className="p-4 text-center text-[11px] text-[var(--ink-muted)]">
              Type a symbol, error, or keyword to search across all {project?.files.length ?? 0} files.
            </div>
          ) : textSearchResults.length === 0 ? (
            <div className="p-4 text-center text-[11px] text-[var(--ink-muted)]">
              No text matches found for &ldquo;{searchFilter.trim()}&rdquo;.
            </div>
          ) : (
            <div className="space-y-2">
              {textSearchResults.map((group) => (
                <div key={group.filePath} className="space-y-0.5">
                  <div className="px-2 py-0.5 text-[11px] font-mono font-semibold text-[var(--ink-primary)] flex items-center justify-between gap-1 truncate">
                    <span className="truncate">{group.filePath}</span>
                    <span className="text-[10px] text-[var(--accent-primary)] shrink-0">
                      {group.matches.length}
                    </span>
                  </div>
                  {group.matches.map((m) => (
                    <button
                      key={`${group.filePath}:${m.line}`}
                      type="button"
                      onClick={() => onSelectFile(group.filePath, m.line)}
                      className="w-full text-left px-2.5 py-1 rounded text-[11px] font-mono text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink-primary)] flex items-start gap-1.5 transition-colors"
                    >
                      <span className="text-[10px] text-[var(--accent-primary)] shrink-0 mt-0.5">
                        L{m.line}
                      </span>
                      <span className="truncate">{m.preview}</span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )
        ) : project?.files.length === 0 ? (
          <div className="p-4 text-center text-xs text-[var(--ink-muted)]">
            <p>No files in project.</p>
            <button
              type="button"
              onClick={onOpenImport}
              className="mt-2 px-2.5 py-1 text-xs font-medium rounded bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-hover)] transition-colors"
            >
              Import Local Files
            </button>
          </div>
        ) : (
          renderTree(tree)
        )}
      </div>

      {/* Footer statistics */}
      <div className="px-3 py-1.5 border-t border-[var(--border-hairline)] bg-[var(--surface-subtle)] flex items-center justify-between text-[10.5px] font-mono text-[var(--ink-muted)] shrink-0">
        <span>{project?.files.length ?? 0} files</span>
        {(() => {
          try {
            const raw = project?.name ? localStorage.getItem(`devmind_github_meta_${project.name}`) : null;
            if (raw) {
              const meta = JSON.parse(raw) as { contributors?: Array<unknown>; pushedAt?: string };
              const count = meta.contributors?.length ?? 0;
              const pushed = meta.pushedAt ? new Date(meta.pushedAt).toLocaleDateString() : '';
              return (
                <span className="truncate mx-2" title={`Last push: ${pushed}`}>
                  {count} contributors{pushed ? ` · ${pushed}` : ''}
                </span>
              );
            }
          } catch {
            // ignore
          }
          return null;
        })()}
        <span>{securityFindings.filter((s) => s.status === 'open').length} problems</span>
      </div>
    </div>
  );
};
