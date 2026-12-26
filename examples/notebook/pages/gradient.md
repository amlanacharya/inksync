# Gradient descent
Minimize the loss function $L(x)=a(x-b)^2$.

![Quadratic loss, minimum at x=2](../assets/loss.svg)
[Editable graph definition](../visuals/loss.json)

At a=1, b=2, x=4, loss=4 and gradient=4. Move opposite the gradient.

## Retrieval workflow
```mermaid
flowchart LR
 A[Query] --> B[Retrieve]
 B --> C[Rank]
 C --> D[Generate]
```
![Workflow: query, retrieve, rank, generate](../assets/workflow.svg)
[Mermaid source](../visuals/workflow.mmd)

## Handwritten observation
[Original strokes](../visuals/handwriting.json) — Manual transcription: Move toward the minimum.
