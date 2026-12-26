# ADR 1: Save every edit before acknowledging it

Status: proposed, 2026-12-26. Requirements: R13, R15. Evidence: E2.

## Context

The live Yjs document is the only place content changes while people edit. Hocuspocus sends its acknowledgement after changing memory and saves about two seconds later. In E2, an acknowledged edit was lost when the server was killed.

## Decision

- Each page has an append-only log in PostgreSQL. The `beforeSync` hook writes the update and waits for the commit. Only then does Hocuspocus apply it and acknowledge.
- Appends and compaction for one page take the same lock, so compaction cannot skip an update that commits late.
- Viewer updates are ignored before the log is written.
- Import, restore and Git review write to the log first, through one shared function. They do not pass through `beforeSync`.
- Setup failures carry a reason. Only `permission_denied` stops the client. Anything else retries with a growing delay.
- "Saved" is shown only when no edit is waiting for an acknowledgement.

## Consequences

- Every edit costs one database write. At 10 editors, the 95th percentile stayed under 25 ms on loopback.
- The app depends on the order of steps inside Hocuspocus. The kill test runs on every upgrade.

## Alternatives

- Hocuspocus's own debounced store: loses acknowledged edits.
- A shorter save delay: a smaller window, but still loss.
- A custom sync server: more code for the same result.
