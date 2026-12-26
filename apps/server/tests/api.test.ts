import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { purgeExpired } from "../src/notebooks.ts";
import { person, startApp, testDatabase, until, type Running } from "./harness.ts";

let database: Awaited<ReturnType<typeof testDatabase>>;
let server: Running;
beforeAll(async () => { database = await testDatabase(); server = await startApp(database.url); });
afterAll(async () => { await server.app.close(); await database.drop(); });

const signedIn = async () => { const p = person(server); expect((await p.signUp()).status).toBe(200); return p; };
const withNotebook = async () => {
  const p = await signedIn();
  const { body } = await p.call("POST", "/api/notebooks", { title: "AI Engineering" });
  return { ...p, notebook: body.notebook.id as string, page: body.page.id as string };
};

describe("S1.1 sign-in and owner check", () => {
  it("refuses weak and wrong passwords, and ends a session on sign-out", async () => {
    const p = person(server);
    expect((await p.signUp("weak@example.org", "short")).status).toBe(400);
    expect((await p.signUp("ann@example.org")).status).toBe(200);
    expect((await p.call("GET", "/api/notebooks")).status).toBe(200);
    expect((await p.call("POST", "/api/auth/sign-out", {})).status).toBe(200);
    expect(await p.call("GET", "/api/notebooks")).toMatchObject({ status: 401, body: { error: "not_signed_in" } });
    expect((await p.call("POST", "/api/auth/sign-in/email", { email: "ann@example.org", password: "wrong password" })).status).toBe(401);
    expect((await p.call("POST", "/api/auth/sign-in/email", { email: "ann@example.org", password: "correct horse battery" })).status).toBe(200);
  });

  it("slows down password guessing even when the client changes its forwarded address header", async () => {
    const p = person(server);
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++)
      statuses.push((await p.call("POST", "/api/auth/sign-in/email", { email: "ann@example.org", password: `guess number ${i}` }, { "x-inksync-client-ip": `1.2.3.${i}` })).status);
    expect(statuses.at(-1)).toBe(429);
  });

  it("answers another person exactly as if the notebook and page did not exist", async () => {
    const owner = await withNotebook();
    const other = await signedIn();
    const nobody = person(server);
    const attempts = (notebook: string, page: string) => [
      ["GET", `/api/notebooks/${notebook}`], ["PATCH", `/api/notebooks/${notebook}`, { title: "x" }], ["PATCH", `/api/notebooks/${notebook}`, { deleted: true }],
      ["POST", `/api/notebooks/${notebook}/pages`, { title: "x" }], ["PATCH", `/api/pages/${page}`, { title: "x" }],
    ] as const;
    const missing = attempts(randomUUID(), randomUUID());
    for (const [i, [method, url, body]] of attempts(owner.notebook, owner.page).entries()) {
      const real = await other.call(method, url, body);
      const absent = await other.call(missing[i]![0], missing[i]![1], missing[i]![2]);
      expect([real.status, real.body]).toEqual([404, { error: "not_found" }]);
      expect([absent.status, absent.body]).toEqual([real.status, real.body]);
      expect((await nobody.call(method, url, body)).status).toBe(401);
    }
    expect((await other.call("GET", "/api/notebooks")).body).toEqual([]);
    expect((await owner.call("GET", `/api/notebooks/${owner.notebook}`)).body).toMatchObject({ title: "AI Engineering", deletedAt: null });
  });

  it("refuses changes sent from another site", async () => {
    const p = await withNotebook();
    expect(await p.call("PATCH", `/api/notebooks/${p.notebook}`, { deleted: true }, { origin: "https://evil.example" })).toMatchObject({ status: 403 });
    expect((await p.call("GET", `/api/notebooks/${p.notebook}`)).body.deletedAt).toBeNull();
  });

  it("closes sign-up after the first account unless the operator opens it", async () => {
    const own = await testDatabase();
    const closed = await startApp(own.url, { signUp: "first" });
    try {
      expect((await person(closed).signUp()).status).toBe(200);
      expect((await person(closed).signUp()).status).toBe(403);
    } finally { await closed.app.close(); await own.drop(); }
  });
});

describe("S1.2 notebooks and pages", () => {
  it("renames, archives, deletes and recovers without changing the page order", async () => {
    const p = await withNotebook();
    const titles = ["Vectors", "Gradient descent", "Retrieval"];
    for (const title of titles) await p.call("POST", `/api/notebooks/${p.notebook}/pages`, { title });
    const read = async () => (await p.call("GET", `/api/notebooks/${p.notebook}`)).body;
    const before = (await read()).pages.map((x: { title: string }) => x.title);
    expect(before).toEqual(["Page 1", ...titles]);
    const middle = (await read()).pages[2].id;
    await p.call("PATCH", `/api/pages/${middle}`, { deleted: true });
    expect((await read()).pages[2].deletedAt).not.toBeNull();
    await p.call("PATCH", `/api/pages/${middle}`, { deleted: false });
    await p.call("PATCH", `/api/pages/${middle}`, { archived: true });
    const after = await read();
    expect(after.pages.map((x: { title: string }) => x.title)).toEqual(before);
    expect(after.pages[2]).toMatchObject({ deletedAt: null, archivedAt: expect.any(String) });
    await p.call("PATCH", `/api/notebooks/${p.notebook}`, { title: "  Renamed  ", archived: true });
    expect(await read()).toMatchObject({ title: "Renamed", archivedAt: expect.any(String) });
  });

  it("gives every page its own position when several are added at once", async () => {
    const p = await withNotebook();
    const added = await Promise.all(Array.from({ length: 10 }, (_, i) => p.call("POST", `/api/notebooks/${p.notebook}/pages`, { title: `P${i}` })));
    expect(added.map((a) => a.status)).toEqual(Array(10).fill(201));
    expect((await p.call("GET", `/api/notebooks/${p.notebook}`)).body.pages).toHaveLength(11);
  });

  it.each([[{}], [{ title: "" }], [{ title: "   " }], [{ title: "x".repeat(201) }], [{ owner_id: "someone" }], ["text"], [null]])("refuses the change %j", async (body) => {
    const p = await withNotebook();
    expect((await p.call("PATCH", `/api/notebooks/${p.notebook}`, body)).status).toBe(400);
  });

  it("removes deleted items only after the recovery period", async () => {
    const p = await withNotebook();
    const { body: recent } = await p.call("POST", `/api/notebooks/${p.notebook}/pages`, { title: "recent" });
    const { body: expired } = await p.call("POST", `/api/notebooks/${p.notebook}/pages`, { title: "expired" });
    await server.db.query("update page set deleted_at = now() - interval '29 days' where id = $1", [recent.id]);
    await server.db.query("update page set deleted_at = now() - interval '31 days' where id = $1", [expired.id]);
    expect(await purgeExpired(server.db)).toEqual({ notebooks: [], pages: 1 });
    const left = (await p.call("GET", `/api/notebooks/${p.notebook}`)).body.pages.map((x: { title: string }) => x.title);
    expect(left).toEqual(["Page 1", "recent"]);
  });
});

describe("S1.4 live access", () => {
  const synced = async (c: ReturnType<ReturnType<typeof person>["open"]>) => { await until(() => c.provider.isSynced && !c.provider.hasUnsyncedChanges, "sync"); return c; };

  it("lets the owner write and refuses strangers, outdated clients and other sites", async () => {
    const owner = await withNotebook();
    const other = await signedIn();
    const mine = await synced(owner.open(owner.page));
    mine.document.getText("t").insert(0, "private note");
    await synced(mine);
    const refused = [
      [other.open(owner.page), "permission_denied"], [person(server).open(owner.page), "permission_denied"],
      [owner.open(randomUUID()), "permission_denied"], [owner.open("not-a-page"), "permission_denied"], [owner.open(owner.page, { token: "0" }), "client_outdated"],
    ] as const;
    for (const [c, reason] of refused) {
      await until(() => c.events.includes(reason), reason);
      expect(c.document.getText("t").toString()).toBe("");
      c.close();
    }
    const foreign = owner.open(owner.page, { origin: "https://evil.example" });
    await new Promise((r) => setTimeout(r, 300));
    expect(foreign.provider.isSynced).toBe(false);
    foreign.close();
    mine.close();
  });

  it("closes the page for everyone when it is deleted, and restores its text on recovery", async () => {
    const p = await withNotebook();
    const c = await synced(p.open(p.page));
    c.document.getText("t").insert(0, "keep me");
    await synced(c);
    await p.call("PATCH", `/api/pages/${p.page}`, { deleted: true });
    await until(() => c.events.includes("page_closed"), "page closed");
    c.close();
    const denied = p.open(p.page);
    await until(() => denied.events.includes("permission_denied"), "refused while deleted");
    denied.close();
    await p.call("PATCH", `/api/pages/${p.page}`, { deleted: false });
    const again = await synced(p.open(p.page));
    expect(again.document.getText("t").toString()).toBe("keep me");
    again.close();
  });

  it("ends a live connection after its session is signed out", async () => {
    const p = await withNotebook();
    const c = await synced(p.open(p.page));
    await p.call("POST", "/api/auth/sign-out", {});
    await server.live.recheck();
    await until(() => c.events.includes("permission_denied"), "connection ended");
    c.close();
  });
});
