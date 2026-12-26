import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Api } from "../src/browser/visuals.ts";
import { servePage } from "../src/browser/serve.ts";
import { record } from "../src/record.ts";

declare global { interface Window { ink: Api; canvas: any; pwned?: string[] } }

const report: Record<string, unknown> = {};
let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
});
afterAll(async () => { record("e6-browser", report); await browser?.close(); });

const open = async (url: string, options = {}, before?: () => void) => {
  const page = await (await browser.newContext(options)).newPage();
  if (before) await page.addInitScript(before);
  const outside: string[] = [];
  const errors: string[] = [];
  await page.route("**/*", (route) => {
    const target = route.request().url();
    if (target.startsWith(url) || /^(data|blob):/.test(target)) return route.continue();
    outside.push(target);
    return route.abort();
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  return { page, outside, errors };
};

describe("E6 visuals under a strict content security policy", () => {
  let site: Awaited<ReturnType<typeof servePage>>;
  let page: Page;
  let outside: string[];
  beforeAll(async () => {
    site = await servePage("visuals.ts");
    ({ page, outside } = await open(site.url, { hasTouch: true }));
    await page.waitForFunction(() => window.ink);
  });
  afterAll(() => site?.close());

  const HOSTILE: Record<string, string> = {
    script: `<script>window.pwned=["script"]</script>`,
    onload: `<rect width="9" height="9" onload="window.pwned=['onload']" onclick="alert(1)"/>`,
    foreignObject: `<foreignObject width="9" height="9"><iframe xmlns="http://www.w3.org/1999/xhtml" src="https://evil.example/frame"/></foreignObject>`,
    externalImage: `<image href="https://evil.example/pixel.png" width="9" height="9"/>`,
    legacyImage: `<image xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="//evil.example/p.png" width="9" height="9"/>`,
    externalUse: `<use href="https://evil.example/a.svg#x"/>`,
    styleImport: `<style>@import url("https://evil.example/a.css"); rect{fill:url(https://evil.example/f)}</style>`,
    styleUrl: `<rect width="9" height="9" style="fill:url('https://evil.example/f.svg#a')"/>`,
    fillUrl: `<rect width="9" height="9" fill="url(https://evil.example/f.svg#a)"/>`,
    javascriptLink: `<a href="javascript:window.pwned=['link']"><text y="9">x</text></a>`,
    animatedLink: `<a><animate attributeName="href" values="javascript:alert(1)"/><text>x</text></a>`,
    nestedSvgData: `<image href="data:image/svg+xml;base64,PHN2Zy8+" width="9" height="9"/>`,
  };

  it("removes active and external content from hostile SVG and keeps the drawing", async () => {
    const results = await page.evaluate(async (cases) => {
      const out: Record<string, unknown> = {};
      for (const [name, body] of Object.entries(cases)) {
        const safe = window.ink.sanitiseSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" width="20" height="20"><circle id="keep" cx="9" cy="9" r="4"/>${body}</svg>`);
        if (safe.ok) { window.ink.showInline(safe.svg); await window.ink.showAsImage(safe.svg); }
        out[name] = safe;
      }
      return out as Record<string, { ok: boolean; svg: string; removed: string[] }>;
    }, HOSTILE);
    await page.waitForTimeout(200);
    for (const [name, result] of Object.entries(results)) {
      expect(result.ok, name).toBe(true);
      expect(result.svg, name).toContain('id="keep"');
      expect(result.svg, name).toContain('viewBox="0 0 20 20"');
      expect(result.svg, name).not.toMatch(/evil\.example|script|onload|onclick|foreignObject|@import|image\/svg/i);
      expect(result.removed.length, name).toBeGreaterThan(0);
    }
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
    expect(outside).toEqual([]);
    report.hostileSvg = Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v.removed]));
  });

  it("refuses entity bombs and malformed SVG, and leaves the two example images intact", async () => {
    const { readFileSync } = await import("node:fs");
    const good = ["loss", "workflow"].map((n) => readFileSync(`../examples/notebook/assets/${n}.svg`, "utf8"));
    const result = await page.evaluate((good) => ({
      bomb: window.ink.sanitiseSvg(`<!DOCTYPE svg [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;">]><svg xmlns="http://www.w3.org/2000/svg"><text>&b;</text></svg>`),
      broken: window.ink.sanitiseSvg(`<svg xmlns="http://www.w3.org/2000/svg"><rect></svg>`),
      good: good.map((g) => window.ink.sanitiseSvg(g)),
    }), good);
    expect(result.bomb).toEqual({ ok: false, error: "not_svg" });
    expect(result.broken).toEqual({ ok: false, error: "not_svg" });
    expect(result.good.map((g) => g.ok && g.removed)).toEqual([[], []]);
    for (const [i, g] of result.good.entries()) if (g.ok) expect(g.svg).toContain(/<title>([^<]+)/.exec(good[i]!)![1]);
  });

  it("renders the example Mermaid, keeps the last valid view when the source breaks, and blocks hostile source", async () => {
    const valid = "flowchart LR\n A[Query] --> B[Retrieve]\n B --> C[Rank]\n C --> D[Generate]";
    const r = await page.evaluate(async (valid) => {
      const good = await window.ink.renderMermaid(valid);
      const width = await window.ink.showAsImage(good.svg!);
      const broken = await window.ink.renderMermaid("flowchart LR\n A[Query --> ");
      const raw: Record<string, string> = {};
      const hostile = {
        click: `flowchart LR\n A[x]\n click A "javascript:window.pwned=['click']"`,
        callback: `flowchart LR\n A[x]\n click A alert`,
        html: `flowchart LR\n A["<img src=https://evil.example/i.png onerror=window.pwned=['html']>"]`,
        directive: `%%{init: {"securityLevel":"loose","htmlLabels":true,"flowchart":{"htmlLabels":true}}}%%\nflowchart LR\n A["<b onclick=alert(1)>x</b><img src=https://evil.example/d.png>"]`,
        css: `%%{init: {"themeCSS":"@import url(https://evil.example/t.css)"}}%%\nflowchart LR\n A[x]`,
        styleUrl: `flowchart LR\n A[x]\n style A fill:url(https://evil.example/s)`,
      };
      const safe: Record<string, { svg: string | null; error: string | null }> = {};
      for (const [name, source] of Object.entries(hostile)) {
        raw[name] = await window.ink.renderMermaidRaw(source).catch((e) => `error ${e}`);
        safe[name] = await window.ink.renderMermaid(source);
        if (safe[name]!.svg) window.ink.showInline(safe[name]!.svg!);
      }
      return { good, width, broken, raw, safe };
    }, valid);
    await page.waitForTimeout(200);
    expect(r.good.stale).toBe(false);
    for (const label of ["Query", "Retrieve", "Rank", "Generate"]) expect(r.good.svg).toContain(label);
    expect(r.good.svg).not.toContain("foreignObject");
    expect(r.width).toBeGreaterThan(0);
    expect(r.broken.stale).toBe(true);
    expect(r.broken.svg).toBe(r.good.svg);
    const active = await page.evaluate((svgs) => svgs.map((svg) => {
      const nodes = [...new DOMParser().parseFromString(svg, "image/svg+xml").querySelectorAll("*")];
      return nodes.flatMap((n) => [
        ...(/^(img|script|foreignObject|iframe|a)$/i.test(n.localName) ? [n.localName] : []),
        ...[...n.attributes].filter((a) => !a.name.startsWith("xmlns") && (/^on|href$/i.test(a.name) || /https?:/.test(a.value))).map((a) => `${a.name}=${a.value}`),
        ...(n.localName === "style" && /https?:|@import/.test(n.textContent!) ? ["style"] : []),
      ]);
    }), Object.values(r.safe).map((x) => x.svg ?? "<svg/>"));
    expect(active.flat()).toEqual([]);
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
    expect(outside).toEqual([]);
    report.mermaid = { exampleWidth: r.width, keptStyles: /<style/.test(r.good.svg!), hostileErrors: Object.fromEntries(Object.entries(r.safe).map(([k, v]) => [k, v.error])) };
  });

  it("shows which plotting route works without unsafe-eval", async () => {
    const r = await page.evaluate(() => window.ink.plots());
    const violations = await page.evaluate(() => window.ink.violations);
    report.plotting = { ...r, violations };
    expect(r.functionPlotText.drawn).toBe(false);
    expect(r.functionPlotOwnEvaluator).toEqual({ drawn: true, error: null });
    expect(r.uplot).toBe(true);
  });

  it("shows equation errors and refuses links from KaTeX", async () => {
    const r = await page.evaluate(() => ({
      good: window.ink.equation("\\nabla L = 2a(x-b)"), bad: window.ink.equation("\\frac{1}{"),
      link: window.ink.equation("\\href{javascript:alert(1)}{x}"), loop: window.ink.equation("\\def\\a{\\a\\a}\\a"),
    }));
    expect(r.good.error).toBeNull();
    expect(r.bad.error).toContain("ParseError");
    expect(r.link.html).not.toContain("href=");
    expect(r.loop.error).toBeTruthy();
  });

  it("captures mouse, touch and pen strokes with pressure", async () => {
    const box = (await page.locator("#pad").boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const y = (offset: number) => box.y + offset;
    await page.mouse.move(box.x + 20, y(20));
    await page.mouse.down();
    await page.mouse.move(box.x + 120, y(60), { steps: 12 });
    await page.mouse.up();
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", points: { x: number; y: number }[]) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    await touch("touchStart", [{ x: box.x + 20, y: y(100) }]);
    for (let i = 1; i <= 8; i++) await touch("touchMove", [{ x: box.x + 20 + i * 12, y: y(100 + i * 4) }]);
    await touch("touchEnd", []);
    const pen = (type: "mousePressed" | "mouseMoved" | "mouseReleased", x: number, force: number) =>
      cdp.send("Input.dispatchMouseEvent", { type, x: box.x + x, y: y(200), force, pointerType: "pen", button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
    await pen("mousePressed", 20, 0.2);
    for (let i = 1; i <= 8; i++) await pen("mouseMoved", 20 + i * 12, 0.2 + i * 0.09);
    await pen("mouseReleased", 120, 0);
    const strokes = await page.evaluate(() => window.ink.strokes);
    expect(strokes.map((s) => s.pointer)).toEqual(["mouse", "touch", "pen"]);
    expect(new Set(strokes[2]!.points.map((p) => p[2])).size).toBeGreaterThan(4);
    expect(await page.locator("#pad path").count()).toBe(3);
    if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT, fullPage: true });
    report.pointer = strokes.map((s) => ({ pointer: s.pointer, points: s.points.length }));
  });
});

describe("E6 Excalidraw", () => {
  let site: Awaited<ReturnType<typeof servePage>>;
  beforeAll(async () => { site = await servePage("canvas.tsx"); });
  afterAll(() => site?.close());

  it("fetches its fonts from a public CDN when nothing is configured", async () => {
    const { page, outside } = await open(site.url, { bypassCSP: true });
    await page.waitForFunction(() => window.canvas);
    await page.evaluate(() => window.canvas.exportShapes()).catch(() => {});
    const hosts = [...new Set(outside.map((u) => new URL(u).host))];
    report.excalidrawUnconfigured = { hosts };
    expect(hosts).toEqual(["esm.sh"]);
  });

  it("stays local with hosted fonts and the policy, keeps connectors, and drops one of two concurrent edits", async () => {
    const { page, outside, errors } = await open(site.url, {}, () => { (window as any).EXCALIDRAW_ASSET_PATH = "/"; });
    await page.waitForFunction(() => window.canvas);
    const shapes = await page.evaluate(() => window.canvas.exportShapes());
    const concurrent = await page.evaluate(() => window.canvas.concurrentEdit());
    report.excalidraw = { shapes, concurrent, errors };
    expect(shapes).toMatchObject({ from: "a", to: "b" });
    expect(concurrent.ann).toEqual(concurrent.bob);
    expect(concurrent.ann).not.toEqual({ x: 50, backgroundColor: "#a6b59a" });
    expect(outside).toEqual([]);
    expect(errors).toEqual([]);
  });
});
