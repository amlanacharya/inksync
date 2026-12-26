# ADR 8: Excalidraw for sketches, a small ink layer for handwriting

Status: proposed, 2026-12-26. Requirements: R03, R12. Evidence: E3, E6.

## Context

Sketches need shapes and connectors. Handwriting needs low delay, pressure, and strokes as plain data.

## Decision

- Sketches and wireframes use Excalidraw, stored in its own element format.
- Handwriting uses pointer events and perfect-freehand. Points are stored as x, y, pressure and time.
- Fonts are served by InkSync. Excalidraw's Mermaid converter is replaced by an empty module.
- Both load only when needed.

## Consequences

- Two drawing surfaces to maintain.
- Excalidraw is 205 KB at first load.

## Alternatives

- Excalidraw for handwriting too: mixes strokes into scene data, and shares its merge problem.
- tldraw: its licence is not open source.
- A custom shape editor: too much to build.
