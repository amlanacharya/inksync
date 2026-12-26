import { strFromU8, unzipSync } from "fflate";
import { createNotebook, expect, paper, saveState, test } from "./app.ts";
import type { Page } from "@playwright/test";

const insert = async (page: Page, name: string) => page.getByRole("combobox", { name: "Insert a visual" }).selectOption({ label: name });
const block = (page: Page, name: string) => paper(page).getByRole("figure", { name: new RegExp(`^${name}`) });
const watch = (page: Page, url: string) => {
  const problems: string[] = [];
  // A response means the request reached another site. The drawing canvas also lists a fallback font address, which the policy refuses.
  page.on("response", (r) => { if (!r.url().startsWith(url) && !/^(data|blob):/.test(r.url())) problems.push(`outside ${r.url()}`); });
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => { if (/Content Security Policy/i.test(m.text()) && !/esm\.sh\/.*font-src|Skipped glyph subsetting/s.test(m.text())) problems.push(m.text().slice(0, 300)); });
  return problems;
};

test("S2.2: an equation shows its error, is fixed, and survives a reload", async ({ app, page }) => {
  await app.signUp(page);
  await createNotebook(page, "Math");
  await insert(page, "Equation");
  const equation = block(page, "Equation");
  await equation.getByLabel("LaTeX").fill("\\frac{1}{");
  await expect(equation.getByRole("alert")).toBeVisible();
  await equation.getByLabel("LaTeX").fill("\\frac{1}{2}x^2");
  await expect(equation.locator(".math .katex")).toBeVisible();
  await expect(equation.getByRole("alert")).toHaveCount(0);
  await page.getByRole("button", { name: "Formula" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("dialog").getByLabel("LaTeX").fill("a^2");
  await page.getByRole("button", { name: "Save formula" }).click();
  await expect(saveState(page)).toHaveText("Saved");
  await page.reload();
  await expect(paper(page).locator(".katex")).toHaveCount(2);
});

test("S2.3 and S2.4: a graph, vectors and a chart follow their data", async ({ app, page }) => {
  const problems = watch(page, app.url);
  await app.signUp(page);
  await createNotebook(page, "Graphs");
  await insert(page, "Graph");
  const graph = block(page, "Graph");
  await graph.getByRole("spinbutton").or(graph.getByLabel("a", { exact: true })).first().fill("2");
  await graph.getByLabel("b", { exact: true }).fill("1");
  await graph.getByLabel("Value at x").fill("3");
  await expect(graph.getByLabel("Readout")).toContainText("= 8 at x = 3");
  await expect(graph.getByRole("img")).toBeVisible();
  await graph.getByLabel("Formulas in x, one per line").fill("a*(x");
  await expect(graph.getByRole("alert")).toContainText("last good picture");
  await expect(graph.getByRole("img")).toBeVisible();
  await graph.getByRole("button", { name: "Done editing Graph" }).click();

  await insert(page, "Points and vectors");
  const vectors = block(page, "Points and vectors");
  await vectors.getByLabel("One per line").fill("0,0 -> 3,1 u\n0,0 -> 1,2 v\n2,2");
  await expect(vectors.getByRole("img")).toHaveAttribute("src", /%3Ecircle|%3Ccircle/);
  await vectors.getByRole("button", { name: /^Done editing/ }).click();

  await insert(page, "Chart");
  const chart = block(page, "Chart");
  await chart.getByLabel("Data").fill("step, loss\n1, 9\n2, oops\n3, 1");
  await expect(chart.getByText("is not a number")).toHaveCount(0);
  await chart.getByLabel("Chart type").selectOption("bar");
  await expect(chart.getByRole("img")).toHaveAttribute("src", /%3Crect/);
  await chart.getByLabel("Caption").fill("Loss by step");
  await expect(saveState(page)).toHaveText("Saved");
  await page.reload();
  await expect(paper(page).getByRole("figure")).toHaveCount(3);
  await expect(block(page, "Chart: Loss by step")).toBeVisible();
  expect(problems).toEqual([]);
});

test("S2.7: diagrams and SVG keep the last good picture and lose active content", async ({ app, page }) => {
  const problems = watch(page, app.url);
  await app.signUp(page);
  await createNotebook(page, "Diagrams");
  await insert(page, "Mermaid diagram");
  const diagram = block(page, "Mermaid diagram");
  const picture = diagram.getByRole("img");
  await expect(picture).toHaveAttribute("src", /Question/);
  await diagram.getByLabel("Diagram source").fill("flowchart LR\n  A -->");
  await expect(diagram.getByRole("alert")).toContainText("last good picture");
  await expect(picture).toHaveAttribute("src", /Question/);
  await diagram.getByRole("button", { name: /^Done editing/ }).click();
  await insert(page, "SVG picture");
  const svg = block(page, "SVG picture");
  await svg.getByLabel("SVG source").fill('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" onload="alert(1)"><script>alert(2)</script><image href="https://example.org/x.png"/><circle cx="50" cy="50" r="40"/></svg>');
  await expect(svg.getByText("Removed for safety")).toBeVisible();
  await expect(svg.getByRole("img")).not.toHaveAttribute("src", /script|onload|example\.org/);
  await expect(saveState(page)).toHaveText("Saved");
  expect(problems).toEqual([]);
});

test("S2.5: two tabs draw on one sketch and both shapes stay", async ({ app, page, context }) => {
  const problems = watch(page, app.url);
  await app.signUp(page);
  await createNotebook(page, "Sketches");
  await insert(page, "Sketch");
  const canvas = (p: Page) => block(p, "Sketch").locator("canvas.interactive");
  await expect(canvas(page)).toBeVisible();
  const second = await context.newPage();
  await second.goto(page.url());
  await block(second, "Sketch").getByRole("button", { name: "Edit Sketch" }).click();
  await expect(canvas(second)).toBeVisible();
  const rectangle = async (p: Page, x: number) => {
    await p.bringToFront();
    await p.waitForTimeout(1000);
    await canvas(p).evaluate((e) => e.scrollIntoView({ block: "center" }));
    await block(p, "Sketch").getByTestId("toolbar-rectangle").click({ force: true });
    const box = (await canvas(p).boundingBox())!;
    await p.mouse.move(box.x + x, box.y + 150);
    await p.mouse.down();
    await p.mouse.move(box.x + x + 100, box.y + 230, { steps: 5 });
    await p.mouse.up();
  };
  await rectangle(page, 120);
  await rectangle(second, 320);
  const shapes = async (p: Page) => ((await block(p, "Sketch").locator('img[alt="Sketch"]').getAttribute("src"))?.match(/stroke-linecap/g)?.length ?? 0);
  // Each rectangle is one shape in the finished picture.
  await page.waitForTimeout(500);
  for (const tab of [page, second]) await block(tab, "Sketch").getByRole("button", { name: "Done editing Sketch" }).click();
  await expect.poll(() => shapes(page)).toBeGreaterThan(1);
  await expect.poll(async () => (await shapes(second)) === (await shapes(page))).toBe(true);
  await expect(saveState(page)).toHaveText("Saved");
  // Each rectangle has the size that was dragged, which fails if the canvas misjudges where it is on a scrolled page.
  const exported = await (await page.request.get(`${app.url}/api/notebooks/${page.url().split("/")[4]}/export`)).body();
  const definition = Object.entries(unzipSync(new Uint8Array(exported))).find(([name]) => name.startsWith("visuals/"))![1];
  const sizes = (JSON.parse(strFromU8(definition)).payload.elements as { width: number; height: number }[]).map((e) => [e.width, e.height]);
  expect(sizes).toEqual([[100, 80], [100, 80]]);
  expect(problems).toEqual([]);
});

test("S2.6 and S2.8: handwriting is drawn, erased, undone, transcribed and found", async ({ app, page }) => {
  await app.signUp(page);
  await createNotebook(page, "Ink");
  await insert(page, "Handwriting");
  const ink = block(page, "Handwriting");
  const pad = ink.getByRole("img", { name: /^Writing area/ });
  await expect(ink.getByLabel("Typed transcription")).toBeVisible();
  await page.waitForTimeout(500);
  const line = async (y: number) => {
    await pad.evaluate((e) => e.scrollIntoView({ block: "center" }));
    const box = (await pad.boundingBox())!;
    await page.mouse.move(box.x + 40, box.y + y);
    await page.mouse.down();
    await page.mouse.move(box.x + 200, box.y + y, { steps: 8 });
    await page.mouse.up();
  };
  await line(40);
  await line(100);
  await expect(pad).toHaveAccessibleName("Writing area, 2 strokes");
  await ink.getByRole("button", { name: "Eraser" }).click();
  await line(40);
  await expect(pad).toHaveAccessibleName("Writing area, 1 strokes");
  await ink.getByRole("button", { name: "Undo Handwriting change" }).click();
  await expect(pad).toHaveAccessibleName("Writing area, 2 strokes");
  await ink.getByLabel("Typed transcription").fill("Move toward the minimum");
  await expect(saveState(page)).toHaveText("Saved");
  await page.reload();
  await expect(block(page, "Handwriting").getByRole("img")).toBeVisible();
  await page.getByRole("button", { name: "Notebooks" }).click();
  await page.getByRole("searchbox", { name: "Search notes" }).fill("toward the min");
  await page.getByRole("region", { name: "Search results" }).getByRole("link", { name: "Page 1" }).click();
  await expect(block(page, "Handwriting")).toBeVisible();
});

test("S1.5: switching to sheets and back changes no content and cuts no table", async ({ app, page }) => {
  await app.signUp(page);
  await createNotebook(page, "Sheets");
  await paper(page).focus();
  for (let i = 0; i < 40; i++) await page.keyboard.type(`line ${i}\n`);
  await page.getByRole("button", { name: "Insert table" }).click();
  await page.keyboard.type("cell");
  const text = () => paper(page).evaluate((e) => [...e.children].filter((c) => !c.classList.contains("page-break")).map((c) => c.textContent).join("\n"));
  const before = await text();
  const toggle = page.getByRole("button", { name: "Page view" });
  for (let i = 0; i < 2; i++) {
    await toggle.click();
    await expect(paper(page).locator(".page-break")).not.toHaveCount(0);
    expect(await text()).toBe(before);
    await toggle.click();
    await expect(paper(page).locator(".page-break")).toHaveCount(0);
    expect(await text()).toBe(before);
  }
});

test("S1.6 and S1.7: a notebook is exported, imported again, and reaches its history", async ({ app, page }) => {
  await app.signUp(page);
  await createNotebook(page, "Portable");
  await paper(page).pressSequentially("# Title\nBody text");
  await insert(page, "Graph");
  await expect(block(page, "Graph").getByRole("img")).toBeVisible();
  await expect(saveState(page)).toHaveText("Saved");
  await expect(page.getByText("In history")).toBeVisible({ timeout: 20_000 });
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Export notebook" }).click()]);
  const path = test.info().outputPath("export.zip");
  await download.saveAs(path);
  await page.getByRole("button", { name: "Notebooks" }).click();
  await page.getByLabel("Import a notebook").setInputFiles(path);
  await expect(paper(page).getByRole("heading", { level: 1 })).toHaveText("Title");
  await expect(block(page, "Graph").getByRole("img")).toBeVisible();
});
