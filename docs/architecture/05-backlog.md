# Implementation backlog

Each slice is one or a few pull requests that end in a working demonstration. A slice is done when its acceptance tests pass in continuous integration, its failure cases have been shown, and this table is updated with a link to the evidence.

No dates are given. Order comes from dependencies.

## P1: personal notebook

| Slice | Delivers | Requirements | Depends on | Demonstration | Tests | Failure cases | Rollback |
|---|---|---|---|---|---|---|---|
| S1.1 | Workspace, sign-in and owner check | R14 | - | Sign in, create an empty notebook, second user gets "not found" | T18 | Wrong password, expired session | Remove the deployment |
| S1.2 | Create, rename, archive, delete and recover notebooks and pages | R01 | S1.1 | Delete a page, recover it, order unchanged | T01 | Name clash, recovery after the period | Soft delete only, so data stays |
| S1.3 | Typed notes with headings, lists, tables, checklists, highlights, note font and readable font | R02, R22 | S1.2 | Write a page by keyboard only, switch fonts | T01, T16 | Font fails to load | Feature flag |
| S1.4 | Durable live document with save states | R15 | S1.3 | Kill the server while typing, reload, nothing acknowledged is missing | T08, T19 | Database down, disk full, dropped connection | Log replays into the previous version |
| S1.5 | Page and continuous view | R04 | S1.3 | Switch twice, content and order identical, long table not cut | T01 | Block taller than a page | View setting only |
| S1.6 | Markdown import and zip export | R06, R21 | S1.4 | Import the sample, export, open in a plain editor | T15 | Unsupported block, missing asset | Export does not change content |
| S1.7 | Local Git snapshots | R06, R15 | S1.6 | Kill the worker between steps, history has one commit | T08 | Disk full, stale worker | Turn the worker off, content stays in the database |
| S1.8 | Search titles and text, continuous integration, licence report | R05 | S1.4 | Find a word on a page added a moment ago | T01 | No results, index rebuild | Index can be rebuilt |

### Built so far

- **S1.1**: `apps/server/tests/api.test.ts`, "S1.1" tests in `apps/web/tests/notebook.spec.ts`. Not done: password reset. Needs mail or an owner command.
- **S1.2**: "S1.2" tests in both.
- **S1.3**: "S1.3" and "R22" browser tests. Not done: real devices, Safari and Firefox.
- **S1.4**: `page-store.test.ts`, "S1.4" browser tests, including five kills in a row. Not done: disk full. A database that refuses writes stands in for it.
- **S1.5**: "S1.5" browser test. Not done: print to paper.
- **S1.6**: `packages/content/tests`, `apps/server/tests/content.test.ts`, "S1.6" browser test. Imports make a new notebook at once; preview and destination come with S3.3.
- **S1.7**: "S1.7" server tests. The worker runs inside the server process. Not done: disk full.
- **S1.8**: "S1.8" server tests and `npm run licences`.
- **S2.1**: "S2.x" browser tests. Equations have no fallback picture, since Markdown readers show the formula itself.
- **S2.2 to S2.4**: browser tests and `render.spec.ts`. Plots are drawn by InkSync, not function-plot ([ADR 7](adr/0007-math-and-plots.md)).
- **S2.5**: "S2.5" browser test and `visuals.test.ts`. A wireframe is a sketch with a screen size; it has no ready-made parts.
- **S2.6**: "S2.6" browser test with a mouse. Not done: a real tablet and pen.
- **S2.7**: "S2.7" browser test and the content import tests.
- **S2.8**: "S2.6 and S2.8" browser test.


## P2: visual learning

| Slice | Delivers | Requirements | Depends on | Demonstration | Tests | Failure cases | Rollback |
|---|---|---|---|---|---|---|---|
| S2.1 | Visual block frame: insert, caption, description, fallback image, stale state | R21, R22 | S1.6 | Insert, export, reopen | T05 | Unknown kind, failed render | Unknown kinds stay as placeholders |
| S2.2 | Equations inline and block | R07 | S2.1 | Type LaTeX, see an error, fix it | T03 | Invalid LaTeX | As S2.1 |
| S2.3 | Graphs with parameters and sliders | R08 | S2.2 | a=2, b=1, x=3 gives 8 on plot and readout | T03 | Invalid formula, empty domain | As S2.1 |
| S2.4 | Points, vectors and charts with data | R09 | S2.1 | Paste data, change chart type, data unchanged | T03 | Missing or text values | As S2.1 |
| S2.5 | Sketches and wireframes with the shared Excalidraw adapter | R12, R13 | S2.1 | Two tabs move and relabel one shape, both edits stay | T05, T07 | Adapter mismatch: fall back to one editor at a time | Stored in open format |
| S2.6 | Handwriting with erase, undo and transcription | R03, R21 | S2.1 | Write on a real tablet, erase, reopen | T02 | Palm contact, lost pointer | As S2.1 |
| S2.7 | Mermaid and SVG with source editing | R10, R11 | S2.1 | Break the source, last good picture stays and is marked | T04, T17 | Hostile or oversized source | As S2.1 |
| S2.8 | Search captions and descriptions | R05 | S1.8, S2.6 | Find a graph by its caption, and handwriting by its transcription | T01 | Index rebuild | Index can be rebuilt |

## P3: capture

| Slice | Delivers | Requirements | Depends on | Demonstration | Tests | Failure cases | Rollback |
|---|---|---|---|---|---|---|---|
| S3.0 | Measure speech and PDF conversion on real samples | R19, R23 | - | Published results for each language and document type | T10, T12 | Targets missed: change model or engine | Evidence only |
| S3.1 | Recording and local transcription | R17, R23 | S3.0, S1.4 | Record, review, insert at the saved position | T10, T16 | Denied microphone, silence, engine off, target removed | Turn the worker off, typing unaffected |
| S3.2 | Voice commands | R18 | S3.1, S2.3 | Same phrase in both modes | T11 | Ambiguous or refused phrase | Feature flag |
| S3.3 | Import text and Markdown with preview and destination | R19, R20 | S1.6 | Wrong encoding corrected in preview | T12, T14 | Duplicate, cancel, repeat | Published pages can be deleted |
| S3.4 | Import Word and PDF in the isolated worker | R19, R20 | S3.0, S3.3 | Compare side by side, accept, sources shown | T12, T13, T17 | Password, corrupt, oversize, timeout | As S3.3 |
| S3.5 | Scanned pages on request | R19, R20 | S3.4 | Low confidence marked, page image kept | T13 | Unreadable page | As S3.3 |

## P4: shared release

| Slice | Delivers | Requirements | Depends on | Demonstration | Tests | Failure cases | Rollback |
|---|---|---|---|---|---|---|---|
| S4.1 | Invite, roles and revoke | R14 | S1.4 | Revoked friend loses access while the page is open | T06, T18 | Expired link, last owner | Remove members |
| S4.2 | Presence and live editing for text | R13 | S4.1 | Two people type at once and see each other | T06 | Slow or lost connection | Presence is not stored |
| S4.3 | Conflict notices for visuals | R13, R15 | S4.2, S2.5 | Same parameter changed twice, both values offered | T07 | Target deleted | Notice only |
| S4.4 | Connect a Git remote, push, states | R06, R15 | S1.7, S4.1 | Wrong token, fix it, push continues | T08, T19 | Expired token, remote gone | Disconnect, local history stays |
| S4.5 | Review outside changes | R06, R16 | S4.4 | Edit on GitHub and locally, merge or cancel | T09 | Unsafe repository, both sides changed | Cancel leaves both sides as they were |
| S4.6 | Named checkpoints and restore | R16 | S1.7 | Restore last week as a new revision | T08 | Missing asset | Restore the later revision |
| S4.7 | Release checks: load, restore drill, security, accessibility | R14, R15, R22 | S4.1, S4.2, S4.3, S4.4, S4.5, S4.6, S3.2, S3.5, S2.7, S2.8, S1.5 | All MVP tests on a clean install | T16, T17, T18, T19 | Any failure stops the release | Previous release and backup |

## P5: later

| Slice | Delivers | Requirements | Depends on | Demonstration | Tests | Failure cases | Rollback |
|---|---|---|---|---|---|---|---|
| S5.1 | Templates | R24 | S4.7 | Insert, change, export | T20 | Older template version | Templates are copies |
| S5.2 | Offline editing, handwriting recognition, infinite canvas | R25 | S4.7 | Specified when approved | - | - | - |
| S5.3 | Desktop dictation, diagrams from language, MCP | R26 | S4.7 | Specified when approved | - | - | - |

## Traceability

| Requirement | Priority | Slices | Tests |
|---|---|---|---|
| R01 | Must | S1.2 | T01 |
| R02 | Must | S1.3 | T01, T16 |
| R03 | Must | S2.6 | T02 |
| R04 | Must | S1.5 | T01 |
| R05 | Must | S1.8, S2.8 | T01 |
| R06 | Must | S1.6, S1.7, S4.4, S4.5 | T08, T09, T15, T19 |
| R07 | Must | S2.2 | T03 |
| R08 | Must | S2.3 | T03 |
| R09 | Must | S2.4 | T03 |
| R10 | Must | S2.7 | T04, T17 |
| R11 | Must | S2.7 | T04, T17 |
| R12 | Must | S2.5 | T05, T07 |
| R13 | Must | S2.5, S4.2, S4.3 | T05, T06, T07 |
| R14 | Must | S1.1, S4.1, S4.7 | T06, T16, T17, T18, T19 |
| R15 | Must | S1.4, S1.7, S4.3, S4.4, S4.7 | T07, T08, T16, T17, T18, T19 |
| R16 | Must | S4.5, S4.6 | T08, T09 |
| R17 | Must | S3.1 | T10, T16 |
| R18 | Must | S3.2 | T11 |
| R19 | Must | S3.0, S3.3, S3.4, S3.5 | T10, T12, T13, T14, T17 |
| R20 | Must | S3.3, S3.4, S3.5 | T12, T13, T14, T17 |
| R21 | Must | S1.6, S2.1, S2.6 | T02, T05, T15 |
| R22 | Must | S1.3, S2.1, S4.7 | T01, T05, T16, T17, T18, T19 |
| R23 | Must | S3.0, S3.1 | T10, T12, T16 |
| R24 | Should | S5.1 | T20 |
| R25 | Later | S5.2 | With specification |
| R26 | Later | S5.3 | With specification |

Tests are the T01 to T20 scenarios in [06-Acceptance.md](../06-Acceptance.md). A test listed on several slices is run in the part that applies, then in full in the last of them.

`experiments/tests/e10-traceability.test.ts` checks that every requirement and test is covered and that dependencies have no cycles.

## First slice

S1.1 to S1.4 form the first demonstration: sign in, create a notebook, write a page, kill the server, and find the page intact.
