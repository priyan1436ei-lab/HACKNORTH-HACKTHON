# Tools and AI disclosure

Team Nexorix • DevMind AEGIS X • HackNorth PS 2.3

| Purpose | Tools and use |
|---|---|
| Starting code | DevMind Studio v2, based on priyan1436ei-lab/DevMind-Studio. Original MIT license retained. |
| Interface | React, JavaScript, CSS and Lucide React inside an existing TypeScript and Vite application. |
| Backend | Node.js 24, Express for Studio, built-in HTTP for the quick launcher, Node crypto for SHA-256 and HMAC. Session data lives in memory. |
| Runtime AI | A local nearest-neighbor word classifier proposes actions from synthetic content. Controlled request templates define scope. Deterministic rules enforce permissions. No external LLM, training service or real mail API is used by the demo. |
| AI assistance | OpenAI ChatGPT / Codex generated and edited implementation code, test fixtures, automated checks, documentation and demo narration text. It ran local builds and test commands. |
| Build and verification | npm, esbuild, Vite, tsx, Node assertions, Python, Playwright and Chromium. |
| Presentation | Playwright captured the running app. Python Pillow added captions. FFmpeg and Flite synthesized the narration and encoded the video. ReportLab generated the summary. |

The parent Studio includes additional optional integrations. Its full dependency list appears in package.json and package-lock.json. The synthetic benchmark does not test those external services. This disclosure covers the work performed in this session and the supplied build.
