# ADR 12: Content format version 2

Status: proposed, 2026-12-26. Requirements: R06, R21. Evidence: E1, E9.

## Context

The sample format has no page ids and no way to find blocks again after an outside edit.

## Decision

- The format in [04](../04-content-and-components.md): manifest, readable pages, block lists and one file per visual.
- Sample files are read as version 1 and upgraded.
- Unknown types, fields and newer versions are kept whole.

## Consequences

- Each page has a second small file, so that Markdown stays free of ids for ordinary text.

## Alternatives

- Ids as comments on every block: clutters the Markdown.
- All blocks in the manifest: causes conflicts between unrelated pages.
