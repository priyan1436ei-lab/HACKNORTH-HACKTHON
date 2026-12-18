// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
/**
 * DevMind Studio — Built-in Bug Detection, Debugging & Code Recommendation Engine
 * Offline-first knowledge dataset & AST/heuristic pattern matcher for real-world software defects.
 */

export type BugCategory = 'security' | 'runtime' | 'performance' | 'reliability' | 'quality';
export type BugSeverity = 'critical' | 'high' | 'medium' | 'low';

export interface BugKnowledgeEntry {
  id: string;
  cwe?: string;
  category: BugCategory;
  severity: BugSeverity;
  title: string;
  tag: string;
  description: string;
  whyIsItBad: string;
  howToFind: string;
  howToClear: string;
  badCodeExample: string;
  goodCodeExample: string;
  detectionRegex: RegExp;
  autoFix?: (matchText: string) => string;
}

export interface CodeBugRecommendation {
  id: string;
  ruleId: string;
  filePath: string;
  line: number;
  snippet: string;
  severity: BugSeverity;
  category: BugCategory;
  title: string;
  explanation: string;
  resolutionGuide: string;
  suggestedPatch: {
    original: string;
    replacement: string;
  };
}

export const BUG_KNOWLEDGE_DATASET: BugKnowledgeEntry[] = [
  {
    id: 'DEVMIND-SEC-001',
    cwe: 'CWE-89',
    category: 'security',
    severity: 'critical',
    title: 'Raw SQL String Interpolation (SQL Injection)',
    tag: 'SQLi',
    description: 'Direct concatenation or template literal substitution of untrusted input into a SQL query string.',
    whyIsItBad:
      'Allows external attackers to manipulate the SQL statement logic, bypass authentication, extract sensitive database rows, or wipe tables via stacked queries.',
    howToFind:
      'Search for SQL keywords (SELECT, INSERT, UPDATE, DELETE) concatenated with variables (+, string formatting, or ${var}).',
    howToClear:
      'Use parameterized queries with placeholder syntax ($1, ?, or named parameters) supported by pg, Prisma, Knex, or TypeORM.',
    badCodeExample: `const query = \`SELECT * FROM users WHERE email = '\${email}' AND password = '\${pwd}'\`;\nconst result = await db.query(query);`,
    goodCodeExample: `const query = 'SELECT * FROM users WHERE email = $1 AND password_hash = $2';\nconst result = await db.query(query, [email, hashedPwd]);`,
    detectionRegex: /(?:SELECT|INSERT|UPDATE|DELETE|FROM)\s+[^;`'"]*?\$\{[a-zA-Z0-9_.]+\}/i,
  },
  {
    id: 'DEVMIND-SEC-002',
    cwe: 'CWE-798',
    category: 'security',
    severity: 'critical',
    title: 'Hardcoded Fallback Credentials or Private Keys',
    tag: 'Hardcoded Secret',
    description: 'Embedding secret tokens, JWT signing secrets, or private API credentials as string literals in code.',
    whyIsItBad:
      'Source code is stored in version control (git), CI logs, and client bundles. Hardcoded secrets are leaked permanently and cannot be rotated without code deployment.',
    howToFind:
      'Audit default fallback patterns like `process.env.SECRET || "supersecret"` or literals matching token formats.',
    howToClear:
      'Enforce mandatory environment variables that throw during boot if missing, and store production secrets in secret managers.',
    badCodeExample: `const JWT_SECRET = process.env.JWT_SECRET || 'devmind-insecure-fallback-secret-12345';`,
    goodCodeExample: `const JWT_SECRET = process.env.JWT_SECRET;\nif (!JWT_SECRET) throw new Error('FATAL: JWT_SECRET environment variable is missing.');`,
    detectionRegex: /process\.env\.[A-Z0-9_]*(?:SECRET|KEY|PASSWORD|TOKEN)\s*\|\|\s*['"][^'"]{4,}['"]/i,
  },
  {
    id: 'DEVMIND-SEC-003',
    cwe: 'CWE-347',
    category: 'security',
    severity: 'critical',
    title: 'Insecure JWT Signature Verification (alg: "none")',
    tag: 'JWT Alg None',
    description: 'Allowing unverified or unsigned JWT tokens by permitting the "none" algorithm or missing algorithm pinning.',
    whyIsItBad:
      'Attackers can forge arbitrary claims (admin=true, user_id=1) by generating unsigned tokens with "alg": "none" in the header.',
    howToFind:
      'Inspect jwt.verify calls for missing algorithms option or presence of "none".',
    howToClear:
      'Explicitly pin the allowed algorithm, such as algorithms: ["HS256"] or ["RS256"].',
    badCodeExample: `const decoded = jwt.verify(token, secret, { algorithms: ['none', 'HS256'] });`,
    goodCodeExample: `const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] });`,
    detectionRegex: /algorithms\s*:\s*\[[^\]]*?['"]none['"][^\]]*?\]/i,
  },
  {
    id: 'DEVMIND-SEC-004',
    cwe: 'CWE-328',
    category: 'security',
    severity: 'high',
    title: 'Broken Cryptographic Hash Algorithm (MD5 / SHA1)',
    tag: 'Weak Hash',
    description: 'Using legacy MD5 or SHA1 hash functions for password storage or digital signatures.',
    whyIsItBad:
      'MD5 and SHA-1 have proven collision vulnerabilities and are trivial to crack with rainbow tables and modern GPUs in seconds.',
    howToFind:
      'Look for crypto.createHash("md5") or crypto.createHash("sha1").',
    howToClear:
      'Use modern salted adaptive key derivation functions like bcrypt, argon2id, or scrypt.',
    badCodeExample: `const hash = crypto.createHash('md5').update(password).digest('hex');`,
    goodCodeExample: `const hash = await argon2.hash(password, { type: argon2.argon2id });`,
    detectionRegex: /createHash\s*\(\s*['"](?:md5|sha1)['"]\s*\)/i,
  },
  {
    id: 'DEVMIND-SEC-005',
    cwe: 'CWE-208',
    category: 'security',
    severity: 'high',
    title: 'Non-Constant-Time Secret Comparison (Timing Attack)',
    tag: 'Timing Attack',
    description: 'Comparing authentication tokens, HMAC signatures, or passwords using standard equality (=== or ==).',
    whyIsItBad:
      'Standard string comparison aborts early on the first mismatched character, leaking the secret byte-by-byte via timing side-channels.',
    howToFind:
      'Check routes where API keys, webhook signatures, or session tokens are checked with `===`.',
    howToClear:
      'Use `crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))` with equal buffer lengths.',
    badCodeExample: `if (userToken === expectedToken) { return grantAccess(); }`,
    goodCodeExample: `const valid = crypto.timingSafeEqual(Buffer.from(userToken, 'utf8'), Buffer.from(expectedToken, 'utf8'));`,
    detectionRegex: /(?:token|secret|hmac|signature|password)\s*===\s*(?:expected|target|correct|stored)/i,
  },
  {
    id: 'DEVMIND-SEC-006',
    cwe: 'CWE-532',
    category: 'security',
    severity: 'medium',
    title: 'Sensitive Credential Leakage in Application Logs',
    tag: 'Log Leak',
    description: 'Logging request bodies, authentication headers, or passwords directly to console.log / stdout.',
    whyIsItBad:
      'Log aggregators (Datadog, CloudWatch, Sentry) retain logs across many engineers, exposing user credentials in plain text.',
    howToFind:
      'Search for `console.log` statements referencing `password`, `token`, `secret`, or `req.body`.',
    howToClear:
      'Sanitize or mask request bodies before logging, or use structured loggers with redactors.',
    badCodeExample: `console.log('Login attempt for:', req.body.email, 'password:', req.body.password);`,
    goodCodeExample: `console.log('Login attempt for:', req.body.email, '[CREDENTIALS_REDACTED]');`,
    detectionRegex: /console\.(?:log|info|warn|error)\s*\([^)]*?(?:password|req\.body|secret|token)[^)]*?\)/i,
  },
  {
    id: 'DEVMIND-BUG-007',
    category: 'runtime',
    severity: 'high',
    title: 'Unchecked Null / Undefined Nested Property Access',
    tag: 'Null Pointer',
    description: 'Accessing deep object properties without optional chaining (?.) or defensive null checks.',
    whyIsItBad:
      'Throws `TypeError: Cannot read properties of undefined` in production, causing runtime crashes or 500 internal server errors.',
    howToFind:
      'Look for long chains like `data.response.user.profile.name` on API response payloads.',
    howToClear:
      'Use TypeScript optional chaining `data?.response?.user?.profile?.name ?? "Anonymous"`.',
    badCodeExample: `const userName = response.data.user.profile.displayName;`,
    goodCodeExample: `const userName = response?.data?.user?.profile?.displayName ?? 'Anonymous';`,
    detectionRegex: /[a-zA-Z0-9_]+\.[a-zA-Z0-9_]+\.[a-zA-Z0-9_]+\.[a-zA-Z0-9_]+/i,
  },
  {
    id: 'DEVMIND-BUG-008',
    category: 'runtime',
    severity: 'medium',
    title: 'Floating Unhandled Promise (Missing await / catch)',
    tag: 'Floating Promise',
    description: 'Calling an asynchronous function returning a Promise without awaiting or attaching a .catch handler.',
    whyIsItBad:
      'Rejections trigger UnhandledPromiseRejection, race conditions, or unpersisted mutations without error logs.',
    howToFind:
      'Inspect async calls inside event handlers or Express routes that lack `await` or `.catch()`.',
    howToClear:
      'Either `await asyncFn()` inside an async block or `void asyncFn().catch(handleError)`.',
    badCodeExample: `const handleSubmit = () => {\n  saveUserData(payload);\n  setDone(true);\n};`,
    goodCodeExample: `const handleSubmit = async () => {\n  try {\n    await saveUserData(payload);\n    setDone(true);\n  } catch (err) {\n    showError(err);\n  }\n};`,
    detectionRegex: /(?:^|\s)(?:fetch|save[A-Z]\w*|update[A-Z]\w*|delete[A-Z]\w*)\s*\([^;)]*\);/m,
  },
  {
    id: 'DEVMIND-PERF-009',
    category: 'performance',
    severity: 'medium',
    title: 'Quadratic O(N²) Loop / Array Lookups Inside Iteration',
    tag: 'O(N²) Perf',
    description: 'Calling array.find(), array.filter(), or array.includes() inside an outer loop over a large collection.',
    whyIsItBad:
      'Causes exponential latency spikes when collections grow from 10 items to 10,000 items, locking the UI thread.',
    howToFind:
      'Look for `.map((x) => otherList.find((y) => y.id === x.id))` pattern.',
    howToClear:
      'Index the secondary list into a Map or Set before the loop for O(1) lookups: `const map = new Map(list.map(i => [i.id, i]))`.',
    badCodeExample: `return users.map(user => ({\n  ...user,\n  role: roles.find(r => r.id === user.roleId)\n}));`,
    goodCodeExample: `const roleMap = new Map(roles.map(r => [r.id, r]));\nreturn users.map(user => ({\n  ...user,\n  role: roleMap.get(user.roleId)\n}));`,
    detectionRegex: /\.map\s*\([^)]*?\.(?:find|filter|some)\s*\(/i,
  },
  {
    id: 'DEVMIND-QUAL-010',
    category: 'quality',
    severity: 'low',
    title: 'Dangerous eval() / Function() Dynamic Code Execution',
    tag: 'Code Injection',
    description: 'Using eval() or new Function() to execute arbitrary string expressions.',
    whyIsItBad:
      'Creates severe arbitrary code execution vulnerabilities, disables V8 compiler optimizations, and breaks minifiers.',
    howToFind:
      'Scan for `eval(` or `new Function(`. ',
    howToClear:
      'Parse data using JSON.parse() or a dedicated sandbox / safe expression evaluator (e.g., mathjs).',
    badCodeExample: `const parsed = eval('(' + jsonString + ')');`,
    goodCodeExample: `const parsed = JSON.parse(jsonString);`,
    detectionRegex: /(?:eval\s*\(|new\s+Function\s*\()/i,
  },
];

/**
 * Scans workspace files against the curated bug dataset
 * and generates actionable recommendations with before/after diffs.
 */
export function analyzeProjectBugs(
  files: Array<{ path: string; content: string }>
): CodeBugRecommendation[] {
  const recommendations: CodeBugRecommendation[] = [];

  for (const file of files) {
    if (!file.content) continue;
    const lines = file.content.split('\n');

    for (const rule of BUG_KNOWLEDGE_DATASET) {
      for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
        const lineText = lines[lineIdx];
        if (rule.detectionRegex.test(lineText)) {
          recommendations.push({
            id: `rec_${rule.id}_${file.path.replace(/[^a-zA-Z0-9]/g, '_')}_L${lineIdx + 1}`,
            ruleId: rule.id,
            filePath: file.path,
            line: lineIdx + 1,
            snippet: lineText.trim(),
            severity: rule.severity,
            category: rule.category,
            title: rule.title,
            explanation: rule.whyIsItBad,
            resolutionGuide: rule.howToClear,
            suggestedPatch: {
              original: lineText,
              replacement: `// [DevMind Fix: ${rule.id} ${rule.tag}]\n` + lineText,
            },
          });
          // Limit to max 3 findings per rule per file to prevent noise
          if (recommendations.filter((r) => r.ruleId === rule.id && r.filePath === file.path).length >= 3) {
            break;
          }
        }
      }
    }
  }

  return recommendations;
}
