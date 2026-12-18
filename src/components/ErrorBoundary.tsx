// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error?.message || 'Unexpected application error.';
    return {
      hasError: true,
      message: raw,
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Application ErrorBoundary caught error:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen w-full bg-[var(--surface-chrome)] text-[var(--ink-primary)] flex items-center justify-center p-6">
        <div className="w-full max-w-lg border border-[var(--border-strong)] rounded-[6px] bg-[var(--surface-elevated)] p-6 space-y-4 shadow-lg">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[var(--status-danger)] shrink-0 mt-0.5" />
            <div>
              <h1 className="text-sm font-semibold text-[var(--ink-primary)]">
                Workspace Recovery Needed
              </h1>
              <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed break-words">
                {this.state.message}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-8 px-3.5 text-xs font-medium rounded-[4px] bg-[var(--accent-primary)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reload Studio
            </button>
          </div>
        </div>
      </div>
    );
  }
}
