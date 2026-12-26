import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import type { AddressInfo } from "node:net";
import { build } from "vite";

export const CSP = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  "font-src 'self' data:", "connect-src 'self'", "worker-src 'self' blob:", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join("; ");
const TYPES: Record<string, string> = { ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".html": "text/html" };

export const servePage = async (entry: string, head = "") => {
  const outDir = join(process.cwd(), ".cache", entry.replace(/\W+/g, "-"));
  process.env.NODE_ENV = "production";
  await build({
    configFile: false, logLevel: "error", define: { "process.env.NODE_ENV": '"production"', "process.env.IS_PREACT": '"false"' },
    build: { outDir, emptyOutDir: true, chunkSizeWarningLimit: 1e6, rollupOptions: { input: join("src/browser", entry), output: { entryFileNames: "main.js", assetFileNames: "[name][extname]" } } },
  });
  const server = createServer(async (request, response) => {
    const path = normalize(new URL(request.url!, "http://x").pathname);
    response.setHeader("content-security-policy", CSP);
    if (path === "/") {
      response.setHeader("content-type", "text/html");
      response.end(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Experiment</title>${head}<body><script type="module" src="/main.js"></script></body></html>`);
      return;
    }
    const file = path.startsWith("/fonts/") ? join("node_modules/@excalidraw/excalidraw/dist/prod", path) : join(outDir, path);
    const body = await readFile(file).catch(() => null);
    response.statusCode = body ? 200 : 404;
    response.setHeader("content-type", TYPES[extname(path)] ?? "application/octet-stream");
    response.end(body);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, close: () => server.close() };
};
