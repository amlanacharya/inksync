import { cpSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// In development the browser talks to Vite, which passes requests on. PUBLIC_URL must then be http://localhost:5173.
// The drawing canvas loads its fonts at run time. They are copied so that InkSync serves them itself.
const drawingFonts = () => ({
  name: "drawing-fonts",
  buildStart() {
    const from = join(dirname(createRequire(import.meta.url).resolve("@excalidraw/excalidraw")), "fonts");
    cpSync(from, join(import.meta.dirname, "public/excalidraw/fonts"), { recursive: true });
  },
});

export default defineConfig({
  plugins: [react(), drawingFonts()],
  build: { chunkSizeWarningLimit: 900, assetsInlineLimit: 0 },
  server: { proxy: { "/api": "http://127.0.0.1:3000", "/live": { target: "ws://127.0.0.1:3000", ws: true } } },
});
