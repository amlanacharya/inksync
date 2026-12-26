# Experiment results

Run on 2026-12-26 in one Linux container (4 CPU cores, 15 GB memory, no GPU), Node 22.24, PostgreSQL 16.16, Chromium. Raw output is in [`experiments/results/`](../../experiments/results).

| # | Question | Result |
|---|---|---|
| E1 | Does Markdown survive the editor? | Not with Tiptap alone. With the check: yes, for every sample page, all ordered pairs of blocks, and 300 random six-block pages. |
| E2 | Are acknowledged edits safe? | Not with the stock setup. With the log: 0 of 1,598 acknowledged edits lost over 12 forced kills. |
| E3 | Do concurrent visual edits survive? | Yes with property-level data. An outdated client deletes unknown node types unless they share one generic node. |
| E4 | Does Git sync recover and refuse to overwrite? | Yes, for stops between steps, repeated pushes, stale workers, divergence and restore. |
| E5 | Are formulas and voice commands safe? | Yes: 24 hostile or invalid formulas refused, and commands only ever produce a preview. |
| E6 | Are visuals safe and local in the browser? | Yes: 12 hostile SVGs and 6 hostile diagrams ran nothing and contacted nothing. Mouse, touch and pen strokes captured. |
| E7 | Do documents convert? | Word: yes. Scanned page: yes, on one clean sample. PDF layout: **not run**. |
| E8 | Which font? | Kalam: open licence, ligatures, Hindi. |
| E9 | Does the content model hold the examples? | Yes, upgraded from version 1 with no field lost. |
| — | Speech recognition | **Not run**: model files were unreachable. |

## Problems the experiments found

- The first exporter merged neighbouring lists that used different markers.
- A rule on the first line was read back as front matter. Testing every pair of blocks caught it.
- The first formula check accepted `constructor` and `toString`, because it looked names up on an ordinary object.
- The first path check refused Hindi file names, because vowel signs are not letters in Unicode.
- DOMPurify's XML mode silently removes `viewBox`, which breaks scaling. Its HTML mode keeps it.
- The Hocuspocus client does not reconnect a single closed document, and ignores `connect()` called straight after `disconnect()`.
- Encoding detection guessed wrongly on a short French sample. The import screen therefore needs an encoding choice.
- docling writes a level 1 Word heading as level 2 in Markdown. Its document structure has the right level, so InkSync reads that instead.

## Measurements

| Measure | Value | Target |
|---|---|---|
| Remote update, 2 editors, 95th percentile | 4.8 ms (120 samples) | under 500 ms |
| Remote update, 10 editors, 95th percentile | 11.4 ms (5,400 samples) | under 500 ms |
| Revoked editor cut off | 56 ms (1 sample) | prompt |
| 500 strokes, 30,000 points | 605 KB in Yjs | |

These are loopback times with small documents. They show that writing before acknowledging is affordable. They do not show that the targets are met on a real network.

## Limits

- Killing the server process is not the same as losing power. That case relies on PostgreSQL's own guarantees.
- Fixtures are synthetic. Real lecture PDFs and Word files will be harder.
- Pen and touch events were simulated.

## Running them

See [`experiments/README.md`](../../experiments/README.md).

## Speech and PDF

Run later than the rest, once the model hosts could be reached.

faster-whisper on 4 CPU cores, int8, beam 5, 60 clips per set. Lower is better in both columns.

| Model | Speech | Words wrong | Seconds of work per second of audio |
|---|---|---|---|
| base.en | Read English (LibriSpeech, one speaker) | 8.6% | 0.14 |
| base.en | Indian English lectures (NPTEL, 60 speakers) | 16.7% | 0.15 |
| small.en | Read English | 4.6% | 0.32 |
| small.en | Indian English lectures | 15.5% | 0.30 |

- small.en takes twice as long and is barely better on Indian English. The model choice (D6) stays open until technical terms are measured.
- NPTEL transcripts write numbers and symbols differently from the model, which counts as errors. The true rate is probably lower, by an unknown amount.
- small.en was timed while other light work ran, so its speed is slightly pessimistic.
- Not measured: Hinglish, the effect of a glossary, noisy rooms, and larger models.

docling converted a generated two-page PDF with the right headings, table, page numbers and an image placeholder. It took 132 seconds including the model download. Real documents, scans and multi-column pages are not tested.

Source: `experiments/python/measure_speech.py`, `experiments/results/e11-speech.json`, `e7-pdf-import.json`.
