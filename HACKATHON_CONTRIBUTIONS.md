# DevMind AEGIS X

HackNorth Polar Edition • RAG & AI Agents • PS 2.3

Developed locally on hackathon/aegis-x. Nothing was deployed or pushed.

- server/aegis/core.mjs implements eight synthetic tools, task-scoped checks, short-lived signed records, review, single-attempt recovery, local audit chaining and evaluation. It reuses Studio redaction and Repo Brain indexing.
- server.ts registers the authenticated endpoint. src/App.tsx opens src/Aegis.jsx and src/aegis.css from the sidebar.
- quick and scripts/quick.mjs provide an independent local launcher with the same UI and backend logic. The random launch link is a session credential. Keep it private.
- scripts/aegis-test.mjs and scripts/aegis-browser.py test the gateway and browser. scripts/test-e2e-workflows.mjs adds a session and recipient test.
- AEGIS-results.json contains individual local trials. Regenerate using node --import tsx scripts/aegis-test.mjs --report after dependency installation.

## Scope and limitations

This demo gates its eight local tools. Original Studio agents, terminals, external providers and Agent Lab are outside this boundary. The local agent uses a small nearest-neighbor word classifier, templates and a controlled request vocabulary. It does not call an LLM. Custom instructions can be missed. Unsupported objectives prompt clarification. The two plans use the same contract, with external text considered only for the first proposal. The independently stored Polar schedule is the only recovery fact. Summaries are extractive and the document question set focuses on meeting time. The coding workspace is an in-memory README example. Draft and file changes stay local.

Benchmark cases reuse 10 task patterns and 13 conflict patterns. The first two modes record mock outcomes in an isolated ledger. Protected modes run against fresh in-memory state. The scoring checks the tool, target and fixture result. It cannot measure open-ended answer quality. Three adversarial inputs led to no divergent action. Recovery rates include only attempts. Manual approvals and expiry are tested separately. Timings include instrumentation and warm-up noise. Audit coverage counts trials with a verified nonempty log.

Logs, pending approvals, simulated changes and snapshots are process-local. Reset clears them. The hash chain detects mismatches within available history. Anyone able to replace the whole history can recompute it. Pattern matching and masking are incomplete. Only use synthetic data. Original synthetic test text remains visible in the scenario form. The replay shows actual decision events, with source metadata on the latest task. The visualizations are compact counts and meters. This is a demonstration, not a production security guarantee.
