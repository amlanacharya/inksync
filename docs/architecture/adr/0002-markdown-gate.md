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

## Change, 2026-12-26

Building S1.6 showed that Tiptap's Markdown writer also does not escape typed text: a paragraph reading `# x` or `$5 and $6` came back as a heading or a formula. InkSync now uses remark both to read and to write, converting its syntax tree to and from the editor's JSON (`packages/content/src/markdown.ts`). `@tiptap/markdown` is not used. The rule is unchanged: a block that cannot be written back with the same meaning is kept as source.

Colours (added after P2) are stored as names. Text colour is `<span data-color="red">`, a coloured highlight is `<mark data-color="green">`, and the yellow highlight stays `==text==`. Other HTML is still kept as source. A page's colour is in its entry in `notebook.json`. Other Markdown viewers show the words without the colour.
