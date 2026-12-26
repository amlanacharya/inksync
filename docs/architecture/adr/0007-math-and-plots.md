# ADR 7: Check formulas ourselves, and give function-plot a finished function

Status: proposed, 2026-12-26. Requirements: R07, R08, R09. Evidence: E5, E6.

## Context

function-plot compiles text through `new Function`. The page policy blocks that, and allowing it would weaken the whole app.

## Decision

- mathjs parses the text. A short allowlist accepts numbers, named parameters, arithmetic and 20 functions.
- function-plot receives a JavaScript function and draws SVG. The same SVG becomes the fallback image.
- Formulas are limited to 500 characters and 200 parts, and plots to 5,000 samples.
- Charts use d3 modules. Data is stored with the chart.

## Consequences

- Interval sampling is not available, so sharp jumps may be drawn as steep lines. Values outside the domain are gaps.
- mathjs adds 190 KB, loaded only on pages with plots.

## Alternatives

- Allowing `unsafe-eval`: weakens protection everywhere.
- Plotly: about 40 times larger than the d3 modules.

## Change, 2026-12-26

Graphs, vectors and charts are drawn by a small SVG writer of InkSync's own (`apps/web/src/visuals/render.ts`) with the same checked evaluator, and function-plot and uPlot are not used. One function then produces both what is on screen and the picture in the export, and no text is ever turned into code. The cost: no zooming or hovering on a graph.
