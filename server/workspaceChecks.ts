// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
import type { ExtensionDiagnostic, ExtensionManifest, Project } from '../src/types/devmind.ts';

interface WorkspaceCheck {
  slug: string;
  name: string;
  files: RegExp;
  matches: RegExp;
  suggestion: string;
}

// These checks identify review candidates from the actual saved source.
export const workspaceChecks: WorkspaceCheck[] = [
  { slug: 'merge-markers', name: 'Merge Marker Finder', files: /./, matches: /^(?:<{7}(?: |$)|>{7}(?: |$))/, suggestion: 'Resolve this merge conflict and remove the conflict marker.' },
  { slug: 'debugger-statements', name: 'Debugger Statement Finder', files: /\.[cm]?[jt]sx?$/i, matches: /^\s*debugger\s*;?\s*(?:\/\/.*)?$/, suggestion: 'Review this debugger statement before releasing the application.' },
  { slug: 'focused-tests', name: 'Focused Test Finder', files: /\.[cm]?[jt]sx?$/i, matches: /\b(?:describe|it|test)\.only\s*\(/, suggestion: 'Remove .only to include the rest of the test suite.' },
  { slug: 'skipped-tests', name: 'Skipped Test Index', files: /\.[cm]?[jt]sx?$/i, matches: /\b(?:describe|it|test)\.(?:skip|todo)\s*\(/, suggestion: 'Review this skipped or pending test and record what it needs.' },
  { slug: 'console-traces', name: 'Console Trace Index', files: /\.[cm]?[jt]sx?$/i, matches: /\bconsole\.(?:log|debug|trace)\s*\(/, suggestion: 'Review whether this console trace belongs in the released application.' },
  { slug: 'python-breakpoints', name: 'Python Breakpoint Finder', files: /\.py$/i, matches: /\b(?:breakpoint|pdb\.set_trace)\s*\(/, suggestion: 'Check whether this interactive Python breakpoint is still needed.' },
  { slug: 'python-bare-except', name: 'Python Exception Review', files: /\.py$/i, matches: /^\s*except\s*:/, suggestion: 'Consider catching a specific exception so unexpected failures stay visible.' },
  { slug: 'yaml-indentation', name: 'YAML Indentation Check', files: /\.ya?ml$/i, matches: /^ *\t/, suggestion: 'Use spaces for YAML indentation on this line.' },
  { slug: 'css-important', name: 'CSS Specificity Review', files: /\.(?:css|scss|less)$/i, matches: /!important\b/i, suggestion: 'Review the cascade before relying on this !important override.' },
  { slug: 'typescript-suppressions', name: 'TypeScript Suppression Index', files: /\.[cm]?[jt]sx?$/i, matches: /\/\/\s*@ts-(?:ignore|nocheck)\b/, suggestion: 'Review the type error hidden by this suppression.' },
  { slug: 'placeholder-links', name: 'Placeholder Link Finder', files: /\.(?:html?|jsx|tsx|vue|svelte)$/i, matches: /\bhref\s*=\s*(?:"(?:#|)"|'(?:#|)')/i, suggestion: 'Set a destination for this link or use a button for an action.' },
  { slug: 'markdown-headings', name: 'Markdown Heading Spacing', files: /\.(?:md|markdown)$/i, matches: /^ {0,3}#{1,6}[^#\s]/, suggestion: 'If this line is a heading, insert a space after the hash marks.' },
  { slug: 'empty-catch', name: 'Empty Catch Review', files: /\.[cm]?[jt]sx?$/i, matches: /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/, suggestion: 'This empty catch can hide failures. Report the error or document an intentional fallback.' },
  { slug: 'promise-rejections', name: 'Promise Rejection Review', files: /\.[cm]?[jt]sx?$/i, matches: /\.catch\s*\(\s*(?:\([^)]*\)|\w+)\s*=>\s*\{\s*\}\s*\)/, suggestion: 'Handle this rejected promise instead of silently discarding the error.' },
  { slug: 'fetch-calls', name: 'Fetch Request Index', files: /\.[cm]?[jt]sx?$/i, matches: /\bfetch\s*\(/, suggestion: 'Check response.ok, timeout handling, and the response format for this request.' },
  { slug: 'websocket-calls', name: 'WebSocket Connection Index', files: /\.[cm]?[jt]sx?$/i, matches: /\bnew\s+WebSocket\s*\(/, suggestion: 'Review connection errors, reconnect backoff, and socket cleanup when the view closes.' },
  { slug: 'eventsource-calls', name: 'SSE Connection Index', files: /\.[cm]?[jt]sx?$/i, matches: /\bnew\s+EventSource\s*\(/, suggestion: 'Review SSE error handling, reconnect behaviour, and stream cleanup.' },
  { slug: 'insecure-http', name: 'Plain HTTP URL Review', files: /\.(?:[cm]?[jt]sx?|py|json|ya?ml|env)$/i, matches: /http:\/\/(?!localhost\b|127\.0\.0\.1\b|\[::1\])[^\s'"`]+/i, suggestion: 'Review whether this non-local connection should use HTTPS.' },
  { slug: 'react-unsafe-html', name: 'React HTML Injection Review', files: /\.[jt]sx?$/i, matches: /\bdangerouslySetInnerHTML\b/, suggestion: 'Verify this HTML comes from a trusted source or passes through an HTML sanitizer.' },
  { slug: 'dynamic-eval', name: 'Dynamic Code Review', files: /\.[cm]?[jt]sx?$/i, matches: /\beval\s*\(|\bnew\s+Function\s*\(/, suggestion: 'Review dynamic code execution and prevent untrusted input reaching this call.' },
  { slug: 'browser-storage', name: 'Browser Storage Review', files: /\.[cm]?[jt]sx?$/i, matches: /\b(?:localStorage|sessionStorage)\.setItem\s*\(/, suggestion: 'Check stored data for credentials and account-specific information; define cleanup on sign-out.' },
  { slug: 'timer-cleanup', name: 'Timer Lifecycle Review', files: /\.[cm]?[jt]sx?$/i, matches: /\bsetInterval\s*\(/, suggestion: 'Confirm this repeating timer is cleared when its owner is disposed.' },
  { slug: 'listener-cleanup', name: 'Event Listener Review', files: /\.[cm]?[jt]sx?$/i, matches: /\.addEventListener\s*\(/, suggestion: 'Review listener cleanup and avoid duplicate registration on repeated renders.' },
  { slug: 'typescript-any', name: 'Explicit Any Index', files: /\.[cm]?tsx?$/i, matches: /:\s*any\b|\bas\s+any\b/, suggestion: 'Review whether an explicit interface or unknown plus validation would preserve type checks.' },
  { slug: 'eslint-suppressions', name: 'Lint Suppression Index', files: /\.[cm]?[jt]sx?$/i, matches: /eslint-disable/, suggestion: 'Check the reason and scope of this disabled lint rule.' },
  { slug: 'python-shell', name: 'Python Shell Execution Review', files: /\.py$/i, matches: /\bshell\s*=\s*True\b/, suggestion: 'Review shell argument construction; prefer argument arrays when possible.' },
  { slug: 'python-pickle', name: 'Python Deserialization Review', files: /\.py$/i, matches: /\bpickle\.loads?\s*\(/, suggestion: 'Only deserialize trusted pickle data; loading untrusted data can execute code.' },
  { slug: 'python-print', name: 'Python Print Index', files: /\.py$/i, matches: /\bprint\s*\(/, suggestion: 'Review output for sensitive data and consider structured application logging.' },
  { slug: 'docker-latest', name: 'Docker Image Pin Review', files: /(?:^|\/)Dockerfile(?:\.[^/]*)?$/i, matches: /^\s*FROM\s+\S+:latest(?:\s|$)/i, suggestion: 'Consider a version or digest pin to make this container build reproducible.' },
  { slug: 'docker-add', name: 'Docker ADD Review', files: /(?:^|\/)Dockerfile(?:\.[^/]*)?$/i, matches: /^\s*ADD\s/i, suggestion: 'Review whether COPY is sufficient; ADD also supports extraction and remote sources.' },
  { slug: 'sql-select-star', name: 'SQL Projection Review', files: /\.(?:sql|py|[jt]sx?)$/i, matches: /\bSELECT\s+\*/i, suggestion: 'Consider selecting explicit columns to reduce data transfer and unexpected schema dependencies.' },
  { slug: 'sql-destructive', name: 'SQL Destructive Statement Index', files: /\.sql$/i, matches: /\b(?:DROP\s+(?:TABLE|DATABASE)|TRUNCATE\s+(?:TABLE\s+)?\w+)/i, suggestion: 'Review the target and recovery plan before running this destructive SQL statement.' },
  { slug: 'css-fixed-width', name: 'CSS Fixed Width Review', files: /\.(?:css|scss|less)$/i, matches: /(?:^|[;{])\s*(?:min-)?width\s*:\s*\d{3,}px\b/i, suggestion: 'Test this fixed width at small viewport sizes and with longer text.' },
  { slug: 'markdown-task-list', name: 'Markdown Open Task Index', files: /\.(?:md|markdown)$/i, matches: /^\s*[-*+]\s+\[ \]/, suggestion: 'This documentation task is still unchecked; confirm its owner and completion criteria.' },
  { slug: 'javascript-var', name: 'JavaScript Var Review', files: /\.[cm]?[jt]sx?$/i, matches: /\bvar\s+[A-Za-z_$]/, suggestion: 'Consider block-scoped let or const after checking existing hoisting dependencies.' },
  { slug: 'environment-exposure', name: 'Client Environment Review', files: /\.[cm]?[jt]sx?$/i, matches: /\b(?:VITE_|NEXT_PUBLIC_|REACT_APP_)[A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|PRIVATE_KEY)[A-Z0-9_]*/i, suggestion: 'Client-prefixed environment values may be bundled publicly. Keep private credentials on the server.' },

];

export function workspaceCheckManifest(check: WorkspaceCheck): ExtensionManifest {
  const id = 'devmind.' + check.slug;
  const command = id + '.scan';
  return {
    id, name: check.slug, displayName: check.name, publisher: 'DevMind Studio',
    verifiedPublisher: false, version: '1.0.0', category: 'Linters',
    description: check.suggestion,
    longDescription: 'Runs a heuristic source-text check on saved workspace files and publishes review candidates in Problems. Findings are not proof of a defect; this is not a compiler or security audit. Run the scan command or save a file to refresh findings.',
    permissions: ['workspace.read', 'ui.commands', 'editor.diagnostics', 'events.subscribe'],
    contributes: { diagnostics: true, commands: [{ id: command, title: 'Scan for ' + check.name, category: 'Workspace Checks', description: check.suggestion }] },
    activationEvents: ['onCommand:' + command, 'onFileSave'], extensionDependencies: [],
    downloads: 0, rating: 0, engines: { devmind: '^2.0.0' }, repositoryUrl: '', license: 'MIT',
  };
}

export function scanWorkspace(check: WorkspaceCheck, manifest: ExtensionManifest, project: Project): ExtensionDiagnostic[] {
  const findings: ExtensionDiagnostic[] = [];
  for (const file of project.files) {
    if (!check.files.test(file.path)) continue;
    file.content.split(/\r?\n/).forEach((line, index) => {
      if (check.matches.test(line)) {
        findings.push({ id: manifest.id + ':' + file.path + ':' + (index + 1), extensionId: manifest.id,
          filePath: file.path, source: check.name, line: index + 1, severity: 'info', code: check.slug,
          message: check.suggestion });
      }
    });
  }
  return findings;
}
