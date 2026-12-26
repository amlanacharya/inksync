import { spawn } from "node:child_process";

export type Files = Record<string, string | Buffer>;
export type Revision = { id: string; message: string; at: Date };

export class GitError extends Error {
  constructor(readonly code: "git_diverged" | "stale_revision" | "unsafe_path" | "git_failed", detail: string) {
    super(`${code}: ${detail}`);
  }
}

// No user, system or repository setting may run a program, follow a prompt or open an unexpected transport.
const SAFE = [
  "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-c", "core.symlinks=false",
  "-c", "protocol.allow=never", "-c", "protocol.https.allow=always",
  "-c", "transfer.fsckObjects=true", "-c", "gc.auto=0", "-c", "submodule.recurse=false",
];

export const git = (dir: string, transport: "https" | "file" = "https") =>
  (args: string[], input: string | Buffer = "", env: Record<string, string> = {}) =>
    new Promise<{ code: number; out: string; bytes: Buffer; err: string }>((resolve, reject) => {
      const extra = transport === "file" ? ["-c", "protocol.file.allow=always"] : [];
      const child = spawn("git", [...SAFE, ...extra, "--git-dir", dir, ...args], {
        env: {
          PATH: process.env.PATH!, HOME: "/nonexistent", LC_ALL: "C", GIT_CONFIG_NOSYSTEM: "1",
          GIT_CONFIG_GLOBAL: "/dev/null", GIT_TERMINAL_PROMPT: "0", ...env,
        },
      });
      const out: Buffer[] = [];
      const err: Buffer[] = [];
      child.stdout.on("data", (d: Buffer) => out.push(d));
      child.stderr.on("data", (d: Buffer) => err.push(d));
      child.on("error", reject);
      // Git may finish without reading its input. The exit code decides the result.
      child.stdin.on("error", () => {});
      child.on("close", (code) => {
        const bytes = Buffer.concat(out);
        resolve({ code: code ?? 1, out: bytes.toString("utf8").trimEnd(), bytes, err: Buffer.concat(err).toString("utf8") });
      });
      child.stdin.end(input);
    });

export type Git = ReturnType<typeof git>;

const must = async (run: ReturnType<Git>) => {
  const { code, out, err } = await run;
  if (code !== 0) throw new GitError("git_failed", err.trim());
  return out;
};

export const isSafePath = (path: string) =>
  path.length < 200 && path.split("/").every((part) => /^[\p{L}\p{N}_][\p{L}\p{M}\p{N}._ -]*$/u.test(part) && !/[. ]$/.test(part));

export const head = async (g: Git, ref = "refs/heads/main") => {
  const { code, out } = await g(["rev-parse", "--verify", "--quiet", ref]);
  return code === 0 ? out : null;
};

// Built from objects only. There is no working tree, so nothing is half written if the process stops.
// Author, time and message come from the revision, so a retry produces the same commit id.
export const createCommit = async (g: Git, files: Files, revision: Revision, parents: string[]) => {
  const bad = Object.keys(files).find((p) => !isSafePath(p));
  if (bad !== undefined) throw new GitError("unsafe_path", bad);
  const index = new Map<string, Map<string, string>>();
  for (const [path, content] of Object.entries(files)) {
    const blob = await must(g(["hash-object", "-w", "--stdin"], content));
    const cut = path.lastIndexOf("/");
    const folder = cut < 0 ? "" : path.slice(0, cut);
    index.set(folder, (index.get(folder) ?? new Map()).set(path.slice(cut + 1), `100644 blob ${blob}`));
  }
  const tree = async (folder: string): Promise<string> => {
    const entries = new Map(index.get(folder) ?? []);
    const prefix = folder ? `${folder}/` : "";
    const children = new Set([...index.keys()].filter((f) => f !== folder && f.startsWith(prefix)).map((f) => f.slice(prefix.length).split("/")[0]!));
    for (const child of children) entries.set(child, `040000 tree ${await tree(prefix + child)}`);
    return must(g(["mktree", "-z"], [...entries].map(([name, entry]) => `${entry}\t${name}\0`).join("")));
  };
  return commitTree(g, await tree(""), revision, parents);
};

export const commitTree = (g: Git, tree: string, { id, message, at }: Revision, parents: string[]) => {
  const date = `${Math.floor(at.getTime() / 1000)} +0000`;
  const who = { NAME: "InkSync", EMAIL: "inksync@localhost" };
  return must(g(["commit-tree", tree, ...parents.flatMap((p) => ["-p", p])], `${message}\n\nInkSync-Revision: ${id}\n`, {
    GIT_AUTHOR_NAME: who.NAME, GIT_AUTHOR_EMAIL: who.EMAIL, GIT_AUTHOR_DATE: date,
    GIT_COMMITTER_NAME: who.NAME, GIT_COMMITTER_EMAIL: who.EMAIL, GIT_COMMITTER_DATE: date,
  }));
};

// Compare-and-swap: a worker that lost its lease cannot move the branch.
export const advance = async (g: Git, commit: string, expected: string | null, ref = "refs/heads/main") => {
  const { code, err } = await g(["update-ref", ref, commit, expected ?? "0".repeat(40)]);
  if (code !== 0) throw new GitError("stale_revision", err.trim());
};

export const push = async (g: Git, remote: string, commit: string, branch = "main") => {
  const { code, out, err } = await g(["push", "--porcelain", "--no-verify", remote, `${commit}:refs/heads/${branch}`]);
  if (code === 0) return;
  throw new GitError(/\[(remote )?rejected\]|non-fast-forward|fetch first/.test(out + err) ? "git_diverged" : "git_failed", err.trim());
};

export const fetchHead = async (g: Git, remote: string, branch = "main") => {
  await must(g(["fetch", "--no-tags", "--no-write-fetch-head", remote, `+refs/heads/${branch}:refs/remotes/origin/${branch}`]));
  return (await head(g, `refs/remotes/origin/${branch}`))!;
};

export const mergeBase = (g: Git, a: string, b: string) => must(g(["merge-base", a, b]));

export const readFiles = async (g: Git, commit: string): Promise<Record<string, Buffer>> => {
  const rows = (await must(g(["ls-tree", "-r", "-z", commit]))).split("\0").filter(Boolean);
  const files: Record<string, Buffer> = {};
  for (const row of rows) {
    const [meta, path] = row.split("\t") as [string, string];
    const [mode, type, hash] = meta.split(" ") as [string, string, string];
    if (type !== "blob" || mode === "120000" || !isSafePath(path)) throw new GitError("unsafe_path", path);
    const blob = await g(["cat-file", "blob", hash]);
    if (blob.code !== 0) throw new GitError("git_failed", blob.err.trim());
    files[path] = blob.bytes;
  }
  return files;
};
