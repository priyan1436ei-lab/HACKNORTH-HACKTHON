// SPDX-License-Identifier: MIT
// Copyright (c) 2026 DevMind Systems
export interface RuntimeDebugGuide {
  id: string;
  match: RegExp;
  title: string;
  action: string;
  verify: string;
}

export const runtimeDebugGuides: RuntimeDebugGuide[] = [
  { id: 'auth', match: /\b401\b|unauthori[sz]ed|invalid[_ ]api[_ ]key|authentication_error/i, title: 'Check the provider credential', action: 'Open provider settings. Select the service that issued your key, re-enter it and save.', verify: 'Send a short agent prompt with the selected provider and model.' },
  { id: 'permission', match: /\b403\b|permission[_ ]denied|insufficient[_ ]permissions/i, title: 'Check model permissions', action: 'Check which models and API operations this key can access in the provider account.', verify: 'Send a short prompt to a model enabled for this key.' },
  { id: 'quota', match: /insufficient_quota|quota exhausted|exceeded your current quota|credit balance/i, title: 'Check available API credits', action: 'Open the provider billing page and check credits and the spending limit for the project that owns the key.', verify: 'After capacity is available, submit one short request.' },
  { id: 'rate', match: /\b429\b|rate[_ -]?limit|too many requests/i, title: 'Check the request limit', action: 'Pause concurrent requests. Check request and token limits and the provider retry interval.', verify: 'Retry one request after the retry interval.' },
  { id: 'model', match: /\b404\b|model[_ ]not[_ ]found|unknown model/i, title: 'Check the endpoint and model ID', action: 'Compare the configured base URL and exact model ID with the provider settings.', verify: 'Run a short agent task using that endpoint and model.' },
  { id: 'timeout', match: /timed? ?out|etimedout|timeout/i, title: 'Isolate a slow request', action: 'Send a short prompt with the same model. For a local model, check whether it has finished loading.', verify: 'Repeat the original prompt and compare response times.' },
  { id: 'network', match: /econnrefused|enotfound|fetch failed|failed to fetch|econnreset/i, title: 'Check connectivity from the app server', action: 'Check the provider hostname and port. For a local endpoint, start the model service on the configured host.', verify: 'Retry a short agent prompt in the same DevMind session.' },
  { id: 'upstream', match: /\b(?:502|503|504)\b|service unavailable|bad gateway/i, title: 'Check service availability', action: 'Check the provider status or the local server log around the time of the failed request.', verify: 'Retry a single short request after service resumes.' },
  { id: 'context', match: /context_length_exceeded|maximum context length|context window|too many tokens/i, title: 'Reduce the prompt size', action: 'Use a smaller file selection or start a fresh chat and include only the relevant lines.', verify: 'Submit the shortened prompt with the original model.' },
  { id: 'module', match: /module_not_found|cannot find (?:module|package|native binding)|modulenotfounderror/i, title: 'Check dependency installation', action: 'Check the failing import and install the project dependencies for the current operating system.', verify: 'Restart the development server and repeat the import or build.' },
  { id: 'port', match: /eaddrinuse|address already in use/i, title: 'Resolve the port conflict', action: 'Identify the process listening on the requested port and choose a free port or stop your earlier development server.', verify: 'Restart the service and open its configured address.' },
  { id: 'null', match: /cannot read propert(?:y|ies) of (?:null|undefined)|nonetype.*has no attribute/i, title: 'Inspect the missing value', action: 'Open the first stack frame in your project and check where the missing value should have been initialized.', verify: 'Run the failing path with both missing and valid input.' },
  { id: 'payload', match: /\b400\b|invalid_request_error|unsupported parameter|invalid request body/i, title: 'Check the provider request format', action: 'Check the response details for the rejected field. Confirm the provider protocol and whether the selected model accepts system messages, temperature, and structured output.', verify: 'Test a short text-only request before enabling optional parameters.' },
  { id: 'json', match: /unexpected token.*json|unexpected end of json|invalid json|JSON\.parse|not valid JSON/i, title: 'Inspect the response before parsing JSON', action: 'Check response status, Content-Type and a redacted response sample. An HTML login page or proxy error is not a model response.', verify: 'Test both a successful JSON response and a non-JSON error response.' },
  { id: 'stream', match: /stream.*(?:disconnect|interrupt|closed|abort)|eventsource|text\/event-stream|SSE.*(?:error|fail)/i, title: 'Check the live event connection', action: 'Inspect the events request in the browser Network panel. Check session expiry, proxy buffering, and whether a reconnect reloads the latest task state.', verify: 'Disconnect and reconnect while a task runs; compare the final UI status with task history.' },
  { id: 'tls', match: /certificate|CERT_HAS_EXPIRED|UNABLE_TO_VERIFY_LEAF_SIGNATURE|self.signed/i, title: 'Check the HTTPS certificate', action: 'Check the endpoint hostname, certificate chain, system clock and trusted corporate proxy certificates. Keep certificate verification enabled.', verify: 'Repeat the connection after correcting trust or hostname configuration.' },
  { id: 'cors', match: /cors|cross.origin request blocked|access-control-allow-origin/i, title: 'Check browser origin permissions', action: 'Inspect the failed preflight request and allowed application origin. Keep private provider keys on the server side.', verify: 'Retry from the actual application origin and confirm the OPTIONS request and API request succeed.' },
  { id: 'syntax', match: /SyntaxError|TS\d{4}|unexpected token|unterminated string/i, title: 'Check the first compiler or syntax error', action: 'Open the first reported source location, inspect nearby brackets and imports, then rerun the project type check or build.', verify: 'Confirm the original error disappears before addressing downstream errors.' },
  { id: 'database', match: /SQLITE_BUSY|database is locked|connection pool.*(?:exhaust|timeout)|too many connections/i, title: 'Inspect database connection lifecycle', action: 'Check long transactions, unreleased connections and concurrent writers. Inspect the database logs before adjusting pool limits.', verify: 'Repeat the failing operation concurrently and confirm connections return to the pool.' },
  { id: 'memory', match: /heap out of memory|ENOMEM|allocation failed|outofmemoryerror/i, title: 'Measure memory during the failing operation', action: 'Check payload size and retained collections. Reproduce with a smaller input and inspect heap growth before increasing memory limits.', verify: 'Repeat the operation several times and check that memory settles instead of growing continuously.' },
];

export function matchDebugGuides(message: string): RuntimeDebugGuide[] {
  const matches = runtimeDebugGuides.filter(guide => guide.match.test(message));
  // Providers can use 429 for exhausted billing quota as well as temporary throttling.
  return matches.some(guide => guide.id === 'quota') ? matches.filter(guide => guide.id !== 'rate') : matches;
}
