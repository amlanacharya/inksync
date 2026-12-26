# Content model and component boundaries

## Files in a notebook repository

```
notebook.json                 version 2: id, title, paper, ordered pages (id, title, path)
pages/gradient.md             the readable page
pages/gradient.blocks.json    version 1: ordered block ids, types and source hashes
visuals/<block id>.json       version 2: one visual definition
assets/<name>                 fallback images and imported images
```

JSON Schemas are in [schemas/](schemas), generated from `experiments/src/content-model.ts`. They move to `packages/shared` in S1.6, the first slice that reads or writes these files.

A visual in Markdown looks like this. It reads correctly on GitHub or in a plain editor:

```markdown
<!-- inksync:begin loss -->

![Quadratic loss with its minimum at x = 2](../assets/loss.svg)

[Editable definition](../visuals/loss.json)

<!-- inksync:end loss -->
```

Mermaid and LaTeX also appear as ordinary fenced blocks between the markers. For these two the fenced block is the source, and the definition file is generated.

## Rules

1. **Nothing is dropped.** A block, type, field or version that InkSync does not know is kept whole, shown as source, and exported unchanged.
2. **Ids are stable.** After an outside edit, a block keeps its id when its text is unchanged, or when it is the only changed block between two unchanged neighbours. Otherwise it gets a new id. It never takes another block's id by guesswork.
3. **Only real edits appear in diffs.** Unchanged blocks reuse their committed bytes.
4. **Every export is read back** and compared with the live page before it is committed. A mismatch stops the commit and shows an error.
5. **Upgrades run on reading and are written on the next commit.** A newer version than the app knows is read-only.
6. **Paths stay inside the notebook.** Absolute paths, `..`, backslashes, drive letters, links and submodules are refused.

## Live document

One Yjs document per page, plus one for the notebook (title, page order, settings). Opening a page does not load the others.

| Part | Shape | Concurrent edits |
|---|---|---|
| Text | Tiptap XML fragment | Merged by character |
| Unsupported Markdown | `raw` node holding source text | Merged by character |
| Visual position | `visual` node with id and kind | Moves with the text around it |
| Parameters, captions | Map of values with revision marks | One value wins, both are shown for review |
| Mermaid, SVG and LaTeX source | Shared text, last valid preview kept | Merged by character |
| Sketch elements | Map per element, one entry per property | Different properties merge, same property as above |
| Strokes | Append-only list plus erased ids | Both kept |

## Components

```
web ──HTTP──▶ api ──▶ PostgreSQL ◀── git worker ──▶ local bare repositories ──▶ remote
 └──WebSocket─▶ live ──▶ PostgreSQL ◀── python worker (documents, speech; no network)
```

| Component | Owns | Must not |
|---|---|---|
| `packages/content` | Schemas, upgrades, Markdown import, export, block ids | Touch the network, disk or database |
| `packages/math` | Expression checking, sampling | Evaluate anything outside the allowlist |
| `apps/web` | Editing, rendering, recording | Decide permissions, contact other hosts |
| `apps/server`: api | Sign-in, permissions, jobs, search, assets | Edit page content directly |
| `apps/server`: live | Page documents, durable log, acknowledgements | Acknowledge before the log is written |
| `apps/server`: git worker | Snapshots, push, fetch, review data | Change live content, force-push |
| `apps/worker` (Python) | Turning files and audio into drafts | Publish notes, reach the network |

The three server parts are one Node program that can be started in separate roles. Jobs live in PostgreSQL and are claimed with `FOR UPDATE SKIP LOCKED`, so no queue service is needed.

## Save states shown to people

| State | Means |
|---|---|
| Saving | Edits not yet acknowledged |
| Saved | In PostgreSQL |
| Saved, Git pending | In PostgreSQL, not yet committed |
| Committed | In the local repository |
| Synced | On the remote |
| Not saved yet | Disconnected with edits in this tab |
| Needs review | Remote and local changes conflict |
