import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { createNotebook, expect, paper, saveState, test } from "./app.ts";

test("S1.1: a second person finds nothing of the first person's notebook", async ({ app, page, browser }) => {
  await app.signUp(page);
  await createNotebook(page, "Private notes");
  const address = page.url();
  const other = await (await browser.newContext()).newPage();
  await app.signUp(other);
  await expect(other.getByText("No notebooks yet")).toBeVisible();
  await other.goto(address);
  await expect(other.getByRole("alert")).toContainText("does not exist, or you do not have access");
  await expect(other.getByText("Private notes")).toHaveCount(0);
});

test("S1.1: signs out and back in, and explains a wrong password", async ({ app, page }) => {
  const email = await app.signUp(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("The email or password is not correct.");
  await page.getByLabel("Password").fill("correct horse battery");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "New notebook" })).toBeVisible();
});

test("S1.2: pages and notebooks can be renamed, archived, deleted and recovered in order", async ({ app, page }) => {
  await app.signUp(page);
  await createNotebook(page, "AI Engineering");
  const pages = page.getByRole("navigation", { name: "Pages" });
  for (const title of ["Vectors", "Gradient descent"]) {
    await page.getByRole("button", { name: "Add page" }).click();
    await page.getByLabel("Title").fill(title);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("heading", { name: title, level: 2 })).toBeVisible();
  }
  const links = pages.locator("ol").getByRole("link");
  await expect(links).toHaveText(["Page 1", "Vectors", "Gradient descent"]);
  await links.nth(1).click();
  await page.getByRole("button", { name: "Delete page" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(links).toHaveText(["Page 1", "Gradient descent"]);
  await pages.getByText("Deleted (1)").click();
  await pages.getByRole("button", { name: "Recover Vectors" }).click();
  await expect(links).toHaveText(["Page 1", "Vectors", "Gradient descent"]);
  await links.nth(0).click();
  await page.getByRole("button", { name: "Rename page" }).click();
  await page.getByLabel("Title").fill("Introduction");
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await page.getByRole("button", { name: "Archive page" }).click();
  await expect(links).toHaveText(["Vectors", "Gradient descent"]);
  await expect(pages.getByText("Archived (1)")).toBeVisible();

  await page.getByRole("button", { name: "Notebooks" }).click();
  await page.getByRole("button", { name: "Delete AI Engineering" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("No notebooks yet")).toBeVisible();
  await page.getByRole("button", { name: "Deleted" }).click();
  await page.getByRole("button", { name: "Recover AI Engineering" }).click();
  await page.getByRole("button", { name: "Notebooks" }).click();
  await expect(page.getByRole("link", { name: "AI Engineering" })).toBeVisible();
});

test("S1.3: writes every kind of text with the keyboard alone and finds it after a reload", async ({ app, page }) => {
  await app.signUp(page);
  await createNotebook(page, "Keyboard");
  await paper(page).focus();
  const keys = page.keyboard;
  await keys.type("# Gradient descent\nMove ");
  await keys.press("Control+b");
  await keys.type("opposite");
  await keys.press("Control+b");
  await keys.type(" the ");
  await keys.press("Control+Shift+h");
  await keys.type("gradient");
  await keys.press("Control+Shift+h");
  await keys.type(".\n- first\nsecond\n\n[ ] check the step size\n\n");
  await page.getByRole("button", { name: "Insert table" }).focus();
  await keys.press("Enter");
  await keys.type("Method");
  await keys.press("Tab");
  await keys.type("Recall");
  await expect(saveState(page)).toHaveText("Saved");
  const content = await paper(page).innerText();
  await page.reload();
  await expect(paper(page).getByRole("heading", { level: 1 })).toHaveText("Gradient descent");
  await expect(paper(page).locator("strong")).toHaveText("opposite");
  await expect(paper(page).locator("mark")).toHaveText("gradient");
  await expect(paper(page).locator("ul:not([data-type]) li")).toHaveText(["first", "second"]);
  await expect(paper(page).getByRole("checkbox", { name: "Done: check the step size" })).not.toBeChecked();
  await expect(paper(page).locator("th").first()).toHaveText("Method");
  expect(await paper(page).innerText()).toBe(content);
});

test("S1.3: switches to the readable font and remembers it", async ({ app, page }) => {
  await app.signUp(page);
  await createNotebook(page, "Fonts");
  await paper(page).pressSequentially("Handwriting ढाल");
  expect(await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].some((f) => f.family === "Kalam" && f.status === "loaded"); })).toBe(true);
  const family = () => paper(page).evaluate((e) => getComputedStyle(e).fontFamily);
  expect(await family()).toContain("Kalam");
  await page.getByRole("button", { name: "Readable font" }).click();
  expect(await family()).not.toContain("Kalam");
  await page.reload();
  await expect(paper(page)).toBeVisible();
  expect(await family()).not.toContain("Kalam");
});

test("offers an install's own handwriting font and remembers the choice", async ({ app, page }) => {
  await mkdir(join(app.data, "fonts"), { recursive: true });
  // Any real font will do as a stand-in for someone's own.
  await copyFile(createRequire(import.meta.url).resolve("@fontsource/kalam/files/kalam-latin-400-normal.woff2"), join(app.data, "fonts/my-hand.woff2"));
  await app.signUp(page);
  await createNotebook(page, "Mine");
  const family = () => paper(page).evaluate((e) => getComputedStyle(e).fontFamily);
  await page.getByRole("button", { name: "My hand" }).click();
  expect(await family()).toContain("My Hand");
  await page.reload();
  await expect(page.getByRole("button", { name: "My hand" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "My hand" }).click();
  expect(await family()).not.toContain("My Hand");
});

test("colours text, highlights, boxes a heading and tints the page", async ({ app, page }) => {
  await app.signUp(page);
  await createNotebook(page, "Colours");
  // The editor hears of a keyboard selection a moment later, and no person reaches the list that quickly.
  const pick = async (name: string, value: string) => { await page.waitForTimeout(100); await page.getByRole("combobox", { name }).selectOption(value); };
  await paper(page).pressSequentially("Challenges");
  await page.getByRole("button", { name: "Heading 2" }).click();
  await paper(page).press("Shift+Home");
  await pick("Text colour", "red");
  const word = paper(page).locator('h2 span[data-color="red"]');
  await expect(word).toHaveCSS("border-top-style", "solid");
  await paper(page).press("End");
  await paper(page).press("Enter");
  await paper(page).pressSequentially("border security");
  await paper(page).press("Shift+Home");
  await pick("Highlight colour", "green");
  await expect(paper(page).locator('mark[data-color="green"]')).toHaveText("border security");
  await pick("Page colour", "blue");
  const background = () => paper(page).evaluate((e) => getComputedStyle(e).backgroundImage);
  expect(await background()).toContain("rgb(232, 243, 252)");
  await expect(saveState(page)).toHaveText("Saved");
  await page.reload();
  await expect(word).toHaveText("Challenges");
  await expect(paper(page).locator('mark[data-color="green"]')).toHaveText("border security");
  expect(await background()).toContain("rgb(232, 243, 252)");
});

test("S1.4: nothing is lost when the server is killed while typing", async ({ app, page, browser }) => {
  await app.signUp(page);
  await createNotebook(page, "Crash");
  await paper(page).pressSequentially("Before the crash. ");
  await expect(saveState(page)).toHaveText("Saved");
  const typing = paper(page).pressSequentially("Typed during the crash, one letter at a time. ", { delay: 25 });
  await page.waitForTimeout(400);
  await app.kill();
  await typing;
  await expect(saveState(page)).toHaveText("Not saved yet");
  await expect(page.getByRole("alert")).toContainText("Keep this tab open");
  await app.start();
  await expect(saveState(page)).toHaveText("Saved", { timeout: 20_000 });
  const fresh = await (await browser.newContext({ storageState: await page.context().storageState() })).newPage();
  await fresh.goto(page.url());
  await expect(paper(fresh)).toHaveText("Before the crash. Typed during the crash, one letter at a time. ");
});

test("S1.4: five kills in a row, with two tabs open, leave both tabs and the server equal", async ({ app, page, context }) => {
  await app.signUp(page);
  await createNotebook(page, "Crash");
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(paper(second)).toBeVisible();
  const words: string[] = [];
  for (let round = 0; round < 5; round++) {
    const [a, b] = [`a${round}`, `b${round}`];
    words.push(a, b);
    const typing = [[page, a], [second, b]] as const;
    const done = Promise.all(typing.map(([tab, word]) => paper(tab).pressSequentially(`${word} `, { delay: 15 })));
    await page.waitForTimeout(20 * round);
    await app.kill();
    await done;
    await app.start();
    for (const tab of [page, second]) await expect(saveState(tab)).toHaveText("Saved", { timeout: 20_000 });
  }
  await expect.poll(async () => await paper(page).innerText() === await paper(second).innerText()).toBe(true);
  const before = await paper(page).innerText();
  // Two people typing at one spot may interleave letters, so every letter is counted, not every word.
  const letters = (text: string) => [...text.replace(/\s/g, "")].sort().join("");
  expect(letters(before)).toBe(letters(words.join("")));
  await page.reload();
  await expect(paper(page)).toHaveText(before);
});

test("S1.4: text shown as saved survives a kill even if the tab is gone", async ({ app, page, browser }) => {
  await app.signUp(page);
  await createNotebook(page, "Crash");
  await paper(page).pressSequentially("Confirmed text");
  await expect(saveState(page)).toHaveText("Saved");
  await app.kill();
  const state = await page.context().storageState();
  const address = page.url();
  await page.close();
  await app.start();
  const fresh = await (await browser.newContext({ storageState: state })).newPage();
  await fresh.goto(address);
  await expect(paper(fresh)).toHaveText("Confirmed text");
});

test("S1.4: never says saved while the database refuses writes", async ({ app, page }) => {
  await app.signUp(page);
  await createNotebook(page, "Outage");
  await paper(page).pressSequentially("one ");
  await expect(saveState(page)).toHaveText("Saved");
  await app.db.query("alter table page_update rename to page_update_gone");
  await paper(page).pressSequentially("two");
  for (let i = 0; i < 15; i++) {
    expect(await saveState(page).textContent()).not.toBe("Saved");
    await page.waitForTimeout(200);
  }
  await app.db.query("alter table page_update_gone rename to page_update");
  await expect(saveState(page)).toHaveText("Saved", { timeout: 20_000 });
  await page.reload();
  await expect(paper(page)).toHaveText("one two");
});

test("S1.4: two tabs stay equal and undo only their own typing", async ({ app, page, context }) => {
  await app.signUp(page);
  await createNotebook(page, "Tabs");
  const second = await context.newPage();
  await second.goto(page.url());
  await paper(page).pressSequentially("first");
  await expect(paper(second)).toHaveText("first");
  await paper(second).click();
  await second.keyboard.press("End");
  await second.keyboard.type(" second");
  await expect(paper(page)).toHaveText("first second");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(paper(page)).toHaveText(" second");
  await expect(paper(second)).toHaveText(" second");
});

test("S1.4: edits made just before switching pages are saved", async ({ app, page }) => {
  await app.signUp(page);
  await createNotebook(page, "Switching");
  await page.getByRole("button", { name: "Add page" }).click();
  await page.getByLabel("Title").fill("Other");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Other", level: 2 })).toBeVisible();
  const links = page.getByRole("navigation", { name: "Pages" }).locator("ol").getByRole("link");
  await links.nth(0).click();
  await expect(paper(page)).toHaveAccessibleName("Page: Page 1");
  await paper(page).focus();
  await page.keyboard.type("last words");
  await links.nth(1).click();
  await expect(paper(page)).toHaveAccessibleName("Page: Other");
  await expect(paper(page)).toHaveText("");
  await links.nth(0).click();
  await expect(paper(page)).toHaveText("last words");
});

test("R22: works on a phone, passes accessibility checks and contacts no other site", async ({ app, browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 720 }, hasTouch: true, reducedMotion: "reduce" });
  const page = await context.newPage();
  const outside: string[] = [];
  const problems: string[] = [];
  page.on("request", (r) => { if (!r.url().startsWith(app.url) && !/^(data|blob):/.test(r.url())) outside.push(r.url()); });
  page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("401")) problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push(e.message));
  const check = async (where: string) => {
    const { violations } = await new AxeBuilder({ page: page as never }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${where}: ${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${where} fits`).toBe(true);
  };
  await page.goto(app.url);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await check("sign in");
  await app.signUp(page);
  await check("empty library");
  await createNotebook(page, "A notebook with quite a long title for a small screen");
  await paper(page).pressSequentially("[ ] Tap to finish");
  await page.getByRole("checkbox").tap();
  await page.getByRole("button", { name: "Highlight" }).tap();
  await expect(saveState(page)).toHaveText("Saved");
  await check("editor");
  await page.getByRole("button", { name: "Pages", exact: true }).tap();
  await expect(page.getByRole("button", { name: "Add page" })).toBeVisible();
  await check("page list");
  await page.getByRole("button", { name: "Delete page" }).tap();
  await check("dialog");
  await page.getByRole("button", { name: "Cancel" }).tap();
  await page.getByRole("button", { name: "Notebooks" }).tap();
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await check("library");
  expect(outside).toEqual([]);
  expect(problems).toEqual([]);
});
