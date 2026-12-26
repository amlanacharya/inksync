# ADR 9: Convert in an isolated worker, publish only after review

Status: proposed, 2026-12-26. Requirements: R19, R20. Evidence: E7.

## Context

Documents are untrusted, conversion is imperfect, and nothing may be lost silently.

## Decision

- Size, type, archive and password checks run before any converter.
- docling converts Word and PDF. InkSync reads its document structure, not its Markdown, to keep heading levels, images and page numbers.
- OCR runs only when asked, on pages with no text.
- Tracked changes, comments, equations and guessed encodings appear as warnings.
- The result is a draft. Accepting it writes all pages in one transaction under a job key, so repeating it does nothing.
- The worker container has no network, and has memory and time limits.

## Consequences

- The worker image is large, even with CPU-only PyTorch.
- Quality on real PDFs is not yet known.

## Alternatives

- mammoth or pandoc for Word: a second path to keep, and mammoth loses equations.
- Browser-side conversion: not strong enough for PDF layout.
