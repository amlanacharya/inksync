# Product requirements
## Vision and audience
Students and collaborative learners, including ML/AI engineers, product design learners and technical self-learners. Replace the fragmented workflow of notes, calculator, diagram editor and shared docs with an open notebook. Jobs: capture a lecture, explain a mathematical concept, sketch a workflow, learn with a friend, reuse notes with AI. Non-goals: full Figma clone, executable Python, autonomous AI, enterprise project management, paid model dependency, OS-wide dictation in web MVP.

## Requirements register
| ID | Capability | MVP priority |
|---|---|---|
| R01 | Create/rename/archive/delete notebooks and pages; recover deleted items | Must |
| R02 | Typed handwriting font with readable fallback, headings/lists/tables/checklists/highlights | Must |
| R03 | Freehand mouse/touch/stylus, erase/undo, preserve strokes and manual transcription | Must |
| R04 | Page and continuous views of same ordered blocks; no duplicate notes | Must |
| R05 | Search content, titles, transcripts and captions | Must |
| R06 | Markdown import/export and Git repository-backed durable snapshots | Must |
| R07 | LaTeX inline/block equations | Must |
| R08 | 2D graphs with equations, bounds, axes, adjustable parameters | Must |
| R09 | Points, vectors, scatter/line/bar charts with original data | Must |
| R10 | Mermaid source editing, preview, errors, portable fallback image | Must |
| R11 | SVG paste/import/render/source editing and safe export | Must |
| R12 | Shapes, arrows, connectors, labels, basic wireframes and sketch canvas | Must |
| R13 | Friends collaborate live on text and supported visual blocks; presence | Must |
| R14 | Private default, invite/revoke, owner/editor/viewer | Must |
| R15 | Autosave, reconnect, conflict recovery and explicit sync state | Must |
| R16 | Named checkpoints, restore as new revision, external Git changes review | Must |
| R17 | In-app push-to-talk dictation, preview and insert at caret | Must |
| R18 | Explicit voice command mode with deterministic allowed commands | Must |
| R19 | Import TXT/MD/PDF/DOCX; preview, convert, choose destination | Must |
| R20 | Preserve source attribution, tables, images and warnings where supported | Must |
| R21 | Export Markdown, editable definitions and render fallbacks; AI-readable descriptions | Must |
| R22 | Responsive layout, keyboard access, reduced motion, font fallback | Must |
| R23 | Local/self-hosted speech recognition, no mandatory paid model | Must |
| R24 | Reusable ML and product templates | Should |
| R25 | Automatic handwriting recognition, offline editing, dedicated infinite canvas | Later |
| R26 | Optional desktop-wide dictation integration, natural-language diagram creation, MCP | Later |

## Voice capture: Wispr Flow-inspired
Microphone button or configurable in-app shortcut; hold to talk or toggle recording for accessibility. States idle → recording → transcribing → review → inserted/cancelled; show permission denied, no speech, engine unavailable, retry. Display live waveform only if actual audio levels exist; provisional transcript optional. Default raw faithful transcription; optional deterministic punctuation and whitespace cleanup. No mandatory generative model. English first; test Indian English, Hinglish and technical vocabulary before advertising accuracy. Maintain user glossary (RAG, cosine, eigenvector, nDCG). Never auto-send or execute dictated content. Capture only while visibly recording; temporary audio expires after processing/cancel; opt-in retention separate. Preserve text when insertion fails. External dictation apps can type into normal editor fields; OS-wide hotkey requires desktop companion, not browser promise.

| Spoken example | Mode | Result |
|---|---|---|
| Gradient descent minimizes a loss function | Dictation | Insert editable text at anchored caret |
| New heading: Gradient descent | Command | Preview heading insertion |
| Insert equation: y equals x squared | Command | Draft equation y=x^2 for review; supported grammar only |
| Insert graph: y equals x squared | Command | Open graph editor prefilled with y=x^2 |
| New page: Transformers | Command | Preview new page |
| Insert Mermaid | Command | Open source editor, no invented workflow |
| Undo | Command | Undo own last eligible local change |
| Delete notebook / share with everyone | Command | Not supported; no destructive action |
If uncertain, show transcript and command choices; never silently reinterpret dictation as command. Voice creates structured graphs only within supported grammar, not arbitrary natural-language reasoning. If remote edit removes target, ask where to insert.

## Import to notes
Upload or drop file → validate type/size → extract asynchronously → preview original and converted structure → choose faithful conversion or study outline → select notebook/new page(s) → confirm atomic publication → edit in handwriting view. Faithful conversion retains headings, paragraphs, lists, tables, links, images and page/section provenance when available. Study outline is deterministic heading/list organization, not AI summarization; optional later AI summarization must be clearly labeled. For scanned PDFs use opt-in local OCR with confidence/warnings, preserve page image if extraction fails. Equations/complex layouts may require manual correction; never fabricate missing text. DOCX tracked changes/comments not silently merged: warn and default to final visible text, preserve source reference. TXT encoding detection with preview. MD import retains supported constructs and unknown blocks verbatim. Reject encrypted PDFs with actionable error. Import duplicate by content hash warns but permits deliberate duplicate. Source retention opt-in; extracted assets default retained. Import jobs show queued/extracting/review/committing/complete/failed/cancelled; retry idempotently, no partial notes unless explicit partial acceptance. Do not run macros or follow embedded links. Source pages/sections referenced in output.

## Business rules
Markdown is the portable textual representation; structured visual definitions and stroke data retain editability. Font style is not content. Git contains consistent revisions, not every keystroke. Collaboration permissions enforced server-side for every write/read/export. No silent loss; unsupported constructs preserved or explicitly flagged. User owns exported files. Source and preview are synchronized through one authoritative live model, not competing editors. Delete/restore/share require appropriate permission and confirmation. AI reads authorized exported files only; no integrated assistant needed.

## Success and proposed targets
Measure notebook creation, weekly return, collaborative sessions, successful exports/imports, graph creation, dictation correction rate, and sync failures with privacy-respecting opt-in telemetry. Proposed MVP targets: 10 concurrent editors, p95 local typing response <50ms, p95 remote update <500ms on controlled network, zero acknowledged edit loss in crash tests, complete export references. Import max 25MB/200 pages, dictation max 120s per capture initially; tune after tests. These are targets, not measured results.
