# Requirements reconciliation

R01 to R26 are taken as approved. Nothing is removed. The items below are places where the handoff disagrees with itself or leaves a gap, with the reading used in the backlog.

## Reconciled

| # | Conflict or gap | Reading used |
|---|---|---|
| C1 | S02 shows an "offline" state, but offline editing is R25 (later). R15 still requires reconnecting without silent loss. | Edits made during a dropped connection stay in the open tab and sync on reconnect. The state reads "Not saved yet". Closing the tab then shows a browser warning. Surviving a closed tab offline is R25. |
| C2 | P4 is "complete MVP acceptance matrix", but T20 tests R24, which is in P5 and only a Should. | T20 moves to P5. It does not block the MVP. |
| C3 | R05 searches transcripts and captions, which do not exist until P2 and P3. | P1 delivers titles and text. Each later slice adds its own text to search. |
| C4 | R14 (roles) is in P4, but every read and write must be authorised. | Every P1 table and route carries an owner check. P4 adds more roles, not a new mechanism. |
| C5 | Mermaid source appears in a Markdown fence and in `visuals/*.mmd`. | The fence is the source. The definition file is generated from it. If an outside edit makes them differ, both versions go to review. |
| C6 | The example manifest lists page paths. The contract asks for ids independent of filenames. | The example is read as version 1 and upgraded to version 2, which has both. |
| C7 | A page carries a `revision`, but writing it into files would change every file on every snapshot. | The revision is stored in the database and in the commit message, not in content files. |
| C8 | Erased strokes: "preserve strokes" and "tombstone erasure". | The live document can undo an erase. Exports contain visible strokes only. Git history keeps older ones. |
| C9 | T08 needs Git push recovery, but Git remotes arrive with P4. | P1 covers the local commit half. P4 repeats T08 in full with a remote. |
| C10 | Telemetry is described under success measures but has no requirement id. | Not built. It needs its own requirement first. |
| C11 | "Preserve original on import" and "source retention is opt-in". | Converted text and images are kept. The original file is deleted after publishing unless the person ticks "keep original". |
| C12 | Hold to talk is required, and so is keyboard access. | Both hold and toggle exist from the first version, with toggle as the accessible default. |

## Decisions for the owner

Each has a default that work can continue on. "Needed by" is the first slice where changing it becomes expensive.

| # | Decision | Default | Needed by |
|---|---|---|---|
| D1 | Licence for this repository. It is public with no licence, so nobody may legally reuse it yet. | MIT | Before outside contributions |
| D2 | How people sign in. The handoff does not say. | Email and password, with invite links the owner copies. No mail server needed. | S1.1 |
| D3 | How InkSync gets access to a Git remote. | Any HTTPS remote with a token limited to one repository. A GitHub App can follow; each self-hosted server would have to register its own. | S4.4 |
| D4 | How long things are kept. | Deleted pages and notebooks: 30 days. Audio: deleted when the transcript is accepted or cancelled, 15 minutes at most. Original documents: not kept. | S1.2, S3.1, S3.4 |
| D5 | Is automatic handwriting recognition needed at launch? | No. It stays in R25, with manual transcription at launch. | S2.6 |
| D6 | Which speech model is the default, and which hardware is the minimum. | Decide from measurements, not before. | S3.1 |
| D7 | Note font. | Kalam. It is closest to the reference image and the only candidate that also covers Hindi. | S1.3 |

The MIT default is compatible with every package chosen in [02-packages.md](02-packages.md). On 2026-12-26 the owner accepted the defaults for D1, D2, D4 and D7 by starting P1 with them. D3, D5 and D6 are still open.
