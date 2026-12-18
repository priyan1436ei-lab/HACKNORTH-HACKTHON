# DevMind Studio v2 • Agent Lab and Autopilot

This local web edition extends priyan1436ei-lab/DevMind-Studio at commit 900f1c06647753ac76b511f5ae36044ab900f3ab. The original MIT license is included. See UPSTREAM.md for background on the underlying workbench. Use the instructions here for the integrated launch.

## Install

Use Node.js 24 with npm, 64-bit Python 3.12 and pip. Installation needs Internet access to npm, PyPI, GitHub releases and Hugging Face. Use a 64-bit x86 PC. Allow several GB of free space for tools, packages and the local model. Linux workers require libseccomp.so.2 (Debian package libseccomp2). Use an ordinary personal account and a writable directory. Extract the entire ZIP before launching. Run commands from that folder.

On Windows, use Install.cmd once and Start-Agent-Lab.cmd thereafter. Both require the Python launcher and Node on PATH. These scripts target the browser edition. Windows and native Electron packaging have not been validated.

On Linux, run the following.

```sh
python3.12 -m venv .venv
.venv/bin/python install.py
.venv/bin/python start.py
```

The package includes a prebuilt web client and Node server. The installer uses the lockfile, skips npm lifecycle scripts (including Electron binary download), checks TypeScript and rebuilds both production bundles. The installer downloads and verifies a 491 MB Qwen2.5 Coder GGUF file in ~/.devmind-models. Future launches reuse it. Local Agent Lab tasks need no API key, Ollama or cloud database. The optional cloud mode uses a separately configured key. Node's original provider integrations are optional. For these, copy .env.example to .env and set only the provider settings you need. Keep this file private. The starter fixes the two ports. Ctrl+C stops both services.

## Autopilot quick start

From a local profile, open Agent Lab in the top toolbar, then select Autopilot. The three workflows below use a real local model by default. The other Tasks tab provides fast deterministic checks.

| Workflow | Try this | Result |
| --- | --- | --- |
| Research indexed files | In Knowledge, add lab/demo/config.py and gateway.py. Ask “What port does the gateway listen on?” | A draft, source passage, caution, workflow trace and report ZIP. Check the citation against the file. |
| Build a record app | Use Engineering and enter “Build a library book tracker. Fields: Title, Author, Year” | A local Python/SQLite project with browser UI, source, tests and setup instructions. Extract the output ZIP and run python app.py. Visit http://127.0.0.1:8088. |
| Generate a numeric Python function | Enter “Multiply two numbers” with examples [[2,3,6],[4,5,20],[-1,8,-8]] | The solver checks the formula against every row, tries bounded alternatives on failure and exports a Python function with tests. |

Use Knowledge → Create a knowledge base for a custom research domain. Add related terms on the same row, one group per line. Knowledge → Show dependencies displays detected file relationships. Text in PNG and JPEG screenshots can be indexed using local English OCR. The synthetic image under lab/fixtures is available to try.

Only Engineering allows project and function generation. Projects implement one record collection with text fields, search and create/read/update/delete operations. Use an explicit Fields list for predictable columns. Generated apps have no accounts, external integrations or production deployment. The numeric workflow handles two inputs and basic arithmetic only. Passing examples cannot prove a formula matches the intended rule. Research outputs always require human review.

The local 0.5B model is small. It can select poor search terms, give irrelevant answers or misinterpret requests. Review its output. Workspace preferences apply to new jobs. Changing a base while it is being used can invalidate queued work. Retry to capture a new source snapshot. Pausing and cancelling prevent pending results from being committed. An in-flight model process may finish before the worker becomes free.

## Existing workbench and evidence checks

1. Visit http://127.0.0.1:3000, select Local Profile, enter a display name and create the profile.
2. Select Agent Lab in the toolbar. It opens http://127.0.0.1:7319/ in a new tab. The Lab has separate local storage shared by all local workbench profiles.
3. Open Knowledge, select the three synthetic files under lab/demo and click Index files. Upload only trusted, nonconfidential documents. File identity is the base plus filename. Select distinct names for files from different folders.
4. In Search, try “login” with semantic and keyword modes. In Tasks, submit “gateway port” with the evidence tool. Follow the stages, expand a citation and look for 8123. Save the report. Check Memory and Audit.
5. For a repair example, create a text file called hello.py containing the next two lines, then index it.

```text
def hello()
    return 4
```

Select python-check and hello.py, then queue “hello syntax”. Review the proposed colon change. Approving updates only the indexed copy and queues a second syntax check. Knowledge → Undo last change restores the previous file version. No source file is modified on your computer.

## Tests and evidence

Run npm test and npm run test:regression after building. Run .venv/bin/python lab/test_lab.py and .venv/bin/python lab/test_pilot.py for the synthetic and actual CPU model suites. To repeat all automated checks on a fresh install, install requirements-qa.txt in the virtual environment and run python -m playwright install chromium with that environment active. Run python verify.py. You can point CHROME_PATH at a compatible Chromium binary and QA_PYTHON at a separate Python with Playwright installed. Stop any existing instance before testing. The harness starts fresh temporary databases and exercises both servers. npm test may contact the public extension marketplace.

See reports/clean for captured output, reports/npm-audit.json for the full npm audit and reports/npm-production.json for runtime dependencies. See lab/requirements-model.txt for the model source and checksum. Synthetic results are not a production accuracy benchmark. See ARCHITECTURE.md and TROUBLESHOOTING.md for boundaries.
