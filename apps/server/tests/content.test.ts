import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { snapshotChanged } from "../src/history.ts";
import { person, startApp, testDatabase, type Running } from "./harness.ts";

let db: Awaited<ReturnType<typeof testDatabase>>;
let server: Running;
const dataDir = join(tmpdir(), `inksync-history-${randomUUID()}`);
beforeAll(async () => { db = await testDatabase(); server = await startApp(db.url, { dataDir }); });
afterAll(async () => { await server.app.close(); await db.drop(); rmSync(dataDir, { recursive: true, force: true }); });

const sampleZip = () => {
  const root = new URL("../../../examples/notebook/", import.meta.url);
  return zipSync(Object.fromEntries(readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => {
    const path = `${e.parentPath}/${e.name}`;
    return [path.slice(root.pathname.length).replace(/^\//, ""), new Uint8Array(readFileSync(path))];
  })));
};

const user = async () => {
  const who = person(server);
  await who.signUp();
  return who;
};
type Person = Awaited<ReturnType<typeof user>>;
const upload = (who: Person, name: string, bytes: Uint8Array) =>
  who.call("POST", `/api/import?name=${name}`, Buffer.from(bytes), { "content-type": "application/octet-stream" });
const download = async (who: Person, notebookId: string) => {
  const response = await who.raw(`/api/notebooks/${notebookId}/export`);
  return { status: response.statusCode, files: response.statusCode === 200 ? unzipSync(response.rawPayload) : {} };
};
const git = (notebookId: string, ...args: string[]) => execFileSync("git", ["--git-dir", join(dataDir, "repositories", `${notebookId}.git`), ...args]).toString();
const failures: string[] = [];
const commitAll = () => snapshotChanged(server.db, dataDir, (_id, error) => failures.push(error.message));

describe("S1.6 import and export", () => {
  it("imports the sample and exports readable files", async () => {
    const who = await user();
    const imported = await upload(who, "sample.zip", sampleZip());
    expect(imported.status).toBe(201);
    expect(imported.body.warnings).toEqual([]);
    const { files } = await download(who, imported.body.notebookId);
    const md = strFromU8(files["pages/gradient-descent.md"]!);
    expect(md).toContain("```mermaid");
    expect(md).toContain("[Editable definition](../visuals/loss.json)");
    expect(files["assets/loss.svg"]).toBeDefined();
    expect(Object.keys(files)).not.toContain("WARNINGS.txt");
  });

  it("removes active content from imported pictures", async () => {
    const who = await user();
    const zip = zipSync({ "p.md": strToU8("![x](assets/a.svg)\n"), "assets/a.svg": strToU8('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>') });
    const { body } = await upload(who, "x.zip", zip);
    const file = await who.raw(`/api/notebooks/${body.notebookId}/files/assets/a.svg`);
    expect(file.headers["content-security-policy"]).toContain("sandbox");
  });

  it("refuses what it cannot read, and hides notebooks from other people", async () => {
    const who = await user();
    expect((await upload(who, "x.pdf", strToU8("x"))).body.error).toBe("invalid_upload");
    expect((await upload(who, "x.zip", strToU8("not a zip"))).body.error).toBe("invalid_upload");
    const { body } = await upload(who, "note.md", strToU8("# Mine\n\nsecret\n"));
    const other = await user();
    for (const path of ["export", "history", "files/assets/a.svg"]) expect((await other.raw(`/api/notebooks/${body.notebookId}/${path}`)).statusCode).toBe(404);
  });
});

describe("S1.7 history", () => {
  it("commits a change once, however often the worker runs", async () => {
    const who = await user();
    const { notebookId } = (await upload(who, "note.md", strToU8("# One\n"))).body;
    await commitAll();
    await commitAll();
    expect(git(notebookId, "rev-list", "--count", "main").trim()).toBe("1");
    expect(git(notebookId, "show", "main:pages/one.md")).toBe("# One\n");
    expect((await who.call("GET", `/api/notebooks/${notebookId}/history`)).body.pending).toBe(false);
    await who.call("PATCH", `/api/notebooks/${notebookId}`, { title: "Renamed" });
    expect((await who.call("GET", `/api/notebooks/${notebookId}/history`)).body.pending).toBe(true);
    await commitAll();
    expect(git(notebookId, "rev-list", "--count", "main").trim()).toBe("2");
    expect(failures).toEqual([]);
  });

  it("makes no second commit when it was stopped before recording the first", async () => {
    const who = await user();
    const { notebookId } = (await upload(who, "note.md", strToU8("# Two\n"))).body;
    await commitAll();
    await server.db.query("delete from history where notebook_id = $1", [notebookId]);
    await commitAll();
    expect(git(notebookId, "rev-list", "--count", "main").trim()).toBe("1");
  });
});

describe("S1.8 search", () => {
  it("finds a word added a moment ago, only for its owner", async () => {
    const who = await user();
    const { body } = await upload(who, "note.md", strToU8("# Lecture\n\nBackpropagation and ढाल\n"));
    const found = await who.call("GET", "/api/search?q=backprop");
    expect(found.body).toMatchObject([{ pageId: body.pageId, pageTitle: "Lecture" }]);
    expect((await who.call("GET", `/api/search?q=${encodeURIComponent("ढाल")}`)).body).toHaveLength(1);
    expect((await who.call("GET", "/api/search?q=100%25")).body).toEqual([]);
    expect((await (await user()).call("GET", "/api/search?q=backprop")).body).toEqual([]);
  });
});

describe("own handwriting font", () => {
  it("is served only to a signed-in person, and only when the install has one", async () => {
    expect((await person(server).raw("/api/fonts/my-hand")).statusCode).toBe(401);
    const who = await user();
    expect((await who.raw("/api/fonts/my-hand")).statusCode).toBe(204);
    mkdirSync(join(dataDir, "fonts"), { recursive: true });
    writeFileSync(join(dataDir, "fonts/my-hand.woff2"), "wOF2");
    const found = await who.raw("/api/fonts/my-hand");
    expect([found.statusCode, found.headers["content-type"], found.body]).toEqual([200, "font/woff2", "wOF2"]);
  });
});
