# DevMind Studio v2 • validation notes

This delivery extends the previous DevMind agent workspace without changing the original GitHub repository. The verified target is the local browser edition on x86-64 Linux, Node 24.24.0, Python 3.12.16 and headless Chromium 158.0.8127.0. Automated browser tests use Playwright 1.62.0.

## Implemented and exercised

- Qwen2.5 Coder 0.5B runs through llama-cpp-python on CPU. The installer downloaded the pinned 491 MB GGUF and checked SHA-256. Clean installs reuse a verified local copy. The model is not embedded in the archive.
- Research combines model query planning, adaptive retrieval, independent parallel review, dependency traces, conflict checks and citation correction. In the synthetic gateway test the model selected the wrong passage for port 8123. The verifier found the matching config.py passage. Terms and numbers are heuristic checks. A person still needs to review the answer.
- Record app generation converts a brief to a schema, combines it with trusted project templates, runs JavaScript and HTTP/SQLite checks, and exports the app and report. A separate inventory prompt produced ItemID, ItemName, Quantity, Price and DateAdded. The exported sample was extracted and its API tests repeated.
- The numeric function workflow accepts 3–20 two-input examples. During the multiplication test the first model candidate failed. A bounded expression search recovered a multiplication formula. The test also checked a fourth pair that was not part of the prompt.
- Named knowledge bases support custom vocabulary, tool restrictions and relevance thresholds. Local English OCR extracted a port from a synthetic screenshot. File relationship tests covered transitive imports. Jobs support priority, persisted stages, cancellation and bounded retry.

## Test evidence inside the main archive

| Evidence | What to check |
| --- | --- |
| reports/first-install.log | Initial dependency install, model download and checksum |
| reports/clean/install.log | Fresh virtual environment, npm ci, compilation and model verification |
| reports/clean/lint.log, build.log and build-server.log | TypeScript, Vite/PWA and standalone server builds |
| reports/clean/test.log | 23 original workflows |
| reports/clean/test-regression.log | Provider protocols using controlled fixtures, extension behavior, routing and workspace checks |
| reports/clean/lab.log | 14 evidence, ingestion, security and recovery tests |
| reports/clean/pilot.log | 9 Autopilot tests including actual local inference |
| reports/clean/browser.log and server.log | Browser actions, generated app download and execution, console checks and intentional HTTP 403 origin rejection |
| reports/model-inventory.log and demo-retest.log | Additional generated project and fresh API run |
| reports/npm-production.json and npm-audit.json | Zero production npm findings and 14 moderate development findings, no high or critical npm findings |

## Remaining limits

The inference and generated project tests are small synthetic examples. No general accuracy, deployment reliability or arbitrary task completion claim follows from them. The generator supports one local text-record collection and bounded arithmetic functions. It cannot build arbitrary production applications on demand. OCR reads text and does not interpret diagrams. The original Studio terminal is outside the Lab parser sandbox. Local data and archives can contain source material. Use a trusted personal machine and keep exports private. The optional OpenAI connection, Windows launchers, native Electron packaging and non-Linux isolation have not been verified. The npm audit does not cover Python packages or the operating system.
