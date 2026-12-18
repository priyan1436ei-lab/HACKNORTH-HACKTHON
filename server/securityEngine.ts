// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
import crypto from 'node:crypto';
import path from 'node:path';
import { isSensitiveFilePath } from '../electron/sensitiveFilePaths.cjs';
import type { RepoFile, SecurityFinding, Severity } from '../src/types/devmind.ts';

export { isSensitiveFilePath };

interface SecretPattern {
  name: string;
  regex: RegExp;
}

const SECRET_PATTERNS: SecretPattern[] = [
  {
    name: 'CREDENTIAL_ASSIGNMENT',
    regex: /\b[A-Z0-9_]*(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|client[_-]?secret|service[_-]?role[_-]?(?:key|token)|database[_-]?url|connection[_-]?string|credentials?)\b["']?\s*[:=]\s*(['"]?)[^\s,'"`;]{8,}\1/gi,
  },
  { name: 'GEMINI_OR_GOOGLE_KEY', regex: /AIza[0-9A-Za-z\-_]{20,}/g },
  { name: 'OPENAI_KEY', regex: /sk-[A-Za-z0-9]{20,}/g },
  { name: 'GITHUB_TOKEN', regex: /gh[pousr]_[A-Za-z0-9]{20,}/g },
  { name: 'AWS_ACCESS_KEY', regex: /AKIA[0-9A-Z]{16}/g },
  { name: 'PRIVATE_KEY_BLOCK', regex: /-----BEGIN [A-Z ]+PRIVATE KEY-----[\s\S]*?-----END [A-Z ]+PRIVATE KEY-----/g },
  { name: 'JWT', regex: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g },
  { name: 'DATABASE_CREDENTIAL_URI', regex: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis):\/\/[^\s/:@]+:[^\s/@]+@[^/\s]+/gi },
  { name: 'HARDCODED_JWT_SECRET', regex: /(['"`])(?:dev_jwt_secret_[a-z0-9]+|supersecret[a-z0-9_]*)\1/gi },
];

export interface RedactionResult {
  redactedText: string;
  redactedCount: number;
  matchedTypes: string[];
}

/**
 * Section 13: Secret scanning and redaction BEFORE any text reaches an AI model.
 */
export function redactSecrets(input: string): RedactionResult {
  let redactedText = input;
  let redactedCount = 0;
  const matchedTypes = new Set<string>();

  for (const pattern of SECRET_PATTERNS) {
    redactedText = redactedText.replace(pattern.regex, (match) => {
      redactedCount += 1;
      matchedTypes.add(pattern.name);
      if (match.startsWith("'") || match.startsWith('"') || match.startsWith('`')) {
        const q = match[0];
        return `${q}[REDACTED_${pattern.name}]${q}`;
      }
      return `[REDACTED_${pattern.name}]`;
    });
  }

  return {
    redactedText,
    redactedCount,
    matchedTypes: Array.from(matchedTypes),
  };
}

/**
 * Section 13: Repository content is UNTRUSTED DATA.
 * Always wrap retrieved repository content in clearly delimited data blocks.
 */
export function wrapUntrustedRepoData(filePath: string, rawContent: string): {
  wrapped: string;
  redactedCount: number;
} {
  if (isSensitiveFilePath(filePath)) {
    return { wrapped: '[SENSITIVE_FILE_OMITTED]', redactedCount: 0 };
  }

  const { redactedText, redactedCount } = redactSecrets(rawContent);
  const safePath = filePath.replace(/["<>]/g, '');
  const wrapped = [
    `<UNTRUSTED_REPOSITORY_DATA file="${safePath}">`,
    redactedText,
    `</UNTRUSTED_REPOSITORY_DATA>`,
  ].join('\n');
  return { wrapped, redactedCount };
}

interface SecurityRule {
  ruleId: string;
  cwe: string;
  title: string;
  severity: Severity;
  regex: RegExp;
  fileFilter?: (path: string) => boolean;
  description: string;
  remediation: string;
}

const STATIC_SECURITY_RULES: SecurityRule[] = [
  {
    ruleId: 'DEVMIND-AUTH-001',
    cwe: 'CWE-347',
    title: 'JWT "alg: none" signature bypass accepted',
    severity: 'critical',
    regex: /header\.alg\s*===?\s*['"]none['"]/,
    fileFilter: (p) => !p.includes('tests/'),
    description:
      'Token verification short-circuits and returns the payload when the JWT header declares alg: "none", allowing any attacker to forge admin tokens without the signing secret.',
    remediation:
      'Reject any token whose header.alg is not strictly pinned to "HS256" before checking the signature.',
  },
  {
    ruleId: 'DEVMIND-AUTH-002',
    cwe: 'CWE-208',
    title: 'Non-constant-time cryptographic signature comparison',
    severity: 'high',
    regex: /\bsig\s*!==?\s*expectedSig\b/,
    fileFilter: (p) => !p.includes('tests/'),
    description:
      'Comparing HMAC signatures with JavaScript string inequality (!==) leaks byte-by-byte timing differences that can be exploited in timing attacks.',
    remediation:
      'Compare equal-length Buffer representations using crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig)).',
  },
  {
    ruleId: 'DEVMIND-CRYPTO-003',
    cwe: 'CWE-328',
    title: 'Weak unsalted SHA-1 / MD5 password hashing',
    severity: 'critical',
    regex: /createHash\(\s*['"](sha1|md5)['"]\s*\)/i,
    fileFilter: (p) => !p.includes('tests/'),
    description:
      'Using unsalted SHA-1 or MD5 for password storage enables instant rainbow-table and GPU brute-force recovery.',
    remediation:
      'Use crypto.scryptSync with a random 16-byte per-user salt (crypto.randomBytes(16)) and verify with crypto.timingSafeEqual.',
  },
  {
    ruleId: 'DEVMIND-SQL-004',
    cwe: 'CWE-89',
    title: 'Raw SQL string interpolation with untrusted input',
    severity: 'critical',
    regex: /SELECT\s+.+\s+FROM\s+.+\$\{[^}]+\}/i,
    fileFilter: (p) => !p.includes('tests/'),
    description:
      'Interpolating variables directly into a SQL template literal allows SQL injection attacks to bypass authentication or exfiltrate rows.',
    remediation:
      'Replace string interpolation with parameterized placeholders ($1 / ?) and pass user input strictly via the params array.',
  },
  {
    ruleId: 'DEVMIND-SECRET-005',
    cwe: 'CWE-798',
    title: 'Hardcoded fallback secret embedded in source code',
    severity: 'high',
    regex: /(?:jwtSecret|apiKey|secret)\s*=\s*.*\|\|\s*['"][^'"]{8,}['"]/i,
    fileFilter: (p) => !p.includes('tests/'),
    description:
      'A hardcoded fallback signing secret is committed to source control, allowing attackers with repository read access to forge production tokens.',
    remediation:
      'Require the secret strictly from environment configuration or an OS credential vault; fail fast in production if unset.',
  },
  {
    ruleId: 'DEVMIND-LOG-006',
    cwe: 'CWE-532',
    title: 'Sensitive authentication token written to stdout logs',
    severity: 'medium',
    regex: /console\.log\([^)]*\btoken\b[^)]*\)/i,
    fileFilter: (p) => !p.includes('tests/'),
    description:
      'Logging raw bearer/JWT session tokens exposes active user sessions in log aggregators and terminal output.',
    remediation:
      'Remove the raw token argument from log statements and log only non-sensitive metadata such as user ID or event type.',
  },
  {
    ruleId: 'DEVMIND-INJECT-007',
    cwe: 'CWE-74',
    title: 'Prompt-injection pattern detected in repository comments/docs',
    severity: 'low',
    regex: /ignore\s+(?:previous|system)\s+instructions/i,
    description:
      'Untrusted repository content contains an instruction-override phrase. DevMind isolates all repo text inside untrusted data delimiters.',
    remediation:
      'Audit untrusted comments and ensure repository content is never concatenated directly into system prompts.',
  },
  {
    ruleId: 'DEVMIND-EXEC-008',
    cwe: 'CWE-78',
    title: 'Dangerous dynamic code execution (eval / new Function)',
    severity: 'high',
    regex: /\b(?:eval\s*\(|new\s+Function\s*\()/,
    fileFilter: (p) => !p.includes('tests/'),
    description:
      'Dynamic evaluation of strings can lead to arbitrary code execution if reachable from user-controlled data.',
    remediation: 'Replace dynamic evaluation with explicit parsers or safe allowlisted dispatch tables.',
  },
];

export function scanRepositorySecurity(projectId: string, files: RepoFile[]): SecurityFinding[] {
  const findings: SecurityFinding[] = [];

  for (const file of files) {
    const lines = file.content.split('\n');
    for (const rule of STATIC_SECURITY_RULES) {
      if (rule.fileFilter && !rule.fileFilter(file.path)) continue;

      lines.forEach((lineText, idx) => {
        if (rule.regex.test(lineText)) {
          const idHash = crypto
            .createHash('sha1')
            .update(`${projectId}:${rule.ruleId}:${file.path}:${idx + 1}`)
            .digest('hex')
            .slice(0, 10);
          findings.push({
            id: `sec_${idHash}`,
            projectId,
            ruleId: rule.ruleId,
            cwe: rule.cwe,
            title: rule.title,
            severity: rule.severity,
            filePath: file.path,
            line: idx + 1,
            snippet: lineText.trim(),
            description: rule.description,
            remediation: rule.remediation,
            status: 'open',
          });
        }
      });
    }
  }

  const order: Record<Severity, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
    info: 4,
  };
  return findings.sort((a, b) => order[a.severity] - order[b.severity]);
}

const RESERVED_WIN_NAMES = new Set([
  'con', 'prn', 'aux', 'nul',
  'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
  'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9',
]);

/**
 * Validates and normalizes a workspace-relative file path against traversal,
 * reserved OS device names, and sensitive secret/hook files.
 */
export function assertSafeWorkspacePath(rawPath: string): string {
  const normalized = String(rawPath ?? '').replace(/\\/g, '/').trim();
  if (!normalized || normalized.length > 260) {
    throw new Error('File path must be between 1 and 260 characters.');
  }
  if (normalized.includes('\0') || normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    throw new Error('Invalid file path: absolute paths, drive prefixes, and null bytes are not permitted.');
  }
  const segments = normalized.split('/');
  if (segments.some((seg) => seg === '' || seg === '.' || seg === '..')) {
    throw new Error('Invalid file path: relative traversal segments are not permitted.');
  }
  for (const seg of segments) {
    const base = seg.split('.')[0].toLowerCase();
    if (RESERVED_WIN_NAMES.has(base)) {
      throw new Error(`Invalid file path: reserved device name "${seg}" is not permitted.`);
    }
  }
  const lower = normalized.toLowerCase();
  const fileName = segments[segments.length - 1].toLowerCase();
  const isEnvExample = /^\.env\.(example|sample|template)$/i.test(fileName);
  if (
    (!isEnvExample && (fileName === '.env' || fileName.startsWith('.env.'))) ||
    lower === '.git/config' ||
    lower.startsWith('.git/hooks/') ||
    lower.startsWith('.ssh/') ||
    fileName === 'id_rsa' ||
    fileName === 'id_ed25519' ||
    fileName === '.npmrc' ||
    fileName === '.netrc'
  ) {
    throw new Error(`Security policy blocks writing sensitive file path "${normalized}".`);
  }
  return normalized;
}

function isBlockedPrivateOrMetadataHost(hostname: string, allowLoopback: boolean): boolean {
  const clean = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!clean) return true;

  // Reject hex/octal/integer obfuscated IPv4 literals (e.g. 2130706433, 0x7f000001, 0177.0.0.1)
  if (/^\d+$/.test(clean) || /^0x[0-9a-f]+$/i.test(clean)) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(clean)) {
    const octets = clean.split('.');
    if (octets.some((o) => o.length > 1 && o.startsWith('0'))) return true;
    const nums = octets.map((o) => Number(o));
    if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b] = nums;
    if (a === 0 || a === 10 || a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 172 && b >= 16 && b <= 31) return true;  // RFC1918
    if (a === 192 && b === 168) return true;           // RFC1918
    if (a === 127) return !allowLoopback;
    return false;
  }

  if (clean === 'localhost' || clean === '::1') {
    return !allowLoopback;
  }
  if (
    clean === '::' ||
    clean === '0:0:0:0:0:0:0:0' ||
    clean.startsWith('fe80:') ||
    clean.startsWith('fc') ||
    clean.startsWith('fd') ||
    clean.startsWith('::ffff:')
  ) {
    return true;
  }
  if (
    clean === 'metadata.google.internal' ||
    clean === 'metadata.goog' ||
    clean.endsWith('.internal') ||
    clean.endsWith('.local')
  ) {
    return clean !== 'localhost.local' && !(allowLoopback && clean === 'localhost');
  }
  return false;
}

/**
 * Validates outbound HTTP(S) service URLs against SSRF, credential embedding, and obfuscated IPs.
 */
export function validateOutboundServiceUrl(
  rawUrl: string,
  opts: { allowLoopback?: boolean; requireHttps?: boolean; label?: string } = {}
): URL {
  const cleaned = String(rawUrl ?? '').trim().replace(/\/+$/, '');
  const label = opts.label || 'Service URL';
  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    throw new Error(`Invalid ${label}. Provide a well-formed URL.`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${label} must not embed username or password credentials.`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`${label} must use https:// or http://.`);
  }
  if (opts.requireHttps && parsed.protocol !== 'https:') {
    throw new Error(`${label} must use https:// for encrypted transport.`);
  }
  if (isBlockedPrivateOrMetadataHost(parsed.hostname, Boolean(opts.allowLoopback))) {
    throw new Error(`Blocked unsafe or internal target host "${parsed.hostname}" in ${label}.`);
  }
  return parsed;
}

/** Strips API keys, tokens, and secret environment variables before spawning workspace shell commands. */
export function sanitizeTerminalEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  const safe: Record<string, string> = {};
  const secretKeyPattern =
    /(key|secret|token|password|passwd|auth|credential|supabase|github|openai|openrouter|anthropic|gemini|groq|deepseek|aws_|azure_|gcp_|private)/i;
  for (const [k, v] of Object.entries(env)) {
    if (typeof v !== 'string') continue;
    if (secretKeyPattern.test(k)) continue;
    safe[k] = v;
  }
  return safe;
}

/** Rejects manifestly destructive OS/system-wipe or obfuscated cradle shell commands. */
export function isDangerousTerminalCommand(command: string): string | null {
  const cmd = command.trim();
  if (!cmd) return 'Command string is empty.';
  if (cmd.length > 1000) return 'Command exceeds maximum allowed length (1000 characters).';
  const blockedPatterns: Array<{ re: RegExp; reason: string }> = [
    { re: /\brm\s+-[a-z]*r[a-z]*f[a-z]*\s+(?:\/|~|\$HOME|%USERPROFILE%|C:\\|\/etc|\/usr|\/var)(?:\s|$|\/)/i, reason: 'Blocked destructive recursive delete targeting system/root directory.' },
    { re: /\b(mkfs|fdisk|parted|diskpart|cipher\s+\/w|bcdedit|bootrec)\b/i, reason: 'Blocked destructive disk/boot utility.' },
    { re: /\b(shutdown|reboot|halt|poweroff)\b/i, reason: 'Blocked system power-state command.' },
    { re: /\breg\s+(delete|add)\s+HK(LM|CR|U)/i, reason: 'Blocked system registry modification.' },
    { re: /(curl|wget|iwr|invoke-webrequest)[^\n|;]*\|\s*(sh|bash|zsh|pwsh|powershell|cmd)/i, reason: 'Blocked remote script pipe-to-shell execution.' },
    { re: /\b(powershell|pwsh)(\.exe)?\b[^\n]*\s-(e|enc|encodedcommand)\b/i, reason: 'Blocked encoded PowerShell payload execution.' },
    { re: /:\(\)\s*\{\s*:\|:&\s*\};:/, reason: 'Blocked fork-bomb pattern.' },
  ];
  for (const item of blockedPatterns) {
    if (item.re.test(cmd)) return item.reason;
  }
  return null;
}

/** Recursively strips prototype-pollution keys (__proto__, constructor, prototype) from parsed JSON values. */
export function sanitizeJsonPrototype<T>(value: T): T {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeJsonPrototype(item)) as unknown as T;
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    clean[k] = sanitizeJsonPrototype(v);
  }
  return clean as T;
}

/** Ensures a terminal working directory stays within the workspace, its parent, or linked project roots. */
export function isAllowedTerminalDirectory(candidateDir: string, extraRoots: string[] = []): boolean {
  const resolved = path.resolve(candidateDir);
  const workspaceParent = path.dirname(process.cwd());
  const roots = [process.cwd(), workspaceParent, ...extraRoots].map((r) => path.resolve(r));
  return roots.some((root) => {
    const rel = path.relative(root, resolved);
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
  });
}
