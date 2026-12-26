export const KINDS = {
  equation: "Equation", function_plot: "Graph", vectors: "Points and vectors", chart: "Chart", mermaid: "Mermaid diagram",
  svg: "SVG picture", sketch: "Sketch", wireframe: "Wireframe", handwriting: "Handwriting",
} as const;
export type Kind = keyof typeof KINDS;

export const shortId = () => crypto.randomUUID().replaceAll("-", "").slice(0, 12);

// What a new visual starts with. Each one is already valid and draws something or says what to add.
export const initialPayload = (kind: Kind): Record<string, unknown> => {
  switch (kind) {
    case "equation": return { latex: "" };
    case "function_plot": return { expressions: ["a*(x-b)^2"], parameters: { a: 1, b: 0 }, domain: [-5, 5] };
    case "vectors": return { vectors: [{ id: shortId(), from: [0, 0], to: [2, 1], label: "a" }], points: [] };
    case "chart": return { chart: "line", series: [{ name: "y", x: [1, 2, 3, 4], y: [1, 4, 9, 16] }] };
    case "mermaid": return { source: "flowchart LR\n  A[Question] --> B[Answer]\n" };
    case "svg": return { source: "", removed: [] };
    case "sketch": return { engine: "excalidraw", engine_version: 2, elements: [] };
    case "wireframe": return { engine: "excalidraw", engine_version: 2, elements: [], frame: "phone" };
    case "handwriting": return { strokes: [], transcription: "" };
  }
};
