# Package evaluation

Checked on 2026-12-26 against the npm and PyPI registries, the installed source, and the linked documentation. "Tried" means it ran in [`experiments/`](../../experiments).

## Chosen

| Need | Package | Version | Licence | Tried | Notes |
|---|---|---|---|---|---|
| Web | react, vite, typescript | 19.3.1, 8.4.6, 7.1.2 | MIT, MIT, Apache-2.0 | yes | |
| Editor | @tiptap/* | 3.35.3 | MIT | yes | Released 2026-12-18. The needed parts are all open source. |
| Editor Markdown | @tiptap/markdown | 3.35.3 | MIT | yes | [Documented as beta](https://tiptap.dev/docs/editor/markdown), one child node per table cell. Used only behind the check in ADR 2. |
| Markdown reference parser | unified, remark-parse, remark-gfm, remark-math | 11.0.5, 11.0.0, 4.0.1, 6.0.0 | MIT | yes | Stable but quiet: few releases since 2023 to 2025. |
| Live document | yjs | 13.6.33 | MIT | yes | Version 14 is a release candidate under a new name, `@y/y`. Tiptap and Hocuspocus require 13. Stay on 13. |
| Live server | @hocuspocus/server, provider | 4.11.0 | MIT | yes | Needs Node 22. Safe only with the changes in ADR 1. |
| Block merge | node-diff3 | 3.x | MIT | yes | |
| Equations | katex | 0.18.10 | MIT | yes | 0.19 is outside the range that Tiptap's math extension accepts. |
| Equation input | mathlive | 0.111.4 | MIT | no | 224 KB compressed, so it loads only when the equation editor opens. |
| Expressions | mathjs | 15.3.0 | Apache-2.0 | yes | Parser only, behind an allowlist. |
| Graphs | function-plot | 1.26.1 | MIT | yes | 67 KB. Produces SVG, so the same output is the fallback image. |
| Charts | d3 modules | 7.9.2 | ISC | no | 33 KB. Same family function-plot already uses. |
| Drawing | @excalidraw/excalidraw | 0.18.1 | MIT | yes | See concerns below. |
| Pen strokes | perfect-freehand | 1.2.3 | MIT | yes | |
| Diagrams | mermaid | 13.0.0 | MIT | yes | A major version ten days old. Pin it and read each changelog. |
| SVG safety | dompurify | 3.5.2 | MPL-2.0 or Apache-2.0 | yes | |
| Validation | zod, pydantic | 4.6.7, 2.14.4 | MIT | zod | JSON Schema generated from zod is shared with Python. |
| API | fastify | 5.12.10 | MIT | no | Chosen over Express for built-in schema validation. |
| Sign-in | better-auth | 1.7.32 | MIT | no | Candidate. Needs a security review in S1.1. |
| Database | PostgreSQL, pg | 16, 8.23.1 | PostgreSQL, MIT | yes | |
| Git | system Git | 2.43 | GPL-2.0, separate program | yes | |
| Document conversion | docling | 2.159.2 | MIT | Word, one PDF | Model weights list [CDLA-Permissive-2.0 and Apache-2.0](https://huggingface.co/docling-project/docling-models). |
| Scanned pages | rapidocr-onnxruntime | 1.4.4 | Apache-2.0 | yes | Its models are inside the package. The line now continues as `rapidocr` 3, which downloads them. |
| Speech | faster-whisper | 1.2.1 | MIT | yes | Last release 2025-10-31. Its engine, CTranslate2, was updated on 2026-12-24. |
| Note font | Kalam | | OFL-1.1 | yes | Lacks Greek and arrows, so those fall back to the readable font. |

## Not chosen

| Package | Reason |
|---|---|
| plotly.js-dist-min | 1,414 KB compressed, against 33 KB for the d3 modules needed. |
| Express | No advantage here over Fastify. |
| mammoth | Matched docling on Word structure but lost the equation. Kept only as a test comparison. |
| Caveat, Patrick Hand, Shantell Sans | Less like the reference, or no Hindi. All are OFL and could be offered later. |
| whisper.cpp | Kept as the alternative if faster-whisper disappoints on CPU. |

## Concerns to act on

- **Excalidraw brings known vulnerabilities.** `npm audit` reports 14 affected packages (9 high) in the experiment tree. All but three come through its bundled Mermaid converter and old `nanoid`. Before S2.5, replace that converter with an empty module, since InkSync does not use it, and override `nanoid`. The rest is one low-severity KaTeX issue under `remark-math`.
- **Excalidraw releases rarely:** 0.18.0 in March 2025, then 0.18.1 in April 2026. Drawings are stored in its own open format so another editor could replace it.
- **Excalidraw loads fonts from `esm.sh` unless told otherwise.** The app must host them. The content security policy blocks the CDN either way.
- **A plain install of docling is 6.7 GB** and includes 16 NVIDIA packages, almost all under a proprietary licence. The worker image must use the CPU build of PyTorch, which avoids both.
- **Peer ranges are tight.** Tiptap, Yjs and KaTeX must be upgraded together. The lockfile is committed and upgrades go through the E1 to E3 tests.

All other npm and Python packages in the experiment tree use permissive licences (MIT, ISC, BSD, Apache, MPL and similar). `khroma`, used by Mermaid, declares no licence in its metadata but ships an MIT licence file. S1.8 generates the full bill of materials.
