import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type AddressInfo } from "node:net";
import { test as base, expect, type Page } from "@playwright/test";
import pg from "pg";

const ADMIN = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5433/postgres";
const PASSWORD = "correct horse battery";

const freePort = () => new Promise<number>((resolve) => {
  const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address() as AddressInfo; s.close(() => resolve(port)); });
});

export type App = { url: string; data: string; db: pg.Client; start: () => Promise<void>; kill: () => Promise<void>; signUp: (page: Page) => Promise<string> };

// A real server process on its own database, so that a test can kill it the way a crash would.
export const test = base.extend<{ app: App }>({
  app: async ({}, use) => {
    const name = `inksync_e2e_${randomUUID().replaceAll("-", "")}`;
    const admin = new pg.Client(ADMIN);
    await admin.connect();
    await admin.query(`create database ${name}`);
    const database = new URL(ADMIN);
    database.pathname = `/${name}`;
    const db = new pg.Client(database.href);
    await db.connect();
    const port = await freePort();
    const url = `http://127.0.0.1:${port}`;
    let child: ChildProcess | undefined;
    const data = await mkdtemp(join(tmpdir(), "inksync-e2e-"));
    const start = async () => {
      child = spawn(process.execPath, ["src/main.ts"], {
        cwd: new URL("../../server", import.meta.url).pathname, stdio: "ignore",
        env: { ...process.env, PORT: String(port), PUBLIC_URL: url, DATABASE_URL: database.href, AUTH_SECRET: "e2e-secret-that-is-long-enough-0000", SIGN_UP: "open", DATA_DIR: data, SNAPSHOT_SECONDS: "1", WEB_ROOT: new URL("../dist", import.meta.url).pathname },
      });
      await expect.poll(() => fetch(`${url}/api/health`).then((r) => r.ok, () => false), { timeout: 15_000 }).toBe(true);
    };
    const kill = () => new Promise<void>((resolve) => { if (!child || child.exitCode !== null || child.signalCode) return resolve(); child.once("exit", () => resolve()); child.kill("SIGKILL"); });
    const signUp = async (page: Page) => {
      const email = `${randomUUID()}@example.org`;
      await page.goto(url);
      await page.getByRole("button", { name: "Create an account" }).click();
      await page.getByLabel("Name").fill("Ann");
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password").fill(PASSWORD);
      await page.getByRole("button", { name: "Create account" }).click();
      await expect(page.getByRole("button", { name: "New notebook" })).toBeVisible();
      return email;
    };
    await start();
    await use({ url, data, db, start, kill, signUp });
    await kill();
    await rm(data, { recursive: true, force: true });
    await db.end();
    await admin.query(`drop database ${name} with (force)`);
    await admin.end();
  },
});
export { expect };

export const createNotebook = async (page: Page, title: string) => {
  await page.getByRole("button", { name: "New notebook" }).click();
  await page.getByLabel("Title").fill(title);
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(paper(page)).toBeVisible();
};
export const paper = (page: Page) => page.getByRole("textbox", { name: /^Page: / });
export const saveState = (page: Page) => page.locator(".save-state");
