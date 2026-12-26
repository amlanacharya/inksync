# ADR 10: Local speech recognition, literal dictation, commands that only propose

Status: proposed, 2026-12-26. Requirements: R17, R18, R23. Evidence: E5 for commands only.

## Context

Speech must work without a paid service, and a misheard word must never change a notebook.

## Decision

- Audio goes to the Python worker on the same host. faster-whisper is the candidate engine. It ran faster than real time on 4 CPU cores ([measurements](../07-experiments.md#speech-and-pdf)).
- Dictation text is inserted exactly as reviewed, at the position saved when recording began. If that position is gone, the person is asked.
- Commands are a separate mode with a fixed list. They only produce a preview.
- A phrase that does not match completely shows the transcript and choices.
- Audio is deleted when accepted or cancelled, and after 15 minutes at most.
- Model files are downloaded only when the operator asks.

## Consequences

- Accuracy and speed are unknown. This decision stays open until they are measured on English, Indian English and technical terms.

## Alternatives

- The browser's speech API: may send audio to a third party.
- whisper.cpp: tested next if faster-whisper is too slow on CPU.
