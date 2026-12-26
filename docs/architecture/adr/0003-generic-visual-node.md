# ADR 3: Use one editor node for all visuals, and refuse outdated clients

Status: proposed, 2026-12-26. Requirements: R13, R15, R21. Evidence: E3.

## Context

The Yjs binding removes nodes that the local editor schema does not know, and the removal syncs to everyone. In E3, an older client deleted a plot simply by editing the page.

## Decision

- All visuals are one `visual` node with an id and a kind. Unknown kinds show a placeholder and remain in place.
- The client sends its schema version when it connects. If it is older than the document, the server refuses it with `client_outdated` and the page asks for a reload.
- A new node type raises the schema version.

## Consequences

- The editor cannot check visual contents. The content package does that.

## Alternatives

- One node per visual type: needs a version change for every new visual.
