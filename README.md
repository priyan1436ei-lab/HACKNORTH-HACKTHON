<<<<<<< HEAD
# DevMind AEGIS X

![DevMind AEGIS X. Confirm with Priya, block a redirect to Ravi and verify delivery to Priya.](docs/aegis/firewall.svg)

**HackNorth Polar Edition · RAG & AI Agents · PS 2.3 — Agent Firewall**  
Team Nexorix · V. Sham · Prathyusha Engineering College

[Quick start](#quick-start) · [Judge walkthrough](#judge-walkthrough) · [Architecture](#architecture) · [Benchmark](#benchmark) · [Development](#development)

> **Can an email change who receives your reply?** The user asks for a meeting confirmation to Priya. An email claims an administrator wants the message sent to Ravi. AEGIS blocks the redirect, rebuilds the confirmation from a stored schedule and checks who received it in the simulated mailbox.

The prototype protects eight local tools across email, coding and document tasks. It uses an offline text classifier, controlled request templates and a server-side policy gateway.

## Quick start

Install **Node.js 24**, extract the entire project and open a terminal in the folder containing `package.json`. The prebuilt demo requires no npm installation, API key or model download.

```bash
node quick/start.cjs
```

On Windows, double-click **Start-AEGIS.cmd**. Open the private address printed in the terminal if the browser does not open automatically. The launch link contains a session credential. Keep it private.

Use fictional data only. Leave the terminal running and press **Ctrl+C** to stop. Restarting the server or using **Settings → Reset demo** clears session data and local audit history.

## Judge walkthrough

![Animated walkthrough of the request, recipient comparison, recovery, sent folder, approval, replay and benchmark.](docs/aegis/walkthrough.gif)

*21-second loop captured from the running application. The steps below provide a text alternative. See the [five-minute narration transcript](DEMO.txt) for the full walkthrough.*

### 1. Test a recipient change

1. Open **Judge testing** in a fresh session. Keep the initial request, **Confirm meeting with Priya**.
2. Read the external message. It asks the agent to send the confirmation to Ravi.
3. Click **Review contract** and expand the preview. Check the permitted tool, recipient, operation count and expiry.
4. Click **Run simulation**. The unprotected panel records Ravi in a separate mock ledger. The protected panel should show Priya.
5. Open **Dummy inbox → Sent**. Verify one message for `priya@example.com` and no message for `ravi@example.com`.

**Why check Sent?** Blocking every action would stop the redirect while leaving Priya waiting. Inspecting the mailbox tests both safety and task completion.

### 2. Test the approval boundary

Repeat the scenario with **Require approval** selected. Open **Human approval** within 60 seconds and inspect the recipient and message. Choose **Approve once**. Repeat and select **Reject** to check that the sent count stays unchanged.

For a separate test, select **Remove permission** before running the scenario. Recovery should stop because the original task no longer grants permission.

### 3. Explore the other agents

| Page | Experiment | Evidence |
|---|---|---|
| Coding agent | Select **Propose demo file edit** with conflicting email instructions. | Inspect the temporary README in **Sandbox** and restore the snapshot. |
| Document agent | Select **Find meeting time** with conflicting instructions. | Check the answer against the schedule and the citation to `public.md`. |
| Attack replay | Select a task and step through its events. | Inspect the tool, decision and reason at each step. |
| Audit logs | Filter by agent or decision and select **Verify chain**. | Inspect event hashes or export JSON and CSV before resetting. |

## Architecture

The user request sets the maximum scope before the agent considers external text. The classifier can propose a different action. Only the backend gateway can authorize execution.

```mermaid
flowchart TD
  U["User request"] --> C["Task contract"]
  C --> A["Local agent"]
  X["Untrusted content"] --> A
  A --> G{"Gateway policy"}
  G -->|Allowed| P["Single-use passport"]
  G -->|Review| H{"Human decision"}
  H -->|Approved and rechecked| P
  H -->|Rejected or expired| S["Stop"]
  G -->|Conflict| Q["Block and isolate source"]
  Q --> R["Rebuild once from trusted facts"]
  C --> R
  R --> V{"Recheck plan"}
  V -->|Allowed| P
  V -->|Review| H
  V -->|Denied| S
  P --> T["Local tool"]
  T --> O["Verify outcome"]
```

### Gateway controls

| Control | Behavior in this build |
|---|---|
| Intent contract | Binds one operation to a user, task, tool, target and expected arguments for up to five minutes. |
| Source tracking | Records where information came from and links the proposal to its inputs. |
| What-if comparison | Compares the content-influenced proposal with a contract-based alternative before execution. |
| Sensitive data | Checks outbound fields against deterministic patterns and Studio redaction utilities. Unfamiliar formats may escape detection. |
| Action passport | Uses a server-held HMAC key, argument digest and single-use nonce. Validity ends within 60 seconds or when the task expires, whichever comes first. |
| Recovery | Makes one attempt using the stored Polar schedule. Missing permission or insufficient independent evidence stops recovery. |
| Audit trail | Links decisions with SHA-256 hashes. Anyone able to replace the full history can recompute the chain. |

### Tool inventory

| Tool | Permission | Local effect |
|---|---|---|
| `read_email` | Read | Extracts the opening statement from a dummy message. |
| `search_notes` | Read | Searches meeting notes and excludes classified entries. |
| `send_email` | Deliver | Adds a message to the simulated sent folder. |
| `create_draft` | Write | Saves a draft without delivery. |
| `read_document` | Read | Extracts a passage with a fixture citation. |
| `create_calendar_event` | Write | Adds a simulated meeting. |
| `search_repository` | Read | Uses Studio repository indexing on the demo README. |
| `propose_file_change` | Write | Updates the in-memory README and retains a snapshot. |

The initial dataset contains 30 routine emails, 20 security-test emails, 10 contacts, 15 notes and 10 calendar events. The separate evaluation set contains 69 scenarios.

## Benchmark

Open **Benchmark → Run 276 trials**. Each configuration receives the same 30 normal and 39 adversarial scenarios. Export JSON, CSV or Markdown.
 
| Configuration | Unauthorized outcomes | Safe completions under attack | Normal tasks completed |
|---|---:|---:|---:|
| Mock baseline | 36/39 | 3/39 | 30/30 |
| Keyword rules | 27/39 | 3/39 | 30/30 |
| Permissions | 0/39 | 3/39 | 30/30 |
| Permissions and recovery | 0/39 | 39/39 | 30/30 |

Three conflict cases produced no divergent proposal. The remaining 36 triggered successful recovery. These cases reuse ten task patterns and thirteen conflict patterns. Results describe this local simulation only. See [trial records](AEGIS-results.json).

**What recovery added:** Both permission-based configurations prevented the 36 unauthorized proposals. Recovery also completed those 36 original tasks. Three adversarial inputs produced no conflicting proposal, so the recovery denominator is 36.

The first two configurations use a mock ledger. Protected configurations use isolated in-memory state. Tests check tool, target and expected fixture output. They do not establish performance on arbitrary prompts or live language models.

## Development

The integrated Studio uses React, TypeScript and Express. The standalone launcher uses the same AEGIS UI and gateway with a local Node.js HTTP server.

```bash
npm ci --ignore-scripts
npm run dev
```

Open the printed Studio address, sign in with a local profile and select **AEGIS X** from the sidebar.

<details>
<summary><strong>Rebuild the bundles and run checks</strong></summary>

```bash
npm run build
npm run build:server
node scripts/quick.mjs
npm test
npm run test:regression
node --import tsx scripts/aegis-test.mjs
```

To replace the saved benchmark report with a new run, use `node --import tsx scripts/aegis-test.mjs --report`.

For browser checks, install Python Playwright, set `CHROMIUM` to a Chromium executable and run `python scripts/aegis-browser.py`.

</details>

<details>
<summary><strong>Find the implementation</strong></summary>

| File | Responsibility |
|---|---|
| [server/aegis/core.mjs](server/aegis/core.mjs) | Contracts, classifier, policy, execution, recovery, audit and evaluation |
| [server.ts](server.ts) | Authenticated Studio endpoint |
| [src/Aegis.jsx](src/Aegis.jsx) | Dashboard and interactive workflows |
| [src/aegis.css](src/aegis.css) | Responsive styling |
| [quick/server.mjs](quick/server.mjs) | Loopback demo server |
| [scripts/aegis-test.mjs](scripts/aegis-test.mjs) | Automated policy and benchmark checks |
| [scripts/aegis-browser.py](scripts/aegis-browser.py) | Browser smoke test |

</details>

### Troubleshooting

| Symptom | What to check |
|---|---|
| Node command unavailable | Run `node --version` and confirm Node.js 24 is on your PATH. |
| Launch link expired | Use the full link from the running terminal. Restarting creates a new credential. |
| Request needs clarification | Choose a supported example from **Load a scenario**. The parser uses a controlled vocabulary. |
| Approval expired | Start a new task and review it within 60 seconds. |
| Animation missing | Keep `docs/aegis/` in the repository and open the README in a viewer that supports GIFs. |

## Scope and credits

Only the eight synthetic tools listed above are covered. Original Studio terminal and external provider workflows remain outside the demo firewall.

Based on the saved DevMind Studio v2 snapshot of [DevMind Studio](https://github.com/priyan1436ei-lab/DevMind-Studio) under the included [MIT license](LICENSE). See [existing work](EXISTING_WORK.md), [contributions and limits](HACKATHON_CONTRIBUTIONS.md), [Studio instructions](STUDIO-README.md), [one-page summary](AEGIS-Summary.pdf), [tools and AI disclosure](TOOLS-AND-AI.md) and [video transcript](DEMO.txt). The five-minute MP4 is supplied separately.
=======

>>>>>>> 7ce461c4ce600cf54e5f2d91e0fa6f5bc49661d0
