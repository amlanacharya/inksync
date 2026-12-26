# ADR 6: Show imported and generated visuals only as images

Status: proposed, 2026-12-26. Requirements: R10, R11. Evidence: E6.

## Context

SVG and Mermaid can carry scripts, links and network requests.

## Decision

- SVG is cleaned with DOMPurify in HTML mode, plus rules against outside references. The person sees what was removed, and the original is kept as source.
- The result is shown through `<img>`, where browsers switch off scripts and loading.
- Mermaid runs in strict mode with HTML labels off, and settings in the source cannot change that. Its output passes through the same cleaning.
- The page policy allows no `unsafe-eval`, no outside hosts and no frames.

## Consequences

- Links inside diagrams do not work.
- Inline styles stay allowed, because Excalidraw and KaTeX need them.

## Alternatives

- Cleaned SVG placed in the page: relies on the cleaner alone.
- A sandboxed frame for each visual: strong, but slow on pages with many visuals.
