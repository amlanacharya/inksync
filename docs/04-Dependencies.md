# Recommended packages and evaluation gates
Candidates, not installed or compatibility-tested. Pin mutually compatible versions only after spike; generate lockfiles/SBOM, review actual transitive licenses and model weights. Do not choose paid features by accident.

| Layer | Candidate | Purpose / gate |
|---|---|---|
| Web | React, TypeScript, Vite | Responsive SPA; accessibility |
| Editor | @tiptap/react, @tiptap/starter-kit, @tiptap/markdown | Rich editor and portable serialization; verify custom block roundtrip and availability/license; fallback ProseMirror + markdown-it |
| Realtime | yjs, @hocuspocus/server, @hocuspocus/provider, @tiptap/extension-collaboration | Self-hosted sync; verify durable ack and custom nodes |
| Math | katex, mathlive | Rendering and input; test malformed expressions |
| Graph | function-plot, mathjs | 2D graph and safe restricted parsing; never eval arbitrary expressions |
| Charts | plotly.js-dist-min or d3 | Data plots; choose one after bundle test |
| Canvas | @excalidraw/excalidraw | Shapes, strokes, wireframes; custom collaboration adapter needed |
| Diagrams | mermaid | Strict rendering, source retained |
| Sanitization | dompurify | SVG/HTML defense plus explicit policy and CSP |
| Validation | zod, pydantic | Versioned payload schemas |
| API | fastify or Express | HTTP, auth integration; select one |
| DB | PostgreSQL, pg | Durable logs and jobs; no extra queue required initially |
| Git | system Git via restricted process invocation | Fetch/commit/push; no shell interpolation, disable hooks/untrusted config |
| Python worker | fastapi, docling | PDF/DOCX extraction to structured content/Markdown; OCR and resource testing |
| DOCX fallback | mammoth or python-docx | Compare heading/table fidelity; not both unless needed |
| OCR | Tesseract or Docling-supported OCR | Scanned PDFs; evaluate languages and confidence |
| Speech | faster-whisper | Self-hosted ASR; CPU baseline and GPU optional |
| Speech alternative | whisper.cpp | Local/offline companion candidate |
| Browser recording | MediaRecorder, getUserMedia | Native APIs, browser codec compatibility |
| Test | vitest, playwright, pytest | Unit, multi-user browser and worker fixtures |
| Deployment | Docker Compose, Caddy | One-host deployment and HTTPS |
| Fonts | Caveat / Kalam | Handwritten appearance; verify OFL and glyph coverage |

## Official references and inspiration
Verified via web search: https://tiptap.dev/docs/hocuspocus/getting-started/overview ; https://github.com/excalidraw/excalidraw ; https://github.com/mauriciopoppe/function-plot ; https://github.com/SYSTRAN/faster-whisper ; https://docling-project.github.io/docling/v2/ ; https://github.com/openwhispr/openwhispr (inspiration for system-wide dictation, not dependency). Other candidate homepages for agent verification: https://mermaid.js.org/ ; https://katex.org/ ; https://mathlive.io/ ; https://github.com/ggerganov/whisper.cpp ; https://github.com/cure53/DOMPurify ; https://yjs.dev/ . No package was installed, benchmarked, or audited. Do not assert current versions/licenses until verified.
