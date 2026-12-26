# ADR 4: Synchronise visuals by property, and show real conflicts

Status: proposed, 2026-12-26. Requirements: R03, R08, R12, R13. Evidence: E3, E6.

## Context

Writing a whole object loses one of two concurrent edits. E3 shows it for plain objects, and E6 shows it for Excalidraw's own merge function.

## Decision

- Sketch elements are maps with one entry per property.
- Strokes are only added. Erasing records the id in a separate map.
- Each parameter write names the revision it replaced. If it did not see the current one, both values go to a review notice while the page shows one of them.
- Undo covers only the person's own changes.

## Consequences

- Excalidraw needs an adapter that turns its changes into property writes. This is the largest unbuilt piece, so S2.5 starts with it.
- Moving and resizing one shape at the same time merges both, which can look odd but loses nothing.

## Alternatives

- Excalidraw's `reconcileElements`: drops one edit.
- Locking a visual while someone edits it: safe, and kept as the fallback if the adapter fails its tests.
