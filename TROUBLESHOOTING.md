# Troubleshooting

- If npm fails, confirm node -v reports 24.x and npm is on PATH. Use install.py from this directory. Keep package-lock.json intact.
- If Python cannot import numpy, pypdf or docx, run install.py through the same virtual environment as start.py. python-docx supplies docx. On Linux ensure libseccomp2 is installed. A missing filter library fails the worker.
- If the toolbar link fails, launch start.py instead of npm start. Verify ports 3000 and 7319 are free. Open the numeric loopback address, not a network hostname. Refresh a stale PWA after closing older tabs.
- If no evidence appears, check the active knowledge base, index a text-based source, and try a distinctive symbol. For a failed task add relevant evidence and click retry. Review conflicting settings using citations. A changed index invalidates old repair proposals.
- Folder uploads do not preserve paths. Rename duplicate basenames. Convert legacy encodings to UTF-8. Split large documents. Encrypted PDFs, images and malformed JSON are unsupported.
- If browser QA fails, check reports/clean/browser.log and reports/clean/server.log. A 403 from the deliberate cross-origin denial test is expected. Install Playwright Chromium or supply CHROME_PATH. The browser test uses a synthetic local profile.

## Autopilot

- During first install, allow the full Qwen file to finish downloading. If interrupted, run install.py again. For a restricted network, supply the exact verified file named in lab/requirements-model.txt and point the DEVMIND_MODEL process variable at its absolute path. The installer checks the digest.
- Use Python 3.12 x64 on Linux glibc or Windows x64. ARM, macOS, 32-bit Python and machines without compatible CPU instructions were not tested. The llama-cpp wheel is provided through a pinned GitHub release URL.
- The saved preferences are part of model prompts. Clear them under Autopilot to remove unwanted instructions. Use a new knowledge base to isolate unrelated data. Small models are more reliable with short, direct prompts.
- An image needs legible English text and must be PNG or JPEG up to 2 MB and six megapixels. OCR is not image understanding. For scans, export individual pages as images.
- A 'review' result is intentional. Check the actual passages. A 'failed' job has a trace. A 'built' result means the limited generated tests passed. Review the included scope and test additional cases.
- The two 127.0.0.1 services and generated apps are private to the machine, not to one signed-in user. Stop them on shared machines. Do not run untrusted code through the original terminal.
