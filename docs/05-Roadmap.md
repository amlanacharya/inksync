# Delivery roadmap and backlog
P0 (validation): design prototype and ADRs; spike Markdown custom block roundtrip, Yjs two-client persistence, Git divergence, SVG sanitization, CPU ASR, Docling sample extraction. Exit: evidence and decisions recorded, no known data-loss blocker.
P1 (personal vertical slice): R01 R02 R04 R05 R06 R15 R22; create notebook → write → persist → Git snapshot → export; both layouts. Exit: restart and roundtrip tests.
P2 (visual): R03 R07–R12 R21; equation/graph/shape/Mermaid/SVG/handwriting; stable identifiers and fallback assets. Exit: export and reopen preserve definitions.
P3 (capture): R17–R20 R23; push-to-talk, command allowlist, source import pipeline, review and retry. Exit: audio and import tests with no silent losses.
P4 (shared release): R13–R16 plus all earlier requirements; invite, presence, durable collaboration, Git restore, authorization and recovery. Exit: complete MVP acceptance matrix. Design collaboration in P0 and use shared model throughout earlier phases.
P5 (enhancements): R24–R26; templates, recognition, offline sync, optional desktop companion/MCP. No automatic scope expansion.

Agent workstreams: product/UX (screen states and usability), editor/format (serialization and visual nodes), collaboration/Git (durability and permissions), capture/import (workers and review), QA/security (negative and recovery tests). Coordinate via approved contracts and fixtures; integrate small changes, avoid divergent duplicate models. Gate release on tests not calendar. For each story use: requirement ID, user value, dependencies, acceptance scenarios, failure states, test evidence, rollback. No duration estimates without team capacity.
