# ADR 2: Check every Markdown block before the editor may own it

Status: proposed, 2026-12-26. Requirements: R06, R19, R20, R21. Evidence: E1.

## Context

Tiptap's Markdown extension is beta. In E1 it changed 8 of 41 sample blocks. It dropped link definitions and HTML, and escaped footnotes.

## Decision

- On import, a page is split into blocks with remark. A block becomes rich text only if Tiptap writes it back with the same meaning, judged by the remark syntax tree.
- Every other block is a `raw` node that shows and edits its source. Footnotes, reference links and HTML start here.
- Export fixes interactions between neighbours, then reads the whole page back and compares.
- Unchanged blocks reuse the bytes from the previous commit.

## Consequences

- Some pages show source blocks until support is added, one construct at a time.
- Two parsers must be kept. remark decides what the text means, Tiptap only edits.

## Alternatives

- Tiptap alone: silent loss.
- Markdown text as the live document: exact, but gives up rich editing and structured visuals.
- ProseMirror with markdown-it, the handoff's fallback: the same loss without the check.
