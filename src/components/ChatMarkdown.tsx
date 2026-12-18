// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface ChatMarkdownProps {
  content: string;
}

/** Renders inline bold (**...**) and code (`...`) spans safely as React nodes without raw HTML injection. */
function renderInlineTokens(text: string, keyPrefix: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      tokens.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-[var(--ink-primary)]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="px-1 py-0.5 mx-0.5 rounded bg-[var(--surface-canvas)] border border-[var(--border-hairline)] font-mono text-[11px] text-[var(--accent-primary)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIdx = regex.lastIndex;
    idx += 1;
  }

  if (lastIdx < text.length) {
    tokens.push(text.slice(lastIdx));
  }
  return tokens;
}

const FencedCodeBlock: React.FC<{ lang: string; code: string }> = ({ lang, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard may be restricted in headless contexts
    }
  };

  return (
    <div className="my-2 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-canvas)] overflow-hidden">
      <div className="px-2.5 py-1 border-b border-[var(--border-hairline)] bg-[var(--surface-subtle)] flex items-center justify-between text-[10px] font-mono text-[var(--ink-muted)]">
        <span>{lang || 'code'}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)] transition-colors"
        >
          {copied ? <Check className="w-3 h-3 text-[var(--status-success)]" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-2.5 text-[11px] font-mono leading-relaxed overflow-x-auto text-[var(--ink-primary)]">
        {code}
      </pre>
    </div>
  );
};

/** Renders Markdown chat replies cleanly using structured React elements (XSS-safe). */
export const ChatMarkdown: React.FC<ChatMarkdownProps> = ({ content }) => {
  const parts: React.ReactNode[] = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let blockIdx = 0;
  let match: RegExpExecArray | null;

  const pushTextBlock = (raw: string, baseKey: string) => {
    const lines = raw.split(/\r?\n/);
    let listItems: { ordered: boolean; items: string[] } | null = null;

    const flushList = (endKey: string) => {
      if (!listItems) return;
      const Tag = listItems.ordered ? 'ol' : 'ul';
      parts.push(
        <Tag
          key={`${baseKey}-list-${endKey}`}
          className={`${listItems.ordered ? 'list-decimal' : 'list-disc'} pl-4 my-1 space-y-0.5`}
        >
          {listItems.items.map((item, i) => (
            <li key={i} className="leading-relaxed">
              {renderInlineTokens(item, `${baseKey}-li-${endKey}-${i}`)}
            </li>
          ))}
        </Tag>
      );
      listItems = null;
    };

    lines.forEach((line, lineIdx) => {
      const trimmed = line.trim();
      const bulletMatch = trimmed.match(/^[-*]\s+(.+)$/);
      const numMatch = trimmed.match(/^\d+\.\s+(.+)$/);

      if (bulletMatch) {
        if (!listItems || listItems.ordered) {
          flushList(`b-${lineIdx}`);
          listItems = { ordered: false, items: [] };
        }
        listItems.items.push(bulletMatch[1]);
        return;
      }
      if (numMatch) {
        if (!listItems || !listItems.ordered) {
          flushList(`n-${lineIdx}`);
          listItems = { ordered: true, items: [] };
        }
        listItems.items.push(numMatch[1]);
        return;
      }

      flushList(`f-${lineIdx}`);
      if (!trimmed) {
        parts.push(<div key={`${baseKey}-sp-${lineIdx}`} className="h-1.5" />);
        return;
      }
      const h3Match = trimmed.match(/^###\s+(.+)$/);
      const h2Match = trimmed.match(/^##\s+(.+)$/);
      const h1Match = trimmed.match(/^#\s+(.+)$/);
      if (h3Match || h2Match || h1Match) {
        const headingText = (h3Match || h2Match || h1Match)![1];
        parts.push(
          <div
            key={`${baseKey}-h-${lineIdx}`}
            className="font-semibold text-[var(--ink-primary)] mt-1.5 mb-0.5 text-[12.5px]"
          >
            {renderInlineTokens(headingText, `${baseKey}-ht-${lineIdx}`)}
          </div>
        );
        return;
      }
      parts.push(
        <p key={`${baseKey}-p-${lineIdx}`} className="leading-relaxed break-words">
          {renderInlineTokens(line, `${baseKey}-pt-${lineIdx}`)}
        </p>
      );
    });
    flushList('end');
  };

  while ((match = fenceRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      pushTextBlock(content.slice(lastIndex, match.index), `txt-${blockIdx}`);
    }
    parts.push(
      <FencedCodeBlock
        key={`code-${blockIdx}`}
        lang={match[1] || 'text'}
        code={match[2].replace(/\r?\n$/, '')}
      />
    );
    lastIndex = fenceRegex.lastIndex;
    blockIdx += 1;
  }

  if (lastIndex < content.length) {
    pushTextBlock(content.slice(lastIndex), `txt-tail-${blockIdx}`);
  }

  return <div className="space-y-1 text-xs">{parts}</div>;
};
