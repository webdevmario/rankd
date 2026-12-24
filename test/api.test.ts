import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getImage } from "@/app/api/image/route";
import { DELETE, GET, PUT } from "@/app/api/lists/[id]/route";
import { GET as getLists } from "@/app/api/lists/route";
import { GET as getCover } from "@/app/api/stacks/books/[id]/cover/route";
import { GET as searchStacks } from "@/app/api/stacks/search/route";
import { createId } from "@/lib/id";
import { getPool, transaction } from "@/lib/server/db";
import type { List } from "@/types/list";
import { layout, makeItems, makeList } from "./fixtures";

const context = (id: string) => ({ params: Promise.resolve({ id }) });
const request = (path = "/", init?: { method: string; body: string }) =>
  new NextRequest(`http://localhost${path}`, init);

const put = (list: unknown, id = (list as List).id) =>
  PUT(request("/", { method: "PUT", body: JSON.stringify(list) }), context(id));
const get = (id: string) => GET(request(), context(id));

/** Answers for every outside request; anything else fails like a server that's off. */
function fakeFetch(answer?: (url: string) => Response) {
  const fake = vi.fn(async (input: string | URL) => {
    if (!answer) throw new TypeError("fetch failed");
    return answer(String(input));
  });
  vi.stubGlobal("fetch", fake);
  return fake;
}

const image = (type = "image/png", headers: Record<string, string> = {}) =>
  new Response("pixels", { headers: { "content-type": type, ...headers } });

beforeEach(async () => {
  await getPool().query("truncate lists cascade");
  fakeFetch();
});
afterAll(() => getPool().end());

describe("saving and reading lists", () => {
  it("gives back what was saved", async () => {
    const list = makeList({ description: "By warmth", items: makeItems("S:a", "B:b", "c") });
    expect((await put(list)).status).toBe(200);
    expect(await (await get(list.id)).json()).toEqual(list);
  });

  it("replaces the items on the next save", async () => {
    const list = makeList({ items: makeItems("a", "b") });
    await put(list);
    await put({ ...list, title: "Stews", items: makeItems("S:z") });
    const saved = (await (await get(list.id)).json()) as List;
    expect(saved.title).toBe("Stews");
    expect(layout(saved.items)).toBe("S:z");
  });

  it("keeps the old list whole when a save fails halfway", async () => {
    const list = makeList({ items: makeItems("a", "b") });
    await put(list);
    const [twice] = makeItems("c");
    await expect(put({ ...list, title: "Broken", items: [twice, twice] })).rejects.toThrow(/duplicate key/);
    expect(await (await get(list.id)).json()).toEqual(list);
  });

  it("lists the most recently changed first", async () => {
    await put(makeList({ title: "old", updatedAt: "2026-01-01T00:00:00.000Z" }));
    await put(makeList({ title: "new", updatedAt: "2026-03-01T00:00:00.000Z" }));
    const lists = (await (await getLists()).json()) as List[];
    expect(lists.map((list) => list.title)).toEqual(["new", "old"]);
  });

  it("deletes a list and its items", async () => {
    const list = makeList({ items: makeItems("a") });
    await put(list);
    expect((await DELETE(request(), context(list.id))).status).toBe(204);
    expect((await get(list.id)).status).toBe(404);
    expect((await getPool().query("select 1 from items")).rowCount).toBe(0);
  });

  it("refuses bad input with a reason", async () => {
    const list = makeList();
    const bad = await put({ ...list, title: "" });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: "title is required." });
    expect((await put(list, createId())).status).toBe(400);
    const broken = await PUT(request("/", { method: "PUT", body: "{" }), context(list.id));
    expect(await broken.json()).toEqual({ error: "Body must be a JSON list." });
  });

  it("says not found only when the list isn't there", async () => {
    expect((await get(createId())).status).toBe(404);
    expect((await get("nonsense")).status).toBe(404);
    expect((await DELETE(request(), context("nonsense"))).status).toBe(204);
    vi.spyOn(getPool(), "query").mockRejectedValue(new Error("database is down") as never);
    await expect(get(createId())).rejects.toThrow("database is down");
  });
});

describe("the database connection", () => {
  it("shows the first error when the connection drops mid-save", async () => {
    vi.spyOn(console, "error").mockReturnValue(undefined);
    const work = transaction(async (client) => {
      await client.query("select pg_terminate_backend(pg_backend_pid())");
    });
    await expect(work).rejects.toThrow(/terminating connection/);
    await expect(getPool().query("select 1")).resolves.toBeTruthy();
  });

  it("survives losing an idle connection", () => {
    const log = vi.spyOn(console, "error").mockReturnValue(undefined);
    expect(() => getPool().emit("error", new Error("gone"), {} as never)).not.toThrow();
    expect(log).toHaveBeenCalled();
  });
});

describe("books linked to Stacks", () => {
  const linked = () =>
    makeList({
      kind: "books",
      items: makeItems("Old title").map((item) => ({
        ...item,
        sourceRef: "stacks:book:7",
        author: "typed",
        coverImageUrl: "/x",
      })),
    });
  const book = { id: 7, title: "New title", author: "Ada Example", coverVersion: "v 2" };

  it("take their title, author and cover from Stacks", async () => {
    const fake = fakeFetch(() => Response.json({ books: [book] }));
    const list = linked();
    await put(list);
    const saved = (await (await get(list.id)).json()) as List;
    expect(saved.items[0]).toMatchObject({
      title: "New title",
      author: "Ada Example",
      coverImageUrl: "/api/stacks/books/7/cover?v=v%202",
    });
    const { rows } = await getPool().query("select cover_image_url from items");
    expect(rows).toEqual([{ cover_image_url: null }]); // never a stale copy of the cover
    expect(String(fake.mock.calls[0]?.[0])).toMatch(/\/api\/library\/books\?ids=7$/);
  });

  it("keep their saved title while Stacks is off", async () => {
    vi.spyOn(console, "error").mockReturnValue(undefined);
    const list = linked();
    await put(list);
    const saved = (await (await get(list.id)).json()) as List;
    expect(saved.items[0]).toMatchObject({
      title: "Old title",
      coverImageUrl: "/api/stacks/books/7/cover",
    });
    expect(saved.items[0]).not.toHaveProperty("author");
  });

  it("are found by searching the shelf", async () => {
    const fake = fakeFetch(() => Response.json({ books: [book] }));
    const answer = await searchStacks(request("/api/stacks/search?q=new"));
    expect(await answer.json()).toEqual({
      books: [
        { id: 7, title: "New title", author: "Ada Example", coverUrl: "/api/stacks/books/7/cover?v=v%202" },
      ],
    });
    expect(String(fake.mock.calls[0]?.[0])).toContain("q=new");
  });

  it("say so when the search can't reach Stacks", async () => {
    vi.spyOn(console, "error").mockReturnValue(undefined);
    expect((await searchStacks(request("/api/stacks/search"))).status).toBe(502);
  });

  it("have covers kept for good only with a version", async () => {
    fakeFetch(() => image());
    const plain = await getCover(request("/"), context("7"));
    const versioned = await getCover(request("/?v=2"), context("7"));
    expect(plain.headers.get("cache-control")).toBe("no-cache");
    expect(versioned.headers.get("cache-control")).toContain("immutable");
    expect((await getCover(request("/"), context("../7"))).status).toBe(400);
    fakeFetch(() => new Response(null, { status: 404 }));
    expect((await getCover(request("/"), context("7"))).status).toBe(404);
    fakeFetch();
    expect((await getCover(request("/"), context("7"))).status).toBe(502);
  });
});

describe("the image proxy", () => {
  const proxy = (url: string) => getImage(request(`/api/image?url=${encodeURIComponent(url)}`));

  it("passes an image through", async () => {
    fakeFetch(() => image("image/jpeg"));
    const answer = await proxy("https://example.com/a.jpg");
    expect(answer.status).toBe(200);
    expect(answer.headers.get("content-type")).toBe("image/jpeg");
    expect(await answer.text()).toBe("pixels");
  });

  it("refuses anything else", async () => {
    expect((await proxy("file:///etc/hosts")).status).toBe(400);
    expect((await proxy("nonsense")).status).toBe(400);
    expect((await proxy("https://example.com/off")).status).toBe(502);
    fakeFetch(() => image("text/html"));
    expect((await proxy("https://example.com/page")).status).toBe(415);
    fakeFetch(() => image("image/png", { "content-length": String(9 * 1024 * 1024) }));
    expect((await proxy("https://example.com/huge")).status).toBe(413);
    fakeFetch(
      () => new Response(new Uint8Array(9 * 1024 * 1024), { headers: { "content-type": "image/png" } }),
    );
    expect((await proxy("https://example.com/huge-unsaid")).status).toBe(413);
  });
});
