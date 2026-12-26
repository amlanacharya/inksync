import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  advance, commitTree, createCommit, fetchHead, git, head, mergeBase, push, readFiles, type Files, type Revision,
} from "../src/git.ts";
import { mergePages, reidentify } from "../src/reconcile.ts";

const made: string[] = [];
const temp = () => { const d = mkdtempSync(join(tmpdir(), "ink-git-")); made.push(d); return d; };
const bare = () => { const d = temp(); execFileSync("git", ["init", "-q", "--bare", "-b", "main", d]); return d; };
afterEach(() => made.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const page = (text: string): Files => ({ "notebook.json": "{}", "pages/one.md": text });
const rev = (id: string, second = 0): Revision => ({ id, message: `Snapshot ${id}`, at: new Date(1_790_000_000_000 + second * 1000) });
const setup = async () => {
  const [local, remote] = [bare(), bare()];
  const g = git(local, "file");
  const first = await createCommit(g, page("# A\n\nBody.\n"), rev("r1"), []);
  await advance(g, first, null);
  await push(g, remote, first);
  return { g, local, remote, first };
};
const outsideEdit = async (remote: string, parent: string, files: Files) => {
  const g = git(remote, "file");
  const commit = await createCommit(g, files, rev("outside", 5), [parent]);
  await advance(g, commit, parent);
  return commit;
};

describe("E4 Git snapshots", () => {
  it("resumes after a stop at each step and produces one identical commit", async () => {
    const { g, remote, first } = await setup();
    const attempt = () => createCommit(g, page("# A\n\nBody two.\n"), rev("r2", 1), [first]);
    const beforeRef = await attempt();
    expect(await head(g)).toBe(first);
    const retried = await attempt();
    expect(retried).toBe(beforeRef);
    await advance(g, retried, first);
    await push(g, remote, retried);
    await push(g, remote, retried);
    const { out } = await git(remote, "file")(["rev-list", "--count", "main"]);
    expect(out).toBe("2");
  });

  it("reads back text and binary files byte for byte", async () => {
    const g = git(bare(), "file");
    const binary = Buffer.from(Array.from({ length: 100_000 }, (_, i) => (i * 31) % 256));
    const files = { "a.md": "trailing spaces  \n\n\n", "pages/deep/\u0928\u094b\u091f.md": "caf\u00e9 \u0905\n", "assets/x.bin": binary, "empty.md": "" };
    const read = await readFiles(g, await createCommit(g, files, rev("bytes"), []));
    expect(Object.keys(read).sort()).toEqual(Object.keys(files).sort());
    for (const [path, content] of Object.entries(files)) expect(read[path]!.equals(Buffer.from(content))).toBe(true);
  });

  it("stops a stale worker from moving the branch", async () => {
    const { g, first } = await setup();
    const fresh = await createCommit(g, page("fresh\n"), rev("r3", 2), [first]);
    const stale = await createCommit(g, page("stale\n"), rev("r2", 1), [first]);
    await advance(g, fresh, first);
    await expect(advance(g, stale, first)).rejects.toThrow("stale_revision");
    expect(await head(g)).toBe(fresh);
  });

  it("reports divergence, never overwrites the remote, and keeps both histories after review", async () => {
    const { g, remote, first } = await setup();
    const outside = await outsideEdit(remote, first, page("# A\n\nBody.\n\nAdded outside.\n"));
    const local = await createCommit(g, page("# A changed live\n\nBody.\n"), rev("r2", 1), [first]);
    await advance(g, local, first);
    await expect(push(g, remote, local)).rejects.toThrow("git_diverged");
    expect(await head(git(remote, "file"))).toBe(outside);

    const theirs = await fetchHead(g, remote);
    const base = await mergeBase(g, local, theirs);
    const [b, l, r] = await Promise.all([base, local, theirs].map(async (c) => (await readFiles(g, c))["pages/one.md"]!.toString("utf8")));
    const merged = mergePages(b!, l!, r!);
    expect(merged.every((m) => "blocks" in m)).toBe(true);
    const text = merged.flatMap((m) => ("blocks" in m ? m.blocks : [])).join("\n\n") + "\n";
    expect(text).toBe("# A changed live\n\nBody.\n\nAdded outside.\n");
    const accepted = await createCommit(g, page(text), rev("r3", 9), [local, theirs]);
    await advance(g, accepted, local);
    await push(g, remote, accepted);
    const { out } = await git(remote, "file")(["rev-list", "main"]);
    expect(out.split("\n")).toEqual(expect.arrayContaining([outside, local, accepted]));
  });

  it("returns every version when both sides changed one block", () => {
    const merged = mergePages("# A\n\nBody.\n", "# A\n\nBody live.\n", "# A\n\nBody remote.\n");
    expect(merged).toContainEqual({ conflict: { base: ["Body."], live: ["Body live."], remote: ["Body remote."] } });
  });

  it("restores an old revision as a new commit", async () => {
    const { g, first } = await setup();
    const second = await createCommit(g, page("changed\n"), rev("r2", 1), [first]);
    await advance(g, second, first);
    const restored = await commitTree(g, `${first}^{tree}`, rev("restore-r1", 2), [second]);
    await advance(g, restored, second);
    expect(await readFiles(g, restored)).toEqual(await readFiles(g, first));
    expect((await g(["rev-list", "--count", "main"])).out).toBe("3");
  });

  it("does not run hooks or accept unsafe paths and links", async () => {
    const { g, local, remote, first } = await setup();
    const marker = join(temp(), "executed");
    for (const [dir, hook] of [[local, "pre-push"], [local, "reference-transaction"]] as const) {
      const file = join(dir, "hooks", hook);
      writeFileSync(file, `#!/bin/sh\ntouch ${marker}\n`);
      chmodSync(file, 0o755);
    }
    const next = await createCommit(g, page("x\n"), rev("r2", 1), [first]);
    await advance(g, next, first);
    await push(g, remote, next);
    expect(existsSync(marker)).toBe(false);
    execFileSync("git", ["--git-dir", local, "update-ref", "refs/heads/control", next]);
    expect(existsSync(marker)).toBe(true);
    for (const path of ["../x.md", "/etc/x", ".git/config", "pages/../../x", "a/.gitattributes", "a\\..\\b", "a\u0000b"])
      await expect(createCommit(g, { [path]: "x" }, rev("bad"), [])).rejects.toThrow("unsafe_path");
    const link = (await g(["hash-object", "-w", "--stdin"], "/etc/passwd")).out;
    const tree = (await g(["mktree"], `120000 blob ${link}\tpasswd.md\n`)).out;
    const hostile = await commitTree(g, tree, rev("link", 3), []);
    await expect(readFiles(g, hostile)).rejects.toThrow("unsafe_path");
  });

  it("keeps block ids through outside edits, inserts and moves", () => {
    let n = 0;
    const fresh = () => `new${++n}`;
    const known = ["# T", "one", "two", "three"].map((source, i) => ({ id: `b${i}`, source }));
    expect(reidentify(known, ["# T", "one", "two edited", "three"], fresh)).toEqual(["b0", "b1", "b2", "b3"]);
    expect(reidentify(known, ["# T", "one", "inserted", "two", "three"], fresh)).toEqual(["b0", "b1", "new1", "b2", "b3"]);
    expect(reidentify(known, ["# T", "three", "one", "two"], fresh)).toEqual(["b0", "b3", "b1", "b2"]);
  });
});
