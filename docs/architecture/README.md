# InkSync architecture phase (P0)

Status: P0 is done, and P1 and P2 are built in `apps/` and `packages/`. The experiments in [`experiments/`](../../experiments) are throwaway evidence.

| Question | Document |
|---|---|
| What was unclear or contradictory, and what needs an owner decision? | [01-requirements.md](01-requirements.md) |
| Which packages hold up? | [02-packages.md](02-packages.md) |
| What could lose data or fail? | [03-risks.md](03-risks.md) |
| How is content stored, and who owns what? | [04-content-and-components.md](04-content-and-components.md), [schemas/](schemas) |
| What gets built, in which order, and how is it accepted? | [05-backlog.md](05-backlog.md) |
| How is it tested, secured and recovered? | [06-quality.md](06-quality.md) |
| What was run, and what did it show? | [07-experiments.md](07-experiments.md) |
| Why these choices? | [adr/](adr) |

## Result

The proposed stack works, with five changes that the experiments forced:

1. **Hocuspocus acknowledges edits before they are saved.** With its documented setup, an acknowledged edit was lost when the server was killed. Writing each update to PostgreSQL before the acknowledgement fixed it ([ADR 1](adr/0001-durable-live-document.md)).
2. **Tiptap's Markdown extension changes some content.** It altered 8 of 41 sample blocks, for example dropping link definitions and HTML. Each block is now checked on import and kept as source text if the editor cannot write it back ([ADR 2](adr/0002-markdown-gate.md)).
3. **An outdated browser tab can delete blocks for everyone.** This happens when the editor meets a node type it does not know. All visuals use one generic node, and outdated clients are refused ([ADR 3](adr/0003-generic-visual-node.md)).
4. **Excalidraw's own merge drops one of two concurrent edits to a shape.** Shapes are synchronised by property instead ([ADR 4](adr/0004-visual-concurrency.md)).
5. **function-plot runs text expressions through `new Function`.** It is used only with our own checked evaluator ([ADR 7](adr/0007-math-and-plots.md)).

## Not yet proven

- Speech with Hinglish and technical terms, and import of real documents. Speech was measured on 120 public English clips, half of them Indian English lectures, and PDF layout on one generated file ([results](07-experiments.md#speech-and-pdf)).
- Behaviour on real tablets and pens, and in Safari and Firefox. Pointer input was simulated in Chromium.
- Latency over a real network. Measurements are loopback only.

P1 does not depend on the first item. P3 does: slice S3.0 collects that evidence.
